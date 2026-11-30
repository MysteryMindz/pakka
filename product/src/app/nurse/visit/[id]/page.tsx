import Link from 'next/link';
import FormStatusPanel from '@/components/forms/FormStatusPanel';
import { formTemplate } from '@/domain/forms';
import VitalsPanel from '@/components/care/VitalsPanel';
import ClaimCaseTimeline from '@/components/claim/ClaimCaseTimeline';
import Forbidden from '@/components/Forbidden';
import StaffGate from '@/components/StaffGate';
import CareTeamPanel from '@/components/CareTeamPanel';
import { guardPage } from '@/lib/page-guard';
import { isInpatientVisit, isVisitId } from '@/lib/visit-id';
import { dataMode } from '@/server/config';

export const metadata = { title: 'Vitals | Pakka' };

/** Nurse station for one visit: record and check vitals (vitals contract V2–V5). */
export default async function NurseVisitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVisitId(id)) return <main className="shell"><h1>Visit not found</h1><Link href="/nurse">Back to the queue</Link></main>;
  if (!(await guardPage(['nurse', 'doctor', 'admin'], `/nurse/visit/${id}`, id)).allowed) return <Forbidden />;
  return <main className="shell wide">
    <div className="eyebrow">Nurse · Visit {id}</div>
    <h1 className="page-title">Vitals</h1>
    <StaffGate roles={['nurse', 'doctor', 'admin']}>
      <VitalsPanel visitId={id} canRecord />
      {isInpatientVisit(id) && <CareTeamPanel visitId={id} />}
      {isInpatientVisit(id) && <FormStatusPanel template={formTemplate('admission')!} visitId={id} />}
      {dataMode() === 'synthetic' && id.startsWith('SYN-') && isInpatientVisit(id) && <ClaimCaseTimeline encounterId={id} />}
    </StaffGate>
    <p className="note"><Link href="/nurse">Back to the queue</Link> · <Link href={`/token/${encodeURIComponent(id)}`}>Token status</Link></p>
  </main>;
}
