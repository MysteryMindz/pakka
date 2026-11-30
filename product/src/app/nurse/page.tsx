import Link from 'next/link';
import NurseQueue from './queue';
import NurseAlerts from './alerts';
import DeskPatientAccounts from '@/components/DeskPatientAccounts';
import DeskSchemeChecks from '@/components/DeskSchemeChecks';
import Forbidden from '@/components/Forbidden';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';

export default async function NursePage() {
  if (!(await guardPage(['nurse', 'desk', 'admin'], '/nurse')).allowed) return <Forbidden />;
  return <main className="shell">
    <div className="eyebrow">Nurse and registration desk</div>
    <h1>Registration queue</h1>
    <p className="lead">Danger-phrase alerts first, then call the next OPD token.</p>
    <StaffGate roles={['nurse', 'desk', 'admin']}>
      <NurseAlerts />
      <NurseQueue />
      <DeskSchemeChecks />
      <DeskPatientAccounts />
    </StaffGate>
    <p className="note"><Link href="/board">Public token board</Link> · <Link href="/h/demo-ggh/register">Voice registration</Link> · <Link href="/">Back to Pakka</Link></p>
  </main>;
}
