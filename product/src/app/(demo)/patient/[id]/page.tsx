import Link from 'next/link';
import Forbidden from '@/components/Forbidden';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import PatientCarePlan from '@/components/care/PatientCarePlan';
import PatientCareQuestions from './care-questions';

const visitIdPattern = /^SYN-(OPD|IPD)-[A-Za-z0-9-]{1,40}$/;

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!visitIdPattern.test(id)) return <main className="shell"><h1>Visit not found</h1><Link href="/">Back to Pakka</Link></main>;
  // The API also checks that a patient opens only their own visit.
  if (!(await guardPage(['patient', 'doctor', 'nurse', 'desk', 'admin'], `/patient/${id}`, id)).allowed) return <Forbidden />;
  return <main className="shell wide">
    <div className="eyebrow">Patient · Visit {id}</div>
    <StaffGate roles={['patient', 'doctor', 'nurse', 'desk', 'admin']}>
      <PatientCarePlan visitId={id} />
      <PatientCareQuestions encounterId={id} />
    </StaffGate>
    <p className="note"><Link href={`/token/${id}`}>My token and queue</Link> · Only what your doctor has confirmed is shown here. If you feel worse, speak to a nurse or doctor straight away.</p>
  </main>;
}
