'use client';

// Live token status (GET /api/queue/token/[id]): place in the queue, and, from the hospital's published content,
// the room, floor and directions in the patient's language plus a wait estimate (contract C8). The estimate is
// always labelled as an estimate, never a promise.
import { useEffect, useState } from 'react';
import { useLive } from '@/lib/client/use-live';

interface Localized { text: string; language: string; draft: boolean; }
interface TokenStatus {
  status: 'waiting' | 'called' | 'expired';
  token: string;
  department: string;
  room: string;
  peopleAhead: number;
  estimate: { minutes: number; basis: string } | null;
  reason?: 'no_doctor_on_duty';
  roomDetails: { name: Localized; floor: string; directions: Localized } | null;
}

const Shown = ({ value }: { value: Localized }) => <>{value.text}{value.draft && <span className="draft-badge">draft translation</span>}</>;

export default function TokenStatusPanel({ encounterId }: { encounterId: string }) {
  const [status, setStatus] = useState<TokenStatus | null>(null);
  const [message, setMessage] = useState('');
  const [tick, setTick] = useState(0);
  useLive([`visit:${encounterId}`, 'queue'], () => setTick(value => value + 1));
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
    const timer = window.setInterval(refresh, 30_000); // safety net
    return () => { active = false; window.clearInterval(timer); };
  }, [encounterId, tick]);

  const room = status?.roomDetails;
  return <section className="panel" aria-label="Live token status">
    <h2>{status?.status === 'expired' ? 'This token was for an earlier day' : status?.status === 'called' ? 'Your token has been called' : 'Waiting for staff to call your token'}</h2>
    {status?.status === 'waiting' && <>
      <p>{status.peopleAhead} waiting token{status.peopleAhead === 1 ? '' : 's'} ahead of you.</p>
      {status.estimate ? <p className="estimate"><strong>Estimated wait: about {status.estimate.minutes} minute{status.estimate.minutes === 1 ? '' : 's'}</strong>
        <br /><span className="hint">An estimate only ({status.estimate.basis}). Staff may call tokens in a different order.</span></p>
        : status.reason === 'no_doctor_on_duty' ? <p className="hint">No doctor is on duty in this department right now, so there is no wait estimate. Please ask at the help desk.</p> : null}
    </>}
    {status?.status === 'called' && <p><strong>Please go to {room ? <Shown value={room.name} /> : status.room} now.</strong></p>}
    {status?.status === 'expired' && <p>Ask registration staff for a current token. Do not use this old queue position.</p>}
    {room && status?.status !== 'expired' && <div className="fact-box" aria-label="Where to go">
      <h3>Where to go</h3>
      <p><strong><Shown value={room.name} /></strong> · {room.floor}</p>
      <p><Shown value={room.directions} /></p>
    </div>}
    <p role="status">{message}</p>
  </section>;
}
