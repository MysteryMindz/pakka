'use client';

import Link from 'next/link';
import type { FormTemplate } from '@/domain/forms';
import { formT } from '@/domain/form-text';
import { isLanguageCode } from '@/domain/languages';
import { useLanguage } from '@/lib/client/use-language';
import { useStaffUser } from '@/components/StaffGate';

/** On the patient's own visit page: their form, in their language. */
export default function PatientFormLink({ template, visitId }: { template: FormTemplate; visitId: string }) {
  const canFill = useStaffUser()?.role !== 'admin';
  const { code } = useLanguage();
  const language = isLanguageCode(code) ? code : 'en';
  return <section className="panel" aria-label={template.title[language]}>
    <h2>{template.title[language]}</h2>
    <p className="hint">{formT(language, 'intro')}</p>
    {canFill ? <Link className="accent-button hero-button" href={`/forms/${template.id}/${encodeURIComponent(visitId)}`}>🎤 {formT(language, 'startSpeaking')}</Link>
      : <p className="hint">The patient or clinical/desk staff fills this form. Administrators can review it on the case page.</p>}
  </section>;
}
