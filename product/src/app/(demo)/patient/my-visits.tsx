'use client';

import Link from 'next/link';
import { useStaffUser } from '@/components/StaffGate';
import { usePatientText } from '@/lib/client/patient-text';

export default function MyVisits() {
  const user = useStaffUser();
  const { t } = usePatientText();
  const visits = user?.visits ?? [];
  if (!visits.length) return <><h1 className="page-title">{t('myVisitsTitle')}</h1><section className="panel"><p>{t('myVisitsNone')}</p></section></>;
  return <><h1 className="page-title">{t('myVisitsTitle')}</h1><section className="panel" aria-label={t('myVisitsTitle')}>
    <ul className="care-items">{visits.map((visit, index) => <li key={visit.encounterId} className="care-item">
      <Link href={`/patient/${encodeURIComponent(visit.encounterId)}`}><strong>{visit.day}</strong> · {t('myVisitsToken', { token: visit.token })}</Link>
      {index === 0 && <span className="status confirmed">{t('myVisitsLatest')}</span>}
    </li>)}</ul>
    <p className="hint"><Link href="/account/password">{t('myVisitsChangePw')}</Link></p>
  </section></>;
}
