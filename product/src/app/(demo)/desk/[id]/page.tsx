import Link from 'next/link';
import { DEMO_ID } from '@/server/demo';
import Forbidden from '@/components/Forbidden';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import MitraDesk from './workbench';

export default async function DeskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id !== DEMO_ID) return <main className="shell"><h1>Case not found</h1><Link href="/">Back to Pakka</Link></main>;
  if (!(await guardPage(['desk', 'admin'], `/desk/${id}`)).allowed) return <Forbidden />;
  return <main className="shell">
    <div className="eyebrow">Synthetic inpatient case · Ayushman desk</div>
    <h1>Check before filing</h1>
    <p className="lead">One doctor-confirmed detail and the actual stent label must agree. The hospital still files through its existing portal.</p>
    <StaffGate roles={['desk', 'admin']}><MitraDesk encounterId={id} /></StaffGate>
    <p className="note"><Link href={`/doctor/${id}`}>Doctor review</Link> · <Link href={`/case/${id}`}>Shared case record</Link> · This checklist is illustrative and is not an official PM-JAY rule.</p>
  </main>;
}
