import Link from 'next/link';
import NurseQueue from './queue';
import NurseAlerts from './alerts';
import DeskPatientAccounts from '@/components/DeskPatientAccounts';
import DeskSchemeChecks from '@/components/DeskSchemeChecks';
import Forbidden from '@/components/Forbidden';
import Icon from '@/components/Icon';
import PageHeader from '@/components/PageHeader';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import { getSessionUser } from '@/server/auth';

export const metadata = { title: 'Queue and alerts | Pakka' };

export default async function NursePage() {
  if (!(await guardPage(['nurse', 'desk', 'admin'], '/nurse')).allowed) return <Forbidden />;
  // Scheme checks and patient sign-in help are the registration desk's daily work; nurses rarely need them.
  const desk = (await getSessionUser())?.role === 'desk';
  const deskTools = <><DeskSchemeChecks /><DeskPatientAccounts /></>;
  return <main className="shell wide">
    <PageHeader eyebrow="Nurse and registration desk" title="Queue and alerts"
      lead="Check danger-phrase alerts first, then call the next OPD token."
      actions={<Link className="ui-button secondary" href="/h/demo-ggh/register"><Icon name="mic" />Register a patient</Link>} />
    <StaffGate roles={['nurse', 'desk', 'admin']}>
      <NurseAlerts />
      <NurseQueue />
      {desk ? deskTools : <details className="ui-more">
        <summary>Scheme checks and patient sign-in help</summary>
        {deskTools}
      </details>}
    </StaffGate>
  </main>;
}
