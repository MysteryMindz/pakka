import Forbidden from '@/components/Forbidden';
import PrintDoc from '@/components/print/PrintDoc';
import { authStore } from '@/server/auth';
import { printAccess } from '@/server/print';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Audit log printout | Pakka' };

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Kolkata' });

/** The latest 150 audit events (who did what, to which case). The audit log holds no patient words. */
export default async function AuditPrint() {
  const context = await printAccess('audit', '/print/audit');
  if (!context) return <Forbidden />;
  const { events } = authStore().queryAudit({ limit: 150 });
  return <PrintDoc context={context} title="Audit log" subtitle="Latest 150 events, newest first.">
    <table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Case</th><th>Result</th></tr></thead>
      <tbody>{events.map(event => <tr key={event.id}><td>{when(event.at)}</td><td>{event.userName ?? '—'}{event.role ? ` (${event.role})` : ''}</td>
        <td>{event.action}</td><td>{event.visitId ?? '—'}</td><td className={event.result === 'denied' ? 'print-flag' : undefined}>{event.result}</td></tr>)}</tbody></table>
  </PrintDoc>;
}
