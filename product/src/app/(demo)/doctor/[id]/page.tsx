import Link from 'next/link';
import { DEMO_ID } from '@/server/demo';
import DoctorWorkbench from './workbench';
import DoctorCareQuestions from './care-questions';

export default async function DoctorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id !== DEMO_ID) return <main className="shell"><h1>Case not found</h1><Link href="/">Back to Pakka</Link></main>;
  return (
    <main className="shell">
      <div className="eyebrow">Synthetic case · Doctor view</div>
      <h1>Doctor review</h1>
      <p className="lead">Speak the procedure detail or a synthetic care instruction, inspect the exact text and numbers, then confirm before any patient playback.</p>
      <DoctorWorkbench encounterId={id} />
      <DoctorCareQuestions encounterId={id} />
      <p className="note"><Link href={`/case/${id}`}>Shared case record</Link> · <Link href={`/patient/${id}`}>Patient playback</Link> · Wispr Flow can dictate into the focused box; it is a separate app, not an embedded API.</p>
    </main>
  );
}
