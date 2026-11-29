'use client';

import Link from 'next/link';
import { useStaffUser } from '@/components/StaffGate';

export default function MyVisits() {
  const user = useStaffUser();
  const visits = user?.visits ?? [];
  if (!visits.length) return <section className="panel"><p>No visits yet. Register at the hospital kiosk or desk.</p></section>;
  return <section className="panel" aria-label="My visits">
    <ul className="care-items">{visits.map((visit, index) => <li key={visit.encounterId} className="care-item">
      <Link href={`/patient/${encodeURIComponent(visit.encounterId)}`}><strong>{visit.day}</strong> · Token {visit.token}</Link>
      {index === 0 && <span className="status confirmed">Latest</span>}
    </li>)}</ul>
    <p className="hint"><Link href="/account/password">Change your password</Link> if you are still using the one from your registration slip.</p>
  </section>;
}
