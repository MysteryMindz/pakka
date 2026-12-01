import Forbidden from '@/components/Forbidden';
import PrintDoc from '@/components/print/PrintDoc';
import { isVisitId } from '@/lib/visit-id';
import { authStore } from '@/server/auth';
import { demoService } from '@/server/demo';
import { caseLine, printAccess } from '@/server/print';
import { registrationService } from '@/server/registration-demo';
import { vitalsService } from '@/server/vitals-http';
import { visitSummary } from '@/server/visit-summary';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Visit summary printout | Pakka' };

const SOURCE: Record<string, string> = { registration: 'Registration', intake: 'Intake', vitals: 'Vitals', alert: 'Alert', previous_visit: 'Previous visit' };

export default async function SummaryPrint({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVisitId(id)) return <Forbidden />;
  const context = await printAccess('summary', `/print/summary/${id}`, id);
  if (!context) return <Forbidden />;
  const summary = visitSummary(id, { registration: registrationService(), visits: demoService(), vitals: vitalsService(), auth: authStore() });
  return <PrintDoc context={context} title="Visit summary" subtitle="Compiled from the visit record only (no AI)." caseLine={caseLine(id)}>
    {!summary ? <p className="print-empty">Visit not found.</p> : <>
      <table>
        <thead><tr><th style={{ width: '70%' }}>Line</th><th>Source</th></tr></thead>
        <tbody>{summary.lines.map((line, index) => <tr key={index}>
          <td className={line.flag ? 'print-flag' : undefined}>{line.flag === 'urgent' ? 'URGENT: ' : line.flag === 'attention' ? 'Attention: ' : ''}{line.text}
            {line.exactText && line.exactText !== line.text && <div className="print-note">Said: “{line.exactText}”</div>}</td>
          <td>{SOURCE[line.source] ?? line.source}</td>
        </tr>)}</tbody>
      </table>
      {summary.previousVisits.length > 0 && <><h2>Previous visits</h2>
        <ul>{summary.previousVisits.map(visit => <li key={visit.encounterId}>{visit.day ?? ''} {visit.department ?? ''}: {visit.problem ?? 'no problem recorded'}{visit.plan.length ? `. Plan: ${visit.plan.join(' ')}` : ''}</li>)}</ul></>}
      <p className="print-note">{summary.notice}</p>
    </>}
  </PrintDoc>;
}
