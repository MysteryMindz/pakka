import Link from 'next/link';
import { DEMO_ID } from '@/server/demo';
import MitraDesk from './workbench';

export default async function DeskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id !== DEMO_ID) return <main className="shell"><h1>Case not found</h1><Link href="/">Back to Pakka</Link></main>;
  return <main className="shell">
    <div className="eyebrow">Synthetic inpatient case · Ayushman desk</div>
    <h1>Check before filing</h1>
    <p className="lead">One doctor-confirmed detail and the actual stent label must agree. The hospital still files through its existing portal.</p>
    <MitraDesk encounterId={id} />
    <p className="note"><Link href={`/doctor/${id}`}>Doctor review</Link> · <Link href={`/case/${id}`}>Shared case record</Link> · This checklist is illustrative and is not an official PM-JAY rule.</p>
  </main>;
}
