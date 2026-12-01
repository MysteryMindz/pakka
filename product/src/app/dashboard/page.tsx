import Forbidden from '@/components/Forbidden';
import PageHeader from '@/components/PageHeader';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import TodayBoard from './today';

export const metadata = { title: 'Today | Pakka' };

export default async function DashboardPage() {
  if (!(await guardPage(['doctor', 'nurse', 'desk', 'admin'], '/dashboard')).allowed) return <Forbidden />;
  return <main className="shell wide">
    <PageHeader eyebrow="Your day" title="Today"
      lead="Everything done and still to do, in one place. It updates by itself; each line opens the screen where you do it." />
    <StaffGate roles={['doctor', 'nurse', 'desk', 'admin']}><TodayBoard /></StaffGate>
  </main>;
}
