import Link from 'next/link';
import DoctorVisit from '@/components/care/DoctorVisit';
import DoctorWorkbench from './workbench';
import DoctorCareQuestions from './care-questions';

// Any registered visit (OPD from registration, or the inpatient case). The API returns 404 for unknown ids.
const visitIdPattern = /^SYN-(OPD|IPD)-[A-Za-z0-9-]{1,40}$/;

export default async function DoctorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!visitIdPattern.test(id)) return <main className="shell"><h1>Visit not found</h1><Link href="/">Back to Pakka</Link></main>;
  const inpatient = id.startsWith('SYN-IPD-');
  return (
    <main className="shell wide">
      <div className="eyebrow">Doctor · Visit {id}</div>
      <h1 className="page-title">Doctor review</h1>
      <p className="lead">Dictate the care plan, check every medicine name and number against your words, confirm, then publish to the patient.</p>
      <DoctorVisit visitId={id} />
      <DoctorCareQuestions encounterId={id} />
      {inpatient && <DoctorWorkbench encounterId={id} />}
      <p className="note"><Link href={`/case/${id}`}>Shared case record</Link> · <Link href={`/patient/${id}`}>Patient screen</Link> · Wispr Flow dictates into whichever box has focus; it is a separate app, not an embedded API.</p>
    </main>
  );
}
