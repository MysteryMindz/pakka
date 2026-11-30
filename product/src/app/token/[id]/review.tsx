'use client';

import Link from 'next/link';
import { usePatientText } from '@/lib/client/patient-text';

/** The "staff will confirm" note and the patient's next links, in the chosen language. */
export default function TokenReview({ encounterId }: { encounterId: string }) {
  const { t, info } = usePatientText();
  return <section className="panel" aria-label={t('tokenReviewTitle')} lang={info?.bcp47}>
    <h2>{t('tokenReviewTitle')}</h2>
    <p>{t('tokenReviewText')}</p>
    <p><Link href={`/patient/${encodeURIComponent(encounterId)}`}>{t('tokenMyCarePlan')}</Link> · <Link href="/h/demo-ggh/ask">{t('askPageTitle')}</Link></p>
  </section>;
}
