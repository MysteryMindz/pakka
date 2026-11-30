'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { QueueSnapshot } from '@/server/registration-service';
import { useLive } from '@/lib/client/use-live';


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

  return <section className="panel" aria-label="Registration queue">
    <label htmlFor="queue-department">Department</label>
    <select id="queue-department" value={department} onChange={event => setDepartment(event.target.value)}>
      {departments.map(code => <option key={code} value={code}>{code}</option>)}
    </select>
    <p>Waiting: {queue?.waiting.length ?? '…'} · Queue revision: {queue?.revision ?? '…'}</p>
    <button type="button" onClick={callNext} disabled={busy || !queue?.waiting.length}>Call next token</button>
    <p role="status">{message}</p>
    <h2>Waiting tokens</h2>
    {queue?.waiting.length ? <ol>{queue.waiting.map(item => <li key={item.encounterId ?? item.token}>{item.token} · {item.room}{item.encounterId && <> · <Link href={`/nurse/visit/${encodeURIComponent(item.encounterId)}`}>Vitals</Link></>}</li>)}</ol>
      : <p>No waiting tokens in this synthetic department.</p>}
    <h2>Called tokens</h2>
    {queue?.called.length ? <ul>{queue.called.map(item => <li key={item.encounterId ?? item.token}>{item.token} · {item.room}{item.encounterId && <> · <Link href={`/nurse/visit/${encodeURIComponent(item.encounterId)}`}>Vitals</Link></>}</li>)}</ul>
      : <p>No token has been called here.</p>}
  </section>;
}
