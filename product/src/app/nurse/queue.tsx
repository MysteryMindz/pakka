'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { QueueSnapshot } from '@/server/registration-service';
import { useLive } from '@/lib/client/use-live';
import { useStaffUser } from '@/components/StaffGate';


/** Department codes from the hospital's published content (content contract C6); a fallback while it loads. */
function usePublishedDepartments(): string[] {
  const [codes, setCodes] = useState<string[]>(['GM']);
  const load = useCallback(() => {
    fetch('/api/hospital?lang=en', { cache: 'no-store' })
      .then(response => response.ok ? response.json() as Promise<{ departments?: { code: string }[] }> : null)
      .then(body => { if (body?.departments?.length) setCodes(body.departments.map(item => item.code)); })
      .catch(() => undefined);
  }, []);
  useEffect(() => { load(); }, [load]);
  useLive(['content'], load);
  return codes;
}

export default function NurseQueue() {
  const user = useStaffUser();
  const canViewVitals = Boolean(user && ['nurse', 'doctor', 'admin'].includes(user.role));
  const [department, setDepartment] = useState('GM');
  const [queue, setQueue] = useState<QueueSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const departments = usePublishedDepartments();

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/queue?department=${department}`, { cache: 'no-store' });
    if (!response.ok) throw new Error('Queue could not load');
    setQueue(await response.json() as QueueSnapshot);
  }, [department]);

  useEffect(() => {
    refresh().catch(() => setMessage('Queue could not load. Refresh the page.'));
    const timer = window.setInterval(() => refresh().catch(() => {}), 30_000); // safety net
    return () => window.clearInterval(timer);
  }, [refresh]);
  useLive(['queue'], () => { refresh().catch(() => undefined); });

  async function callNext() {
    if (!queue || busy) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/queue/call-next', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ departmentCode: department, expectedRevision: queue.revision, actionId: crypto.randomUUID() }) });
      const result = await response.json() as { token?: string; error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Could not call next token');
      setMessage(`Called ${result.token}. The patient token page and public board will update.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not call next token'); }
    finally { await refresh().catch(() => {}); setBusy(false); }
  }

  const row = (item: QueueSnapshot['waiting'][number]) => <li key={item.encounterId ?? item.token}>
    <span className="queue-label"><strong className="queue-token">{item.token}</strong> · {item.room}</span>
    {item.encounterId && canViewVitals && <Link className="ui-button small secondary" href={`/nurse/visit/${encodeURIComponent(item.encounterId)}`}>{user?.role === 'admin' ? 'View vitals' : 'Record vitals'}</Link>}
  </li>;

  return <section className="panel queue-panel" aria-label="Registration queue">
    <div className="queue-head">
      <div className="queue-department">
        <label htmlFor="queue-department">Department</label>
        <select id="queue-department" value={department} onChange={event => setDepartment(event.target.value)}>
          {departments.map(code => <option key={code} value={code}>{code}</option>)}
        </select>
      </div>
      <dl className="queue-stats">
        <div><dt>Waiting</dt><dd>{queue?.waiting.length ?? '…'}</dd></div>
        <div><dt>Called</dt><dd>{queue?.called.length ?? '…'}</dd></div>
      </dl>
      <button type="button" className="accent-button queue-call" onClick={callNext} disabled={busy || !queue?.waiting.length}>Call next token</button>
    </div>
    <p role="status" className="queue-message">{message}</p>
    <div className="queue-columns">
      <div>
        <h2>Waiting tokens</h2>
        {queue?.waiting.length ? <ol className="queue-list">{queue.waiting.map(row)}</ol>
          : <p className="hint">No waiting tokens in this synthetic department.</p>}
      </div>
      <div>
        <h2>Called tokens</h2>
        {queue?.called.length ? <ul className="queue-list called">{queue.called.map(row)}</ul>
          : <p className="hint">No token has been called here.</p>}
      </div>
    </div>
  </section>;
}
