import Link from 'next/link';
import { demoService, isDemoCase } from '@/server/demo';
import ResetDemoButton from './reset-button';
import Forbidden from '@/components/Forbidden';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import { formatInstruction, readInstruction } from '@/domain/instructions';

export const dynamic = 'force-dynamic';

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isDemoCase(id)) return <main className="shell"><h1>Case not found</h1><Link href="/">Back to Pakka</Link></main>;
  // Guard before reading the record: this page renders patient data on the server.
  if (!(await guardPage(['desk', 'admin', 'doctor'], `/case/${id}`)).allowed) return <Forbidden />;
  const snapshot = demoService().get(id);
  if (!snapshot) return <main className="shell"><h1>Case not found</h1></main>;

  return (
    <main className="shell">
      <div className="eyebrow">Synthetic inpatient case · {id}</div>
      <h1>Shared record</h1>
      <p className="lead">Every role will use this versioned encounter. The case is at revision {snapshot.encounter.revision}.</p>
      <StaffGate roles={['desk', 'admin', 'doctor']}>
      <section className="panel" aria-labelledby="facts-heading">
        <h2 id="facts-heading">Facts received</h2>
        {snapshot.encounter.facts.length ? (
          <ul>{snapshot.encounter.facts.map((fact, index) => <li key={`${fact.id}-${fact.revision}-${index}`}>{fact.kind}: {fact.kind === 'clinical_instruction' && readInstruction(fact.value) ? formatInstruction(readInstruction(fact.value)!) : fact.value} · {fact.status} · source {fact.source.id}</li>)}</ul>
        ) : <p>No voice or staff facts have been added yet.</p>}
      </section>
      <ResetDemoButton id={id} />
      </StaffGate>
      <p className="note"><Link href={`/doctor/${id}`}>Doctor review</Link> · <Link href={`/patient/${id}`}>Patient playback</Link> · <Link href={`/desk/${id}`}>Ayushman desk</Link> · <Link href="/">Back to overview</Link> · This is synthetic data. No government claim is being submitted.</p>
    </main>
  );
}
