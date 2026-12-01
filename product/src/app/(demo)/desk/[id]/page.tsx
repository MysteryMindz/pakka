import HealthIdPanel from '@/components/care/HealthIdPanel';
import { patientBasics } from '@/server/print';
import PrintMenu from '@/components/print/PrintMenu';
import Link from 'next/link';
import FormStatusPanel from '@/components/forms/FormStatusPanel';
import { formTemplate } from '@/domain/forms';
import ClaimPackUnavailable from '@/components/ClaimPackUnavailable';
import Forbidden from '@/components/Forbidden';
import StaffGate from '@/components/StaffGate';
import CareTeamPanel from '@/components/CareTeamPanel';
import ClaimCaseTimeline from '@/components/claim/ClaimCaseTimeline';
import { guardPage } from '@/lib/page-guard';
import { isInpatientVisit, isVisitId } from '@/lib/visit-id';
import { dataMode } from '@/server/config';
import { DEMO_CASES, demoService } from '@/server/demo';
import MitraDesk from './workbench';

export default async function DeskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVisitId(id) || !isInpatientVisit(id)) return <main className="shell"><h1>Case not found</h1><Link href="/">Back to Pakka</Link></main>;
  if (!(await guardPage(['desk', 'admin'], `/desk/${id}`)).allowed) return <Forbidden />;
  // Synthetic-only: checklists run on illustrative package rules, for synthetic inpatient cases that exist.
  const available = dataMode() === 'synthetic' && id.startsWith('SYN-') && Boolean(demoService().get(id));
  return <main className="shell">
    <div className="eyebrow">{available ? 'Synthetic inpatient case' : 'Inpatient episode'} · Ayushman desk</div>
    <h1>Check before filing</h1>
    <p className="lead">Every doctor-confirmed detail and the actual documents must agree. The hospital still files through its existing portal.</p>
    <div className="page-actions print-row"><Link className="ui-button secondary" href={`/history/${encodeURIComponent(id)}`}>🕘 History</Link><PrintMenu items={[{ href: `/print/claim/${encodeURIComponent(id)}`, label: 'Claim checklist' }, { href: `/print/form/admission/${encodeURIComponent(id)}`, label: 'Admission form' }]} /></div>
    <p><Link className="home-action" href={`/tasks?visit=${encodeURIComponent(id)}`}>Send task to staff</Link> <span className="hint">A task is a handoff only; it never changes this checklist.</span></p>
    <StaffGate roles={['desk', 'admin']}>
      <CareTeamPanel visitId={id} />
      <FormStatusPanel template={formTemplate('admission')!} visitId={id} />
      {available ? <MitraDesk encounterId={id} /> : <ClaimPackUnavailable />}
      {dataMode() === 'synthetic' && id.startsWith('SYN-') && <ClaimCaseTimeline encounterId={id} />}
      {available && <HealthIdPanel visitId={id} patientLanguage={patientBasics(id)?.language ?? 'hi'} />}
    </StaffGate>
    {dataMode() === 'synthetic' && <p className="note">Synthetic demo cases: {DEMO_CASES.map((demo, index) => <span key={demo.id}>{index > 0 && ' · '}
      {demo.id === id ? <strong>{demo.description}</strong> : <Link href={`/desk/${demo.id}`}>{demo.description}</Link>}</span>)}</p>}
    <p className="note"><Link href={`/doctor/${id}`}>Doctor review</Link> · <Link href={`/case/${id}`}>Shared case record</Link> · This checklist is illustrative and is not an official PM-JAY rule.</p>
  </main>;
}
