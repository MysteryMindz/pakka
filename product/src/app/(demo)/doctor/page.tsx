import Forbidden from '@/components/Forbidden';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import Worklist from './worklist';

export const metadata = { title: 'My patients | Pakka' };

export default async function DoctorWorklistPage() {
  if (!(await guardPage(['doctor', 'admin'], '/doctor')).allowed) return <Forbidden />;
  return <main className="shell wide">
    <div className="eyebrow">Doctor</div>
    <h1 className="page-title">My patients</h1>
    <StaffGate roles={['doctor', 'admin']}><Worklist /></StaffGate>
  </main>;
}
