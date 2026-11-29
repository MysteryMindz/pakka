import Link from 'next/link';
import AskHospital from './workbench';

export default function HospitalAskPage() {
  return <main className="shell">
    <div className="eyebrow">Synthetic Demo General Hospital · English voice sample</div>
    <h1>Ask the hospital</h1>
    <p className="lead">Ask a practical question by voice or text. Pakka answers only from the labeled demo hospital information.</p>
    <AskHospital />
    <p className="note">These rooms and counters are fictional. The answer engine gives no medical advice, eligibility decision, or live queue information. <Link href="/h/demo-ggh/register">Register a synthetic visit</Link> · <Link href="/">Back to Pakka</Link></p>
  </main>;
}
