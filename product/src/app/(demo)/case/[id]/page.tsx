import Link from 'next/link';
import { DEMO_ID, demoService } from '@/server/demo';
import ResetDemoButton from './reset-button';
import { formatInstruction, readInstruction } from '@/domain/instructions';

export const dynamic = 'force-dynamic';

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id !== DEMO_ID) return <main className="shell"><h1>Case not found</h1><Link href="/">Back to Pakka</Link></main>;
  const snapshot = demoService().get(id);
  if (!snapshot) return <main className="shell"><h1>Case not found</h1></main>;

  return (
    <main className="shell">
      <div className="eyebrow">Synthetic inpatient case · {id}</div>
      <h1>Shared record</h1>
      <p className="lead">Every role will use this versioned encounter. The case is at revision {snapshot.encounter.revision}.</p>
      <section className="panel" aria-labelledby="facts-heading">
        <h2 id="facts-heading">Facts received</h2>
        {snapshot.encounter.facts.length ? (
          <ul>{snapshot.encounter.facts.map((fact, index) => <li key={`${fact.id}-${fact.revision}-${index}`}>{fact.kind}: {fact.kind === 'clinical_instruction' && readInstruction(fact.value) ? formatInstruction(readInstruction(fact.value)!) : fact.value} · {fact.status} · source {fact.source.id}</li>)}</ul>
        ) : <p>No voice or staff facts have been added yet.</p>}
      </section>
      <ResetDemoButton />
      <p className="note"><Link href={`/doctor/${id}`}>Doctor review</Link> · <Link href={`/patient/${id}`}>Patient playback</Link> · <Link href={`/desk/${id}`}>Ayushman desk</Link> · <Link href="/">Back to overview</Link> · This is synthetic data. No government claim is being submitted.</p>
    </main>
  );
}
