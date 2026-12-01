import Link from 'next/link';
import Forbidden from '@/components/Forbidden';
import PageHeader from '@/components/PageHeader';
import StaffGate from '@/components/StaffGate';
import { guardPage } from '@/lib/page-guard';
import { isVisitId } from '@/lib/visit-id';
import { visitLabel } from '@/server/visit-label';
import HistoryTabs from './tabs';

export const metadata = { title: 'Patient history | Pakka' };

export default async function HistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVisitId(id)) return <main className="shell"><h1>Visit not found</h1><Link href="/">Back to Pakka</Link></main>;
  if (!(await guardPage(['doctor', 'nurse', 'desk', 'admin', 'patient'], `/history/${id}`, id)).allowed) return <Forbidden />;
  const label = visitLabel(id);
  return <main className="shell wide">
    <PageHeader eyebrow={label ? `${label.token} · ${label.department}` : id} title="Patient history"
      lead="Every visit of this patient at this hospital, and what happened in each: complaints, vitals, care plans, forms, tasks and documents." />
    <StaffGate roles={['doctor', 'nurse', 'desk', 'admin', 'patient']}><HistoryTabs visitId={id} /></StaffGate>
  </main>;
}
