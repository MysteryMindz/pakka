'use client';

// Registration desk: patients who asked for help with costs (scheme contract S5–S6). The desk checks each one on the
// official portal and records what it found. Pakka shows "might apply"; only this check reflects the official answer.
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useStaffUser } from '@/components/StaffGate';
import { deskCheck, deskOutcomeText, deskSchemeList, type DeskItem, type DeskOutcome } from '@/lib/client/scheme-api';
import { useLive } from '@/lib/client/use-live';

const outcomes: DeskOutcome[] = ['found_on_portal', 'not_found_on_portal', 'documents_needed', 'not_checked'];

export default function DeskSchemeChecks() {
  const user = useStaffUser();
  const [status, setStatus] = useState<'pending' | 'checked'>('pending');
  const [items, setItems] = useState<DeskItem[] | null>(null);
  const [form, setForm] = useState<{ id: string; outcome: DeskOutcome; note: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const allowed = !user || user.role === 'desk' || user.role === 'admin';

  const refresh = useCallback(async () => {
    if (!allowed) return;
    try { setItems((await deskSchemeList(status)).items); } catch { setItems([]); }
  }, [allowed, status]);
  useEffect(() => { void refresh(); }, [refresh]);
  useLive(['schemes'], () => void refresh(), { enabled: allowed });

  if (!allowed) return null;

  async function save() {
    if (!form || busy) return;
    setBusy(true); setMessage(null);
    try { await deskCheck(form.id, form.outcome, form.note.trim()); setForm(null); setMessage('Recorded. The patient sees it as the desk’s check.'); await refresh(); }
    catch (error) { setMessage(error instanceof Error && 'status' in error && (error as { status: number }).status === 409 ? 'The patient has not answered the questions yet.' : error instanceof Error ? error.message : 'Could not record the check.'); }
    finally { setBusy(false); }
  }

  return <section className="panel" aria-label="Scheme checks">
    <h2>Help with treatment costs</h2>
    <p className="hint">Patients who answered the scheme questions. Check each on the official portal and record what you found. Pakka only lists schemes that might apply; it never decides.</p>
    <div className="tabs" role="tablist" aria-label="Scheme checks">
      {(['pending', 'checked'] as const).map(value => <button key={value} type="button" role="tab" aria-selected={status === value}
        className={status === value ? 'tab on' : 'tab'} onClick={() => setStatus(value)}>{value === 'pending' ? 'To check' : 'Checked today'}</button>)}
    </div>
    {!items ? <p aria-busy="true">Loading…</p> : !items.length ? <p className="hint">{status === 'pending' ? 'Nobody is waiting for a scheme check.' : 'No checks recorded today.'}</p>
      : <ul className="care-items">{items.map(item => <li key={item.encounterId} className="care-item">
        <div className="care-item-head"><strong>{item.token}</strong> {item.name}
          <Link href={`/patient/${encodeURIComponent(item.encounterId)}`}>Open the visit</Link></div>
        <p className="hint">Might apply: {item.mightApply.length ? item.mightApply.join(', ') : 'none'}{item.askDesk.length ? ` · Ask: ${item.askDesk.join(', ')}` : ''}</p>
        {item.desk.status === 'checked' && item.desk.outcome && <p>{deskOutcomeText[item.desk.outcome]}{item.desk.note ? ` · “${item.desk.note}”` : ''} <span className="hint">({item.desk.checkedBy})</span></p>}
        {form?.id === item.encounterId ? <div className="number-row">
          <label className="number-field">What the portal said
            <select value={form.outcome} onChange={event => setForm({ ...form, outcome: event.target.value as DeskOutcome })}>
              {outcomes.map(outcome => <option key={outcome} value={outcome}>{deskOutcomeText[outcome]}</option>)}
            </select>
          </label>
          <label className="number-field">Note (optional)<input type="text" maxLength={300} value={form.note} onChange={event => setForm({ ...form, note: event.target.value })} placeholder="For example: bring the ration card" /></label>
          <div className="button-row"><button type="button" disabled={busy} onClick={() => void save()}>Record check</button>
            <button type="button" className="ghost-button" onClick={() => setForm(null)}>Cancel</button></div>
        </div> : <button type="button" className="secondary-button" onClick={() => setForm({ id: item.encounterId, outcome: 'found_on_portal', note: '' })}>
          {item.desk.status === 'checked' ? 'Update the check' : 'Record what the portal says'}</button>}
      </li>)}</ul>}
    {message && <p role="status" className="notice">{message}</p>}
  </section>;
}
