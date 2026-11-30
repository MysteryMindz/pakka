'use client';

import Link from 'next/link';
import { usePatientText } from '@/lib/client/patient-text';

export default function PatientNote({ visitId }: { visitId: string }) {
  const { t, info } = usePatientText();
  return <p className="note" lang={info?.bcp47}><Link href={`/token/${encodeURIComponent(visitId)}`}>{t('tokenMyToken')}</Link> · {t('patientNote')}</p>;
}
