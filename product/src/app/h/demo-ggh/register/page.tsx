import Link from 'next/link';
import RegistrationWorkbench from './workbench';

export default function RegistrationPage() {
  return <main className="shell wide">
    <div className="eyebrow">Synthetic Demo General Hospital · OPD arrival</div>
    <h1 className="page-title">Register by voice</h1>
    <RegistrationWorkbench />
    <p className="note">Speak or type in your language. You can give several details in one sentence; every answer is shown for review before the demo token is issued. Browser speech support varies, and typing always works. Do not enter real patient details. <Link href="/">Back to Pakka</Link></p>
  </main>;
}
