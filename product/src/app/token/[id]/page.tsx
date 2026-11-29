import Link from 'next/link';
import { isVisitId } from '@/lib/visit-id';
import { dataMode } from '@/server/config';
import { registrationService } from '@/server/registration-demo';
import TokenStatusPanel from './status';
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
    <h1>{record.token}</h1>
    <p className="lead">{record.department} · {record.room}</p>
    <StaffGate roles={['patient', 'nurse', 'desk', 'doctor', 'admin']}><TokenStatusPanel encounterId={id} /></StaffGate>
    <section className="panel">
      <h2>Staff review required</h2>
      <p>This department is an illustrative suggestion. Ask registration staff to confirm the right department and room. This token is not from a real hospital queue.</p>
      <p>Visit type: OPD. This token does not establish PM-JAY eligibility or create a claim.</p>
      <Link href={`/patient/${encodeURIComponent(id)}`}>My care plan</Link>
      <p><Link href="/h/demo-ggh/ask">Ask the demo hospital for directions or facilities</Link></p>
    </section>
  </main>;
}
