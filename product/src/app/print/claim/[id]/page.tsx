import Forbidden from '@/components/Forbidden';
import PrintDoc from '@/components/print/PrintDoc';
import { evaluateClaim } from '@/domain/claims';
import { isVisitId } from '@/lib/visit-id';
import { careTeamStore } from '@/server/care-team-store';
import { demoService } from '@/server/demo';
import { caseLine, printAccess } from '@/server/print';
import { ruleForCase } from '@/server/visit-service';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Claim checklist printout | Pakka' };

const STATUS: Record<string, string> = { missing: 'Missing', proposed: 'Waiting for the doctor', conflict: 'Conflicting', present_unreviewed: 'Uploaded, needs review', ready: 'Done' };

/** The package checklist as it stands: what is done and what is missing. Prepared, never "approved". */
export default async function ClaimPrint({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVisitId(id)) return <Forbidden />;
  const context = await printAccess('claim', `/print/claim/${id}`, id);
  if (!context) return <Forbidden />;
  const snapshot = demoService().get(id);
  const rule = snapshot ? ruleForCase(snapshot) : null;
  const items = snapshot && rule ? evaluateClaim(snapshot.encounter, snapshot.attachments, rule).items : [];
  const team = careTeamStore().current(id);
  const open = items.filter(item => item.status !== 'ready').length;
  return <PrintDoc context={context} title="Claim checklist" subtitle={rule ? `${rule.label}: ${open ? `${open} of ${items.length} items open` : 'every item done'}` : undefined} caseLine={caseLine(id)}>
    {!snapshot ? <p className="print-empty">Case not found.</p> : !rule ? <p className="print-empty">No claim package is chosen for this case yet.</p> : <>
      <table><thead><tr><th>Item</th><th>Status</th><th>Detail</th></tr></thead>
        <tbody>{items.map(item => <tr key={item.id ?? item.label}><td>{item.label}</td><td className={item.status !== 'ready' ? 'print-flag' : undefined}>{STATUS[item.status] ?? item.status}</td><td>{item.detail}</td></tr>)}</tbody></table>
      <p>Treating doctor: {team.doctor?.name ?? 'not assigned'} · Ayushman Mitra: {team.desk?.name ?? 'not assigned'}</p>
      <p className="print-note">“Done” means prepared from the confirmed record. Pakka never predicts approval, and a spoken mention never counts as a document.</p>
    </>}
    <div className="print-sign"><div>Ayushman Mitra</div><div>Treating doctor</div></div>
  </PrintDoc>;
}
