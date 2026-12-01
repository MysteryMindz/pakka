import PrintMenu from '@/components/print/PrintMenu';
import Forbidden from '@/components/Forbidden';
import PageHeader from '@/components/PageHeader';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import { isVisitId } from '@/lib/visit-id';
import TaskInbox from './task-inbox';

export const metadata = { title: 'Tasks | Pakka' };

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ visit?: string | string[] }> }) {
  // Opened from a case screen (doctor or Ayushman desk): prefill that visit. Only a well-formed id is used.
  const requested = (await searchParams).visit;
  const visit = typeof requested === 'string' && isVisitId(requested) ? requested : undefined;
  if (!(await guardPage(['doctor', 'nurse', 'desk', 'admin'], visit ? `/tasks?visit=${encodeURIComponent(visit)}` : '/tasks')).allowed) return <Forbidden />;
  return <main className="shell wide">
    <PageHeader eyebrow="Staff handoffs" title="Tasks" actions={<PrintMenu items={[{ href: '/print/handover', label: 'Print my handover' }]} />}
      lead="Send one focused request to the right person by voice or text. You see the recipient and message before anything is sent. A task never changes a clinical record." />
    <StaffGate roles={['doctor', 'nurse', 'desk', 'admin']}><TaskInbox initialVisit={visit} /></StaffGate>
  </main>;
}
