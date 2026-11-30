import Link from 'next/link';
import AskHospital from './workbench';
import { KioskNote, KioskTitle } from '@/components/KioskHeading';

export default function HospitalAskPage() {
  return <main className="shell wide">
    <div className="eyebrow">Hospital information</div>
    <KioskTitle titleKey="askPageTitle" />
    <AskHospital />
    <KioskNote noteKey="askPageNote"><Link href="/h/demo-ggh/register">Register</Link></KioskNote>
  </main>;
}
