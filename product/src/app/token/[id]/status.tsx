'use client';

// Live token status (GET /api/queue/token/[id]): place in the queue, and, from the hospital's published content,
// the room, floor and directions in the patient's language plus a wait estimate (contract C8). The estimate is
// always labelled as an estimate, never a promise.
import { useEffect, useState } from 'react';
import { useLive } from '@/lib/client/use-live';
import { usePatientText } from '@/lib/client/patient-text';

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


export default function TokenStatusPanel({ encounterId }: { encounterId: string }) {
  const { t, pack } = usePatientText();
  const Shown = ({ value }: { value: Localized }) => <>{value.text}{value.draft && <span className="draft-badge">{pack?.ui.draftBadge ?? 'draft translation'}</span>}</>;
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
      } catch { if (active) setMessage('unavailable'); }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30_000); // safety net
    return () => { active = false; window.clearInterval(timer); };
  }, [encounterId, tick]);

  const room = status?.roomDetails;
  return <section className="panel" aria-label="Live token status">
    <h2>{t(status?.status === 'expired' ? 'tokenExpiredTitle' : status?.status === 'called' ? 'tokenCalledTitle' : 'tokenWaitingTitle')}</h2>
    {status?.status === 'waiting' && <>
      <p>{t('tokenAhead', { count: status.peopleAhead })}</p>
      {status.estimate ? <p className="estimate"><strong>{t('tokenEstimate', { minutes: status.estimate.minutes })}</strong>
        <br /><span className="hint">{t('tokenEstimateNote', { basis: status.estimate.basis })}</span></p>
        : status.reason === 'no_doctor_on_duty' ? <p className="hint">{t('tokenNoDoctor')}</p> : null}
    </>}
    {status?.status === 'called' && <p><strong>{t('tokenGoNow', { room: room ? room.name.text : status.room })}</strong></p>}
    {status?.status === 'expired' && <p>{t('tokenExpiredNote')}</p>}
    {room && status?.status !== 'expired' && <div className="fact-box" role="group" aria-label={t('tokenWhereToGo')}>
      <h3>{t('tokenWhereToGo')}</h3>
      <p><strong><Shown value={room.name} /></strong> · {room.floor}</p>
      <p><Shown value={room.directions} /></p>
    </div>}
    <p role="status">{message ? t('tokenUnavailable') : ''}</p>
  </section>;
}
