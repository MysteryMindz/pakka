import Link from 'next/link';
import { isInpatientVisit, isVisitId } from '@/lib/visit-id';
import ClaimPackUnavailable from '@/components/ClaimPackUnavailable';
import Forbidden from '@/components/Forbidden';
import { dataMode } from '@/server/config';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import DoctorVisit from '@/components/care/DoctorVisit';
import VisitSummary from '@/components/care/VisitSummary';
import VitalsPanel from '@/components/care/VitalsPanel';
import DoctorWorkbench from './workbench';
import DoctorCareQuestions from './care-questions';


export default async function DoctorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVisitId(id)) return <main className="shell"><h1>Visit not found</h1><Link href="/">Back to Pakka</Link></main>;
  if (!(await guardPage(['doctor', 'admin'], `/doctor/${id}`)).allowed) return <Forbidden />;
  const inpatient = isInpatientVisit(id);
  return (
    <main className="shell wide">
      <div className="eyebrow">Doctor · Visit {id}</div>
      <h1 className="page-title">Doctor review</h1>
      <p className="lead">Dictate the care plan, check every medicine name and number against your words, confirm, then publish to the patient.</p>
      <StaffGate roles={['doctor', 'admin']}>
        {!inpatient && <VisitSummary visitId={id} />}
        {!inpatient && <VitalsPanel visitId={id} canRecord />}
        <DoctorVisit visitId={id} />
        <DoctorCareQuestions encounterId={id} />
        {/* The implant and claim sign-off runs on an illustrative demo rule: synthetic data only. */}
        {inpatient && (dataMode() === 'synthetic' ? <DoctorWorkbench encounterId={id} /> : <ClaimPackUnavailable />)}
      </StaffGate>
      <p className="note"><Link href="/doctor">All my patients</Link> · <Link href={`/case/${id}`}>Shared case record</Link> · Wispr Flow dictates into whichever box has focus; it is a separate app, not an embedded API.</p>
    </main>
  );
}
