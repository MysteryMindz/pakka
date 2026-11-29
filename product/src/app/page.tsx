import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="shell">
      <div className="eyebrow">Synthetic demonstration · core build in progress</div>
      <h1>Pakka</h1>
      <p className="lead">A spoken answer should reach the right person, with its source and confirmation intact.</p>
      <section aria-labelledby="core-heading" className="panel">
        <h2 id="core-heading">The core journey</h2>
        <ol>
          <li>A doctor speaks and reviews the exact clinical words.</li>
          <li>A patient hears only confirmed instructions and can repeat them back.</li>
          <li>The claims desk sees the separate evidence it still needs.</li>
        </ol>
        <p className="note">This new application is being built beside the existing claims demo. No real patient or hospital data belongs here.</p>
        <Link href="/case/SYN-IPD-001">Open the shared synthetic case →</Link>
      </section>
      <section className="panel" aria-labelledby="arrival-heading">
        <h2 id="arrival-heading">Hospital arrival</h2>
        <p>Speak through a synthetic OPD registration, review each captured answer, and receive an illustrative department token.</p>
        <Link href="/h/demo-ggh/register">Start voice registration →</Link>
        <p><Link href="/nurse">Open nurse queue</Link> · <Link href="/board">Open public token board</Link></p>
        <p><Link href="/h/demo-ggh/ask">Ask the demo hospital by voice</Link></p>
      </section>
    </main>
  );
}
