import Forbidden from '@/components/Forbidden';
import PrintDoc from '@/components/print/PrintDoc';
import { rangesApply } from '@/domain/vitals';
import { isVisitId } from '@/lib/visit-id';
import { caseLine, printAccess } from '@/server/print';
import { visitAge, vitalsService } from '@/server/vitals-http';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Vitals printout | Pakka' };

const NAMES: Record<string, string> = { bp: 'BP', pulse: 'Pulse', temperature: 'Temperature', spo2: 'SpO2', rr: 'Breathing rate', weight: 'Weight', height: 'Height', sugar: 'Blood sugar' };
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

export default async function VitalsPrint({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVisitId(id)) return <Forbidden />;
  const context = await printAccess('vitals', `/print/vitals/${id}`, id);
  if (!context) return <Forbidden />;
  const checked = rangesApply(visitAge(id));
  const view = vitalsService().view(id, checked);
  return <PrintDoc context={context} title="Vitals chart" subtitle={checked ? 'Labels compare with usual adult ranges. Not a diagnosis.' : 'No range labels (under 18 or age not known).'} caseLine={caseLine(id)}>
    {!view.records.length ? <p className="print-empty">No vitals recorded for this visit.</p> : <>
      <h2>Latest readings</h2>
      <table><thead><tr><th>Reading</th><th>Value</th><th>Label</th><th>When</th></tr></thead>
        <tbody>{view.latest.map(reading => <tr key={reading.kind}><td>{NAMES[reading.kind] ?? reading.kind}</td><td>{reading.value} {reading.unit}</td>
          <td className={reading.flag === 'urgent' ? 'print-flag' : undefined}>{reading.flagText ?? '—'}</td><td>{when(reading.recordedAt)}</td></tr>)}</tbody></table>
      <h2>All records</h2>
      <table><thead><tr><th>When</th><th>Recorded by</th><th>Words as said</th><th>Status</th></tr></thead>
        <tbody>{view.records.map(record => <tr key={record.id}><td>{when(record.recordedAt)}</td><td>{record.recordedBy.name} ({record.recordedBy.role})</td>
          <td>“{record.exactText}”</td><td>{record.withdrawn ? `Withdrawn: ${record.withdrawn.reason}` : 'Saved'}</td></tr>)}</tbody></table>
    </>}
    <div className="print-sign"><div>Nurse’s signature</div><div>Checked by</div></div>
  </PrintDoc>;
}
