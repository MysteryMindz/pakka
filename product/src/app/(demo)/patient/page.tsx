import StaffGate from '@/components/StaffGate';
import MyVisits from './my-visits';

export const metadata = { title: 'My visits | Pakka' };

export default function PatientHomePage() {
  return <main className="shell narrow">
    <div className="eyebrow">Patient</div>
    <h1 className="page-title">My visits</h1>
    <StaffGate roles={['patient']}><MyVisits /></StaffGate>
  </main>;
}
