import Link from 'next/link';
import AskHospital from './workbench';

export default function HospitalAskPage() {
  return <main className="shell wide">
    <div className="eyebrow">Hospital information</div>
    <h1 className="page-title">Ask the hospital</h1>
    <AskHospital />
    <p className="note">Answers come only from the hospital&apos;s published information: where things are and how the hospital works. No medical advice. For anything else, ask the help desk. <Link href="/h/demo-ggh/register">Register a visit</Link></p>
  </main>;
}
