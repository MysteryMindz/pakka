import Forbidden from '@/components/Forbidden';
import PageHeader from '@/components/PageHeader';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import Rounds from './rounds';

export const metadata = { title: 'Voice rounds | Pakka' };

export default async function VoiceRoundsPage() {
  if (!(await guardPage(['doctor', 'admin'], '/doctor/rounds')).allowed) return <Forbidden />;
  return <main className="shell wide">
    <PageHeader trail={[{ href: '/doctor', label: 'My patients' }]} eyebrow="Doctor" title="Voice ward rounds"
      lead="Pakka reads each patient’s summary from the record and listens. Say “next”, “repeat”, “open” or “stop”, in English, Hindi or Tamil." />
    <StaffGate roles={['doctor', 'admin']}><Rounds /></StaffGate>
  </main>;
}
