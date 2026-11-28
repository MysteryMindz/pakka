'use client';

import { useEffect, useState } from 'react';
import type { QueueSnapshot } from '@/server/registration-service';

const departments = ['GM', 'GD', 'PD', 'DE', 'OP', 'DN'];

export default function PublicBoard() {
  const [queues, setQueues] = useState<QueueSnapshot[]>([]);
  const [message, setMessage] = useState('');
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
    const timer = window.setInterval(refresh, 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  return <section className="panel">
    <p role="status">{message}</p>
    <div className="board-grid">{queues.map(queue => <div className="board-card" key={queue.departmentCode}>
      <h2>{queue.departmentCode}</h2>
      <p>Last called: <strong>{queue.called.at(-1)?.token ?? 'None'}</strong></p>
      <p>Waiting: {queue.waiting.length}</p>
    </div>)}</div>
  </section>;
}
