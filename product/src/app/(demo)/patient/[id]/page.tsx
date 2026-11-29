import Link from 'next/link';
import { DEMO_ID } from '@/server/demo';
import PatientPlayback from './playback';
import PatientCareQuestions from './care-questions';

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id !== DEMO_ID) return <main className="shell"><h1>Case not found</h1><Link href="/">Back to Pakka</Link></main>;
  return <main className="shell">
    <div className="eyebrow">Synthetic case · Patient view</div>
    <h1>Hear your care instruction</h1>
    <p className="lead">This is a fictional English-language demonstration. A doctor must confirm the instruction before Pakka can speak it.</p>
    <PatientPlayback encounterId={id} />
    <PatientCareQuestions encounterId={id} />
    <p className="note"><Link href={`/case/${id}`}>Shared case record</Link> · Do not use the demo instruction as medical advice.</p>
  </main>;
}
