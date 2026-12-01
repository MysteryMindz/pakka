import PatientConsents from '@/components/care/PatientConsents';
import Link from 'next/link';
import { isInpatientVisit, isVisitId } from '@/lib/visit-id';
import PatientFormLink from '@/components/forms/PatientFormLink';
import { formTemplate } from '@/domain/forms';
import Forbidden from '@/components/Forbidden';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import PatientCarePlan from '@/components/care/PatientCarePlan';
import PatientNote from '@/components/care/PatientNote';
import { visitLabel } from '@/server/visit-label';


export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVisitId(id)) return <main className="shell"><h1>Visit not found</h1><Link href="/">Back to Pakka</Link></main>;
  // The API also checks that a patient opens only their own visit.
  if (!(await guardPage(['patient', 'doctor', 'nurse', 'desk', 'admin'], `/patient/${id}`, id)).allowed) return <Forbidden />;
  const label = visitLabel(id);
  return <main className="shell wide">
    <div className="eyebrow">{label ? `${label.token} · ${label.department}` : 'My visit'} · <Link href={`/history/${encodeURIComponent(id)}`}>🕘 My history</Link></div>
    <StaffGate roles={['patient', 'doctor', 'nurse', 'desk', 'admin']}>
      {isInpatientVisit(id) && <PatientFormLink template={formTemplate('admission')!} visitId={id} />}
      <PatientConsents visitId={id} />
      <PatientCarePlan visitId={id} />
    </StaffGate>
    <PatientNote visitId={id} />
  </main>;
}
