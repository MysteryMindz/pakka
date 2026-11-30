import Link from 'next/link';
import Forbidden from '@/components/Forbidden';
import StaffGate from '@/components/StaffGate';
import VoiceForm from '@/components/forms/VoiceForm';
import { formAppliesTo, formTemplate } from '@/domain/forms';
import { guardPage } from '@/lib/page-guard';
import { isVisitId } from '@/lib/visit-id';

export const metadata = { title: 'Admission form | Pakka' };
export const dynamic = 'force-dynamic';

/** A patient form filled by voice: by the patient on their own phone, or with staff beside them. */
export default async function FormPage({ params }: { params: Promise<{ formId: string; id: string }> }) {
  const { formId, id } = await params;
  const template = formTemplate(formId);
  if (!template || !isVisitId(id) || !formAppliesTo(template, id)) {
    return <main className="shell"><h1>Form not found</h1><Link href="/">Back to Pakka</Link></main>;
  }
  // The API also checks that a patient opens only their own visit.
  if (!(await guardPage(['patient', 'nurse', 'desk', 'doctor'], `/forms/${formId}/${id}`, id)).allowed) return <Forbidden />;
  return <main className="shell narrow">
    <StaffGate roles={['patient', 'nurse', 'desk', 'doctor']}>
      <VoiceForm template={template} visitId={id} />
    </StaffGate>
  </main>;
}
