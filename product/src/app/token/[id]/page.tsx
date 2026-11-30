import Link from 'next/link';
import { isVisitId } from '@/lib/visit-id';
import { dataMode } from '@/server/config';
import { registrationService } from '@/server/registration-demo';
import TokenStatusPanel from './status';
import TokenReview from './review';
import Forbidden from '@/components/Forbidden';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';

export const dynamic = 'force-dynamic';

export default async function TokenPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await guardPage(['patient', 'nurse', 'desk', 'doctor', 'admin'], `/token/${id}`, id)).allowed) return <Forbidden />;
  const record = isVisitId(id) ? registrationService().get(id) : null;
  if (!record) return <main className="shell"><h1>Token not found</h1><Link href="/h/demo-ggh/register">Return to registration</Link></main>;
  return <main className="shell">
    <div className="eyebrow">{dataMode() === 'synthetic' ? 'Synthetic OPD token' : 'OPD token'} · {record.day}</div>
    <h1 className="token-big">{record.token}</h1>
    <p className="lead">{record.department} · {record.room}</p>
    <StaffGate roles={['patient', 'nurse', 'desk', 'doctor', 'admin']}><TokenStatusPanel encounterId={id} /></StaffGate>
    <TokenReview encounterId={id} />
  </main>;
}
