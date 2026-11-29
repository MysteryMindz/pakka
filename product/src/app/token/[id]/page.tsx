import Link from 'next/link';
import { registrationService } from '@/server/registration-demo';
import TokenStatusPanel from './status';

export const dynamic = 'force-dynamic';

export default async function TokenPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const record = id.startsWith('SYN-OPD-') ? registrationService().get(id) : null;
  if (!record) return <main className="shell"><h1>Token not found</h1><Link href="/h/demo-ggh/register">Return to registration</Link></main>;
  return <main className="shell">
    <div className="eyebrow">Synthetic OPD token · {record.day}</div>
    <h1>{record.token}</h1>
    <p className="lead">{record.department} · {record.room}</p>
    <TokenStatusPanel encounterId={id} />
    <section className="panel">
      <h2>Staff review required</h2>
      <p>This department is an illustrative suggestion. Ask registration staff to confirm the right department and room. This token is not from a real hospital queue.</p>
      <p>Visit type: OPD. This token does not establish PM-JAY eligibility or create a claim.</p>
      <Link href="/h/demo-ggh/register">Register another synthetic visit</Link>
      <p><Link href="/h/demo-ggh/ask">Ask the demo hospital for directions or facilities</Link></p>
    </section>
  </main>;
}
