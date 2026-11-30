import Link from 'next/link';
import Forbidden from '@/components/Forbidden';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import { isVisitId } from '@/lib/visit-id';
import TaskInbox from './task-inbox';

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ visit?: string | string[] }> }) {
  // Opened from a case screen (doctor or Ayushman desk): prefill that visit. Only a well-formed id is used.
  const requested = (await searchParams).visit;
  const visit = typeof requested === 'string' && isVisitId(requested) ? requested : undefined;
  if (!(await guardPage(['doctor', 'nurse', 'desk', 'admin'], visit ? `/tasks?visit=${encodeURIComponent(visit)}` : '/tasks')).allowed) return <Forbidden />;
  return <main className="shell wide">
    <div className="eyebrow">Pakka · Staff automation</div>
    <h1>Task inbox</h1>
    <p className="lead">Send a focused request to the right employee by voice or text. Pakka shows the recipient and message before anything leaves the screen.</p>
    <StaffGate roles={['doctor', 'nurse', 'desk', 'admin']}><TaskInbox initialVisit={visit} /></StaffGate>
    <p className="note"><Link href="/">Back to Pakka</Link> · Tasks are internal handoffs; they do not change a clinical record until the responsible clinician confirms it.</p>
  </main>;
}
