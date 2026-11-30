import Link from 'next/link';
import FormStatusPanel from '@/components/forms/FormStatusPanel';
import { formTemplate } from '@/domain/forms';
import { isInpatientVisit, isVisitId } from '@/lib/visit-id';
import ClaimPackUnavailable from '@/components/ClaimPackUnavailable';
import Forbidden from '@/components/Forbidden';
import { dataMode } from '@/server/config';
import StaffGate from '@/components/StaffGate';
import CareTeamPanel from '@/components/CareTeamPanel';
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
      <p><Link className="home-action" href={`/tasks?visit=${encodeURIComponent(id)}`}>Send task to staff</Link> <span className="hint">A task is a handoff only; it never changes this record.</span></p>
      {inpatient && dataMode() === 'synthetic' && <p className="desk-check"><a href="#claim-record">Jump to the Ayushman desk question and claim sign-off for this inpatient case ↓</a></p>}
      <StaffGate roles={['doctor', 'admin']}>
        {!inpatient && <VisitSummary visitId={id} />}
        {!inpatient && <VitalsPanel visitId={id} canRecord />}
        <DoctorVisit visitId={id} />
        <DoctorCareQuestions encounterId={id} />
        {inpatient && <CareTeamPanel visitId={id} />}
        {inpatient && <FormStatusPanel template={formTemplate('admission')!} visitId={id} />}
        {/* The implant and claim sign-off runs on an illustrative demo rule: synthetic data only. */}
        {inpatient && (dataMode() === 'synthetic' ? <DoctorWorkbench encounterId={id} /> : <ClaimPackUnavailable />)}
      </StaffGate>
      <p className="note"><Link href="/doctor">All my patients</Link> · <Link href={`/case/${id}`}>Shared case record</Link> · Wispr Flow dictates into whichever box has focus; it is a separate app, not an embedded API.</p>
    </main>
  );
}
