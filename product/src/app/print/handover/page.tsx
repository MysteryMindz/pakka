import Forbidden from '@/components/Forbidden';
import PrintDoc from '@/components/print/PrintDoc';
import { knownInpatientCases } from '@/server/assistant-skills';
import { demoService } from '@/server/demo';
import { printAccess } from '@/server/print';
import { registrationService } from '@/server/registration-demo';
import { indiaDay } from '@/server/registration-service';
import { taskStore } from '@/server/task-store';
import { visitLabel } from '@/server/visit-label';
import { vitalsService } from '@/server/vitals-http';
import { doctorWorklist } from '@/server/worklist';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Shift handover printout | Pakka' };

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
/** The token staff know ("GM-001"), else the case id without the demo prefix. */
const short = (id: string) => visitLabel(id)?.token ?? id.replace(/^SYN-/, '');

/** The same handover "handover bana do" reads out, laid out for paper: open tasks, waiting on others, alerts, urgent vitals. */
export default async function HandoverPrint() {
  const context = await printAccess('handover', '/print/handover');
  if (!context) return <Forbidden />;
  const { user } = context;
  const open = (status: string) => status === 'sent' || status === 'acknowledged';
  const inbox = taskStore().list(user, 'inbox').filter(task => open(task.status));
  const sent = taskStore().list(user, 'sent').filter(task => open(task.status));
  const clinical = ['nurse', 'doctor', 'admin'].includes(user.role);
  const alerts = clinical ? registrationService().listSafetyAlerts().filter(alert => alert.status === 'pending') : [];
  const rows = clinical ? doctorWorklist(registrationService(), demoService(), indiaDay(), vitalsService()) : [];
  const urgent = clinical ? [...rows.filter(row => row.vitals?.flag === 'urgent').map(row => `${row.name ?? 'Patient'} (${row.token})`),
    ...knownInpatientCases().filter(id => vitalsService().view(id, true).latest.some(reading => reading.flag === 'urgent')).map(short)] : [];
  return <PrintDoc context={context} title="Shift handover" subtitle={`From ${user.name}. Built from Pakka’s record only; check it before you hand over.`}>
    <h2>Open for me ({inbox.length})</h2>
    {!inbox.length ? <p className="print-empty">No open tasks.</p> : <table><thead><tr><th>Case</th><th>Task</th><th>From</th><th>Priority</th><th>Due</th></tr></thead>
      <tbody>{inbox.map(task => <tr key={task.id}><td>{short(task.encounterId)}</td><td>{task.title}</td><td>{task.sender.name}</td>
        <td className={task.priority === 'urgent' ? 'print-flag' : undefined}>{task.priority}</td><td>{task.dueAt ? time(task.dueAt) : '—'}</td></tr>)}</tbody></table>}
    <h2>Waiting on others ({sent.length})</h2>
    {!sent.length ? <p className="print-empty">Nothing waiting.</p> : <table><thead><tr><th>Case</th><th>Task</th><th>With</th><th>Status</th></tr></thead>
      <tbody>{sent.map(task => <tr key={task.id}><td>{short(task.encounterId)}</td><td>{task.title}</td><td>{task.recipient.name}</td><td>{task.status}</td></tr>)}</tbody></table>}
    {clinical && <>
      <h2>Safety alerts not yet acknowledged ({alerts.length})</h2>
      {!alerts.length ? <p className="print-empty">None.</p> : <ul>{alerts.map(alert => <li key={alert.id}>{time(alert.createdAt)} · {alert.encounterId ? short(alert.encounterId) : 'registration'} · {alert.source === 'vitals' ? 'urgent vitals' : 'danger words'}: “{alert.exactText}”</li>)}</ul>}
      <h2>Latest vitals urgent</h2>
      {!urgent.length ? <p className="print-empty">None.</p> : <ul>{urgent.map(item => <li key={item}>{item}</li>)}</ul>}
    </>}
    <div className="print-sign"><div>Handed over by</div><div>Taken over by</div></div>
  </PrintDoc>;
}
