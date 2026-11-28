'use client';

import { useEffect, useState } from 'react';
import type { TokenStatus } from '@/server/registration-service';

export default function TokenStatusPanel({ encounterId }: { encounterId: string }) {
  const [status, setStatus] = useState<TokenStatus | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const response = await fetch(`/api/queue/token/${encodeURIComponent(encounterId)}`, { cache: 'no-store' });
        if (!response.ok) throw new Error('Could not refresh token status');
        const next = await response.json() as TokenStatus;
        if (active) { setStatus(next); setMessage(''); }
      } catch { if (active) setMessage('Live token status unavailable. Ask registration staff.'); }
    }
    void refresh();
    const timer = window.setInterval(refresh, 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, [encounterId]);
  return <section className="panel" aria-label="Live token status">
    <h2>{status?.status === 'expired' ? 'This demo token was for an earlier day' : status?.status === 'called' ? 'Your token has been called' : 'Waiting for staff to call your token'}</h2>
    {status?.status === 'waiting' && <p>{status.peopleAhead} waiting token{status.peopleAhead === 1 ? '' : 's'} ahead in this demo queue. Ask staff to confirm the room.</p>}
    {status?.status === 'called' && <p>Please check with staff at {status.room}. This is a synthetic queue notification.</p>}
    {status?.status === 'expired' && <p>Ask registration staff for a current token. Do not use this old queue position.</p>}
    <p role="status">{message}</p>
  </section>;
}
