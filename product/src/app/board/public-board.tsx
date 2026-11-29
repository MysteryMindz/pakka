'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLive } from '@/lib/client/use-live';
import type { QueueSnapshot } from '@/server/registration-service';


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

export default function PublicBoard() {
  const [queues, setQueues] = useState<QueueSnapshot[]>([]);
  const [message, setMessage] = useState('');
  const departments = usePublishedDepartments();
  const [tick, setTick] = useState(0);
  useLive(['queue'], () => setTick(value => value + 1));
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const results = await Promise.all(departments.map(async code => {
          const response = await fetch(`/api/queue?department=${code}`, { cache: 'no-store' });
          if (!response.ok) throw new Error('Board could not load');
          return response.json() as Promise<QueueSnapshot>;
        }));
        if (active) { setQueues(results); setMessage(''); }
      } catch { if (active) setMessage('Board is temporarily unavailable. Ask registration staff.'); }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30_000); // safety net; live updates do the rest
    return () => { active = false; window.clearInterval(timer); };
  }, [departments, tick]);
  return <section className="panel">
    <p role="status">{message}</p>
    <div className="board-grid">{queues.map(queue => <div className="board-card" key={queue.departmentCode}>
      <h2>{queue.departmentCode}</h2>
      <p>Last called: <strong>{queue.called.at(-1)?.token ?? 'None'}</strong></p>
      <p>Waiting: {queue.waiting.length}</p>
    </div>)}</div>
  </section>;
}
