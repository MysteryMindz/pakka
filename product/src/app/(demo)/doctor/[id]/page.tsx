import { patientBasics } from '@/server/print';
import HealthIdPanel from '@/components/care/HealthIdPanel';
import PrintMenu from '@/components/print/PrintMenu';
import Link from 'next/link';
import FormStatusPanel from '@/components/forms/FormStatusPanel';
import { formTemplate } from '@/domain/forms';
import { isInpatientVisit, isVisitId } from '@/lib/visit-id';
import ClaimPackUnavailable from '@/components/ClaimPackUnavailable';
import Forbidden from '@/components/Forbidden';
import Icon from '@/components/Icon';
import PageHeader from '@/components/PageHeader';
import { dataMode } from '@/server/config';
import { visitLabel } from '@/server/visit-label';
import StaffGate from '@/components/StaffGate';
import CareTeamPanel from '@/components/CareTeamPanel';
import { guardPage } from '@/lib/page-guard';
import DoctorVisit from '@/components/care/DoctorVisit';
import VisitSummary from '@/components/care/VisitSummary';
import VitalsPanel from '@/components/care/VitalsPanel';
import DoctorWorkbench from './workbench';
import DoctorCareQuestions from './care-questions';


export default async function DoctorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ bedside?: string | string[] }> }) {
  const { id } = await params;
  // ?bedside=1: one device at the bedside shows both sides of the conversation (opened by "start the interpreter").
  const bedside = (await searchParams).bedside === '1';
  if (!isVisitId(id)) return <main className="shell"><h1>Visit not found</h1><Link href="/doctor">Back to my patients</Link></main>;
  if (!(await guardPage(['doctor', 'admin'], `/doctor/${id}`)).allowed) return <Forbidden />;
  const inpatient = isInpatientVisit(id);
  const synthetic = dataMode() === 'synthetic';
  const label = visitLabel(id);
  // The page in the order the doctor works: read, check vitals, write the plan, talk it through, answer questions.
  const steps: [string, string][] = inpatient
    ? [['care-plan', 'Care plan'], ['talk', 'Talk with the patient'], ['questions', 'Patient questions'], ['care-team', 'Care team'], ['admission-form', 'Admission form'], ['claim-record', 'Claim details and sign-off']]
    : [['summary', 'Before you see the patient'], ['vitals', 'Vitals'], ['care-plan', 'Care plan'], ['talk', 'Talk with the patient'], ['questions', 'Patient questions']];

  return (
    <main className="shell wide">
      <PageHeader
        trail={[{ href: '/doctor', label: 'My patients' }]}
        eyebrow={label ? `${label.department} · ${label.room}` : inpatient ? `Inpatient case · ${id}` : 'Outpatient visit'}
        title={label ? `${label.token} · Doctor review` : 'Doctor review'}
        lead="Dictate the care plan, check every medicine name and number against your words, confirm, then share it with the patient."
        actions={<>
          <Link className="ui-button secondary" href={`/tasks?visit=${encodeURIComponent(id)}`}><Icon name="send" />Send task to staff</Link>
          {inpatient && synthetic && <Link className="ui-button secondary" href={`/case/${id}`}>Shared case record</Link>}
          <Link className="ui-button secondary" href={`/history/${encodeURIComponent(id)}`}>🕘 History</Link>
          <PrintMenu items={[{ href: `/print/care-plan/${encodeURIComponent(id)}`, label: 'Care plan' }, { href: `/print/summary/${encodeURIComponent(id)}`, label: 'Visit summary' },
            { href: `/print/vitals/${encodeURIComponent(id)}`, label: 'Vitals chart' }, ...(inpatient ? [{ href: `/print/form/admission/${encodeURIComponent(id)}`, label: 'Admission form' }] : [])]} />
        </>} />
      <div className="visit-layout">
        <nav className="visit-steps" aria-label="On this page">
          <p className="visit-steps-title">On this page</p>
          <ol>{steps.map(([anchor, text], index) => <li key={anchor}><a href={`#${anchor}`}><span>{index + 1}</span>{text}</a></li>)}</ol>
          <p className="visit-steps-tip">Wispr Flow types into whichever box has focus. It is a separate app on this computer.</p>
        </nav>
        <div className="visit-sections">
          <StaffGate roles={['doctor', 'admin']}>
            {!inpatient && <div id="summary" className="visit-anchor"><VisitSummary visitId={id} /></div>}
            {!inpatient && <div id="vitals" className="visit-anchor"><VitalsPanel visitId={id} canRecord /></div>}
            <div id="care-plan" className="visit-anchor"><DoctorVisit visitId={id} bedside={bedside} /></div>
            {synthetic && <div className="visit-anchor"><HealthIdPanel visitId={id} patientLanguage={patientBasics(id)?.language ?? 'hi'} /></div>}
            <div id="questions" className="visit-anchor"><DoctorCareQuestions encounterId={id} /></div>
            {inpatient && <div id="care-team" className="visit-anchor"><CareTeamPanel visitId={id} /></div>}
            {inpatient && <div id="admission-form" className="visit-anchor"><FormStatusPanel template={formTemplate('admission')!} visitId={id} /></div>}
            {/* The implant and claim sign-off runs on an illustrative demo rule: synthetic data only. */}
            {inpatient && (synthetic ? <DoctorWorkbench encounterId={id} /> : <div id="claim-record" className="visit-anchor"><ClaimPackUnavailable /></div>)}
          </StaffGate>
        </div>
      </div>
    </main>
  );
}
