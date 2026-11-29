import StaffGate from '@/components/StaffGate';
import Worklist from './worklist';

export const metadata = { title: 'My patients | Pakka' };

export default function DoctorWorklistPage() {
  return <main className="shell wide">
    <div className="eyebrow">Doctor</div>
    <h1 className="page-title">My patients</h1>
    <StaffGate roles={['doctor', 'admin']}><Worklist /></StaffGate>
  </main>;
}
