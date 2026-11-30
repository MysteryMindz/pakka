import Link from 'next/link';
import RegistrationWorkbench from './workbench';
import { KioskNote, KioskTitle } from '@/components/KioskHeading';
import HospitalName from '@/components/HospitalName';

export default function RegistrationPage() {
  return <main className="shell wide">
    <div className="eyebrow"><HospitalName fallback="Pakka" /> · OPD</div>
    <KioskTitle titleKey="registerTitle" />
    <RegistrationWorkbench />
    <KioskNote noteKey="registerNote"><Link href="/">Pakka</Link></KioskNote>
  </main>;
}
