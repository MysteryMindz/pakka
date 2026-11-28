import Link from 'next/link';
import RegistrationWorkbench from './workbench';

export default function RegistrationPage() {
  return <main className="shell">
    <div className="eyebrow">Synthetic Demo General Hospital · OPD arrival</div>
    <h1>Register by voice</h1>
    <p className="lead">One answer at a time. Hear the question, speak, review your words, and confirm the whole form before a demo token is issued.</p>
    <RegistrationWorkbench />
    <p className="note">English voice sample. Browser speech support varies. Typing works when the microphone is unavailable. Do not enter real patient details. <Link href="/">Back to Pakka</Link></p>
  </main>;
}
