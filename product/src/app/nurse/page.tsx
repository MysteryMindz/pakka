import Link from 'next/link';
import NurseQueue from './queue';

export default function NursePage() {
  return <main className="shell">
    <div className="eyebrow">Synthetic hospital · staff demonstration</div>
    <h1>Registration queue</h1>
    <p className="lead">Call the next OPD token. This is a demo control without authenticated staff access or a hospital queue feed.</p>
    <NurseQueue />
    <p className="note"><Link href="/board">Public token board</Link> · <Link href="/h/demo-ggh/register">Voice registration</Link> · <Link href="/">Back to Pakka</Link></p>
  </main>;
}
