import Link from 'next/link';
import PatientCarePlan from '@/components/care/PatientCarePlan';
import PatientCareQuestions from './care-questions';

const visitIdPattern = /^SYN-(OPD|IPD)-[A-Za-z0-9-]{1,40}$/;

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!visitIdPattern.test(id)) return <main className="shell"><h1>Visit not found</h1><Link href="/">Back to Pakka</Link></main>;
  return <main className="shell wide">
    <div className="eyebrow">Patient · Visit {id}</div>
    <PatientCarePlan visitId={id} />
    <PatientCareQuestions encounterId={id} />
    <p className="note">Only what your doctor has confirmed is shown here. If you feel worse, speak to a nurse or doctor straight away.</p>
  </main>;
}
