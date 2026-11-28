import Link from 'next/link';
import { DEMO_ID } from '@/server/demo';
import DoctorWorkbench from './workbench';

export default async function DoctorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id !== DEMO_ID) return <main className="shell"><h1>Case not found</h1><Link href="/">Back to Pakka</Link></main>;
  return (
    <main className="shell">
      <div className="eyebrow">Synthetic case · Doctor view</div>
      <h1>Doctor review</h1>
      <p className="lead">Speak the exact procedure detail, inspect the text, and confirm the proposed fact.</p>
      <DoctorWorkbench encounterId={id} />
      <p className="note"><Link href={`/case/${id}`}>Shared case record</Link> · Wispr Flow can dictate into the focused box; it is a separate app, not an embedded API.</p>
    </main>
  );
}
