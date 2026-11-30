import Forbidden from '@/components/Forbidden';
import PageHeader from '@/components/PageHeader';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import Worklist from './worklist';

export const metadata = { title: 'My patients | Pakka' };

export default async function DoctorWorklistPage() {
  if (!(await guardPage(['doctor', 'admin'], '/doctor')).allowed) return <Forbidden />;
  return <main className="shell wide">
    <PageHeader eyebrow="Doctor" title="My patients" lead="Today’s registered patients. Open a token to review the visit and write the care plan." />
    <StaffGate roles={['doctor', 'admin']}><Worklist /></StaffGate>
  </main>;
}
