import Link from 'next/link';
import PublicBoard from './public-board';

export default function BoardPage() {
  return <main className="shell">
    <div className="eyebrow">Synthetic Demo General Hospital</div>
    <h1>Token board</h1>
    <p className="lead">Tokens only. No patient names are displayed.</p>
    <PublicBoard />
    <p className="note">Illustrative queue, not connected to a real hospital. <Link href="/">Back to Pakka</Link></p>
  </main>;
}
