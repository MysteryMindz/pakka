import { patientBasics } from '@/server/print';
import HealthIdPanel from '@/components/care/HealthIdPanel';
import PrintMenu from '@/components/print/PrintMenu';
import Link from 'next/link';
import FormStatusPanel from '@/components/forms/FormStatusPanel';
import { formTemplate } from '@/domain/forms';
import VitalsPanel from '@/components/care/VitalsPanel';
import ClaimCaseTimeline from '@/components/claim/ClaimCaseTimeline';
import Forbidden from '@/components/Forbidden';
import PageHeader from '@/components/PageHeader';
import StaffGate from '@/components/StaffGate';
import CareTeamPanel from '@/components/CareTeamPanel';
import FollowupCall from '@/components/care/FollowupCall';
import { guardPage } from '@/lib/page-guard';
import { isInpatientVisit, isVisitId } from '@/lib/visit-id';
import { dataMode } from '@/server/config';
import { visitLabel } from '@/server/visit-label';

export const metadata = { title: 'Vitals | Pakka' };

/** Nurse station for one visit: record and check vitals (vitals contract V2–V5). */
export default async function NurseVisitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVisitId(id)) return <main className="shell"><h1>Visit not found</h1><Link href="/nurse">Back to the queue</Link></main>;
  if (!(await guardPage(['nurse', 'doctor', 'admin'], `/nurse/visit/${id}`, id)).allowed) return <Forbidden />;
  const label = visitLabel(id);
  return <main className="shell wide">
    <PageHeader trail={[{ href: '/nurse', label: 'Queue and alerts' }]}
      eyebrow={label ? `${label.department} · ${label.room}` : `Visit ${id}`}
      title={label ? `${label.token} · Vitals` : 'Vitals'}
      lead="Say or type the readings, check them, then save."
      actions={<><Link className="ui-button secondary" href={`/history/${encodeURIComponent(id)}`}>🕘 History</Link><Link className="ui-button secondary" href={`/token/${encodeURIComponent(id)}`}>Token status</Link>
        <PrintMenu items={[{ href: `/print/vitals/${encodeURIComponent(id)}`, label: 'Vitals chart' }, { href: `/print/summary/${encodeURIComponent(id)}`, label: 'Visit summary' },
          { href: `/print/care-plan/${encodeURIComponent(id)}`, label: 'Care plan' }, ...(label ? [{ href: `/print/token/${encodeURIComponent(id)}`, label: 'Token slip' }] : []),
          ...(isInpatientVisit(id) ? [{ href: `/print/form/admission/${encodeURIComponent(id)}`, label: 'Admission form' }] : [])]} /></>} />
    <StaffGate roles={['nurse', 'doctor', 'admin']}>
      <VitalsPanel visitId={id} canRecord />
      {dataMode() === 'synthetic' && <HealthIdPanel visitId={id} patientLanguage={patientBasics(id)?.language ?? 'hi'} />}
      {dataMode() === 'synthetic' && <FollowupCall visitId={id} />}
      {isInpatientVisit(id) && <CareTeamPanel visitId={id} />}
      {isInpatientVisit(id) && <FormStatusPanel template={formTemplate('admission')!} visitId={id} />}
      {dataMode() === 'synthetic' && id.startsWith('SYN-') && isInpatientVisit(id) && <ClaimCaseTimeline encounterId={id} />}
    </StaffGate>
  </main>;
}
