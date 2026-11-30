'use client';

import { usePatientText } from '@/lib/client/patient-text';

/** A kiosk page's title and closing note in the chosen language (keys from patient-text). */
export function KioskTitle({ titleKey }: { titleKey: string }) {
  const { t, info } = usePatientText();
  return <h1 className="page-title" lang={info?.bcp47}>{t(titleKey)}</h1>;
}
export function KioskNote({ noteKey, children }: { noteKey: string; children?: React.ReactNode }) {
  const { t, info } = usePatientText();
  return <p className="note" lang={info?.bcp47}>{t(noteKey)} {children}</p>;
}
