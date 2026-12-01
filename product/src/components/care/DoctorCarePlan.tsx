'use client';

// Doctor: dictate notes (Wispr Flow or typing) → Structure → review items → tick every dose-guard entry → Confirm
// → Publish. Writes go through the existing commands endpoint (contract P1); nothing reaches the patient before
// every item is confirmed and published.
import { useLive } from '@/lib/client/use-live';
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/client/api';
import { getCarePlan, publishPlayback, sendCommand, structureNotes, type CarePlanView, type DoseGuardEntry, type PlanItem, type ProposedItem } from '@/lib/client/care-api';
import { kindLabels, statusText, teachResultClass } from './labels';
import { useStaffUser } from '@/components/StaffGate';

/** The doctor's sentence with every dose-guard detail marked, using the server's offsets. */
function MarkedWords({ text, entries }: { text: string; entries: DoseGuardEntry[] }) {
  const sorted = entries.filter(entry => entry.start >= 0 && entry.end <= text.length && entry.start < entry.end)
    .sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const entry of sorted) {
    if (entry.start < at) continue; // overlapping offsets: keep the first
    if (entry.start > at) parts.push(text.slice(at, entry.start));
    parts.push(<mark key={entry.id} className={`guard-mark ${entry.type}`} title={entry.type}>{text.slice(entry.start, entry.end)}</mark>);
    at = entry.end;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}

function Missing({ missing }: { missing: string[] }) {
  if (!missing.length) return null;
  return <p className="missing-line" role="note">Cannot be published yet. Missing or unclear: {missing.join('; ')}. Reword this item.</p>;
}

interface Draft extends ProposedItem { mode: 'propose' | 'correct'; }
interface Unparsed { exactText: string; reason: string; }

const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.';

function renumber(item: ProposedItem, taken: Set<string>): ProposedItem {
  if (!taken.has(item.factId) || item.kind === 'care_followup') return item;
  const base = item.factId.replace(/-\d+$/, '');
  let n = 1;
  while (taken.has(`${base}-${n}`)) n += 1;
  return { ...item, factId: `${base}-${n}` };
}

export default function DoctorCarePlan({ visitId }: { visitId: string }) {
  const canEdit = useStaffUser()?.role === 'doctor';
  const [view, setView] = useState<CarePlanView | null>(null);
  const [notes, setNotes] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [unparsed, setUnparsed] = useState<Unparsed[]>([]);
  const [guard, setGuard] = useState<DoseGuardEntry[]>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  // Dictation language (P2): English, or Hindi/Tamil notes, structured from whole phrases with the doctor's words kept.
  const [notesLanguage, setNotesLanguage] = useState<'en' | 'hi' | 'ta'>('en');

  const refresh = useCallback(async () => { setView(await getCarePlan(visitId, 'en', 'doctor')); }, [visitId]);
  useEffect(() => {
    refresh().catch(() => setMessage('Could not load the care plan. Refresh the page.'));
    const timer = window.setInterval(() => { refresh().catch(() => undefined); }, 30_000); // safety net
    return () => window.clearInterval(timer);
  }, [refresh]);
  useLive([`visit:${visitId}`], () => { void refresh(); });

  function takenIds(except?: string): Set<string> {
    return new Set([...(view?.items ?? []).map(item => item.factId), ...drafts.map(draft => draft.factId)].filter(id => id !== except));
  }

  function addGuard(entries: DoseGuardEntry[], from: string, to: string) {
    setGuard(current => [...current.filter(entry => entry.factId !== to),
      ...entries.filter(entry => entry.factId === from).map((entry, index) => ({ ...entry, factId: to, id: `${to}:${index}:${entry.text}` }))]);
    setChecked(current => new Set([...current].filter(id => !id.startsWith(`${to}:`))));
  }

  async function structure() {
    if (!notes.trim()) return;
    setBusy(true); setMessage('');
    try {
      const result = await structureNotes(visitId, notes, notesLanguage);
      const taken = takenIds();
      const next: Draft[] = [];
      setGuard([]); setChecked(new Set());
      for (const item of result.items) {
        const numbered = renumber(item, taken);
        taken.add(numbered.factId);
        next.push({ ...numbered, mode: view?.items.some(saved => saved.factId === numbered.factId) ? 'correct' : 'propose' });
        addGuard(result.doseGuard, item.factId, numbered.factId);
      }
      setDrafts(next);
      setUnparsed(result.unparsed);
      setMessage(`${next.length} proposed item${next.length === 1 ? '' : 's'}${result.unparsed.length ? `, ${result.unparsed.length} sentence${result.unparsed.length === 1 ? '' : 's'} not understood` : ''}. Nothing is saved yet.`);
    } catch (error) { setMessage(errorText(error)); } finally { setBusy(false); }
  }

  /** Re-structures the doctor's edited words for one item; the value always comes from words. */
  async function restructure(words: string, target: { draft?: Draft; saved?: PlanItem; unparsedIndex?: number }) {
    setBusy(true); setMessage('');
    try {
      const result = await structureNotes(visitId, words, notesLanguage);
      const existing = target.draft ?? target.saved;
      // One sentence can hold several tests ("CBC and urine routine"); keep the one being edited.
      const sameTest = existing?.kind === 'care_test' && result.items.length > 1 && result.items.every(item => item.kind === 'care_test')
        ? result.items.find(item => item.test?.name.toLowerCase() === existing.test?.name.toLowerCase()) : undefined;
      if (result.items.length !== 1 && !sameTest) {
        setMessage(result.items.length ? 'Those words describe more than one item. Edit one item at a time.' : result.unparsed[0]?.reason ?? 'Not understood. Rewrite it in full.');
        return;
      }
      const item = sameTest ?? result.items[0];
      if (existing && existing.kind !== item.kind) { setMessage(`Those words now read as ${kindLabels[item.kind].toLowerCase()}, not ${kindLabels[existing.kind].toLowerCase()}. Remove it and add a new item instead.`); return; }
      const factId = existing?.factId ?? renumber(item, takenIds()).factId;
      const mode: Draft['mode'] = target.saved || target.draft?.mode === 'correct' ? 'correct' : 'propose';
      const draft: Draft = { ...item, factId, mode };
      setDrafts(current => [...current.filter(other => other.factId !== factId), draft]);
      addGuard(result.doseGuard, item.factId, factId);
      if (target.unparsedIndex !== undefined) setUnparsed(current => current.filter((_, index) => index !== target.unparsedIndex));
      setEditing(current => { const next = { ...current }; delete next[factId]; delete next[`unparsed-${target.unparsedIndex}`]; return next; });
    } catch (error) { setMessage(errorText(error)); } finally { setBusy(false); }
  }

  function removeDraft(factId: string) {
    setDrafts(current => current.filter(draft => draft.factId !== factId));
    setGuard(current => current.filter(entry => entry.factId !== factId));
  }

  const allChecked = guard.every(entry => checked.has(entry.id));
  const canConfirm = drafts.length > 0 && unparsed.length === 0 && allChecked && !busy && view !== null;

  async function confirmAll() {
    if (!canConfirm || !view) return;
    setBusy(true); setMessage('');
    let revision = view.revision;
    try {
      for (const draft of drafts) {
        const saved = view.items.find(item => item.factId === draft.factId);
        const sameWords = saved?.exactText === draft.exactText && saved.kind === draft.kind;
        // A response can fail after a proposal was stored. Retry that exact reviewed item, not a duplicate proposal.
        if (sameWords && saved.status === 'confirmed') continue;
        if (saved && !sameWords && draft.mode !== 'correct') throw new Error('This care item changed. Review the saved plan and re-structure these words before confirming.');
        const source = { kind: 'staff_turn' as const, id: crypto.randomUUID(), exactText: draft.exactText };
        if (!sameWords) revision = await sendCommand(visitId, revision, 'doctor', draft.mode === 'correct'
            ? { type: 'correct', factId: draft.factId, value: draft.value, source }
            : { type: 'propose', factId: draft.factId, kind: draft.kind, value: draft.value, source });
        revision = await sendCommand(visitId, revision, 'doctor', { type: 'confirm', factId: draft.factId });
      }
      setDrafts([]); setGuard([]); setChecked(new Set()); setNotes('');
      setMessage('Confirmed and saved to the shared synthetic record. Publish to share it with the patient.');
    } catch (error) {
      setMessage(error instanceof ApiError && error.status === 409 ? 'The visit changed while saving. Review the saved plan below, then confirm again.' : errorText(error));
    } finally {
      await refresh().catch(() => undefined);
      setBusy(false);
    }
  }

  async function confirmSaved(item: PlanItem) {
    if (!view) return;
    setBusy(true); setMessage('');
    try { await sendCommand(visitId, view.revision, 'doctor', { type: 'confirm', factId: item.factId }); }
    catch (error) { setMessage(errorText(error)); }
    finally { await refresh().catch(() => undefined); setBusy(false); }
  }

  async function withdraw(item: PlanItem) {
    if (!view) return;
    setBusy(true); setMessage(''); setWithdrawing(null);
    try { await sendCommand(visitId, view.revision, 'doctor', { type: 'withdraw', factId: item.factId }); setMessage(`Withdrew ${kindLabels[item.kind].toLowerCase()}: ${item.summary}.`); }
    catch (error) { setMessage(errorText(error)); }
    finally { await refresh().catch(() => undefined); setBusy(false); }
  }

  async function publish() {
    if (!view) return;
    setBusy(true); setMessage('');
    try { await publishPlayback(visitId, view.revision); setMessage('Published. The patient can now hear the confirmed plan.'); }
    catch (error) { setMessage(errorText(error)); }
    finally { await refresh().catch(() => undefined); setBusy(false); }
  }

  const playback = view?.playback.status ?? 'not_created';
  const teach = view?.teachback;

  return <section className="panel care-doctor" aria-label="Care plan dictation">
    <h2>Care plan</h2>
    {!canEdit && <p role="note" className="hint">Administrator view is read-only. Sign in as a doctor to dictate, confirm or publish clinical instructions.</p>}
    {canEdit && <>
    <label className="field-label inline-select">Language of the notes
      <select value={notesLanguage} onChange={event => setNotesLanguage(event.target.value as 'en' | 'hi' | 'ta')}>
        <option value="en">English</option><option value="hi">हिन्दी (Hindi)</option><option value="ta">தமிழ் (Tamil)</option>
      </select>
    </label>
    <label htmlFor="doctorNotes" className="field-label">Dictated notes</label>
    <p className="hint">Click in the box and dictate with Wispr Flow, or type. Say each medicine in full: name, strength, how many, how often, before or after food, and for how many days. Nothing is saved until you confirm.</p>
    <textarea id="doctorNotes" className="notes-box" value={notes} rows={6} onChange={event => setNotes(event.target.value)}
      placeholder="Tab DemoMed 500 mg one tablet three times a day after food for 5 days. CBC today. Come back if fever is above 102. Review after 5 days." />
    <div className="button-row">
      <button type="button" onClick={() => void structure()} disabled={!notes.trim() || busy}>Structure notes</button>
    </div>
    </>}

    {(drafts.length > 0 || unparsed.length > 0) && <section className="fact-box" aria-label="Proposed items">
      <h3>Proposed items <span className="status proposed">Not saved</span></h3>
      <ul className="care-items">{drafts.map(draft => <li key={draft.factId} className={`care-item ${draft.kind}`}>
        <div className="care-item-head"><span className="kind-tag">{kindLabels[draft.kind]}</span> <strong>{draft.summary}</strong>{draft.mode === 'correct' && <span className="status proposed">Correction</span>}</div>
        <p className="hint">From: “<MarkedWords text={draft.exactText} entries={guard.filter(entry => entry.factId === draft.factId)} />”</p>
        <Missing missing={draft.missing} />
        {editing[draft.factId] !== undefined ? <div>
          <label className="field-label" htmlFor={`edit-${draft.factId}`}>Edit the words for this item</label>
          <textarea id={`edit-${draft.factId}`} rows={2} value={editing[draft.factId]} onChange={event => setEditing({ ...editing, [draft.factId]: event.target.value })} />
          <div className="button-row"><button type="button" disabled={busy} onClick={() => void restructure(editing[draft.factId], { draft })}>Re-structure</button>
            <button type="button" className="ghost-button" onClick={() => { const next = { ...editing }; delete next[draft.factId]; setEditing(next); }}>Cancel</button></div>
        </div> : <div className="button-row">
          <button type="button" className="secondary-button" onClick={() => setEditing({ ...editing, [draft.factId]: draft.exactText })}>Edit words</button>
          <button type="button" className="secondary-button" onClick={() => removeDraft(draft.factId)}>Remove</button>
        </div>}
      </li>)}</ul>

      {unparsed.length > 0 && <ul className="care-items">{unparsed.map((item, index) => <li key={`${index}-${item.exactText}`} className="care-item unparsed" role="alert">
        <strong>Not understood:</strong> “{item.exactText}”
        <p className="hint">{item.reason}</p>
        {editing[`unparsed-${index}`] !== undefined ? <div>
          <textarea aria-label="Rewrite this sentence" rows={2} value={editing[`unparsed-${index}`]} onChange={event => setEditing({ ...editing, [`unparsed-${index}`]: event.target.value })} />
          <button type="button" disabled={busy} onClick={() => void restructure(editing[`unparsed-${index}`], { unparsedIndex: index })}>Re-structure</button>
        </div> : <div className="button-row">
          <button type="button" className="secondary-button" onClick={() => setEditing({ ...editing, [`unparsed-${index}`]: item.exactText })}>Rewrite</button>
          <button type="button" className="secondary-button" onClick={() => setUnparsed(current => current.filter((_, other) => other !== index))}>Drop sentence</button>
        </div>}
      </li>)}</ul>}

      {guard.length > 0 && <fieldset className="dose-guard">
        <legend>Dose guard: tick every detail after checking it against your words</legend>
        {drafts.map(draft => {
          const entries = guard.filter(entry => entry.factId === draft.factId);
          if (!entries.length) return null;
          return <div key={draft.factId} className="dose-guard-group">
            <div className="hint">{kindLabels[draft.kind]}: {draft.summary}</div>
            {entries.map(entry => <label key={entry.id} className={`guard-entry ${entry.type}`}>
              <input type="checkbox" checked={checked.has(entry.id)} onChange={event => {
                const next = new Set(checked); if (event.target.checked) next.add(entry.id); else next.delete(entry.id); setChecked(next);
              }} />
              <span className="guard-type">{entry.type}</span> <strong>{entry.text}</strong>
            </label>)}
          </div>;
        })}
        <button type="button" className="secondary-button" onClick={() => setChecked(new Set(guard.map(entry => entry.id)))}>Tick all after checking</button>
      </fieldset>}

      <button type="button" disabled={!canConfirm} onClick={() => void confirmAll()}>Confirm {drafts.length} item{drafts.length === 1 ? '' : 's'}</button>
      {!canConfirm && drafts.length > 0 && <p className="hint">{unparsed.length ? 'Rewrite or drop every sentence that was not understood.' : !allChecked ? `Tick ${guard.filter(entry => !checked.has(entry.id)).length} more dose-guard detail(s).` : ''}</p>}
    </section>}

    <section className="fact-box" aria-label="Saved care plan" aria-live="polite">
      <h3>Saved plan</h3>
      {!view?.items.length ? <p className="hint">No care items are saved yet.</p> : <ul className="care-items">{view.items.map(item => <li key={item.factId} className={`care-item ${item.kind}`}>
        <div className="care-item-head"><span className="kind-tag">{kindLabels[item.kind]}</span> <strong>{item.summary}</strong> <span className={`status ${item.status}`}>{statusText[item.status]}</span></div>
        <p className="hint">From: “{item.exactText}” · revision {item.revision}</p>
        <Missing missing={item.missing} />
        {canEdit && (editing[`saved-${item.factId}`] !== undefined ? <div>
          <label className="field-label" htmlFor={`saved-${item.factId}`}>Corrected words</label>
          <textarea id={`saved-${item.factId}`} rows={2} value={editing[`saved-${item.factId}`]} onChange={event => setEditing({ ...editing, [`saved-${item.factId}`]: event.target.value })} />
          <div className="button-row"><button type="button" disabled={busy} onClick={() => { const words = editing[`saved-${item.factId}`]; setEditing(current => { const next = { ...current }; delete next[`saved-${item.factId}`]; return next; }); void restructure(words, { saved: item }); }}>Re-structure correction</button>
            <button type="button" className="ghost-button" onClick={() => setEditing(current => { const next = { ...current }; delete next[`saved-${item.factId}`]; return next; })}>Cancel</button></div>
        </div> : <div className="button-row">
          <button type="button" className="secondary-button" disabled={busy} onClick={() => setEditing({ ...editing, [`saved-${item.factId}`]: item.exactText })}>Correct</button>
          {item.status === 'proposed' && <button type="button" className="secondary-button" disabled={busy} onClick={() => void confirmSaved(item)}>Confirm</button>}
          {withdrawing === item.factId
            ? <><button type="button" className="danger-button" disabled={busy} onClick={() => void withdraw(item)}>Yes, withdraw</button>
              <button type="button" className="ghost-button" onClick={() => setWithdrawing(null)}>Keep</button></>
            : <button type="button" className="secondary-button" disabled={busy} onClick={() => setWithdrawing(item.factId)}>Withdraw</button>}
        </div>)}
      </li>)}</ul>}
      <p className={`playback-state ${playback}`}>Patient playback: {playback === 'not_created' ? 'not created' : playback}{playback === 'stale' ? ' (the plan changed after publishing; the patient sees nothing until you publish again)' : ''}</p>
      {canEdit && <button type="button" disabled={busy || !view?.items.length || (view?.blockers.length ?? 1) > 0 || playback === 'current' || drafts.length > 0} onClick={() => void publish()}>Publish for patient playback</button>}
      {view && view.blockers.length > 0 && view.items.length > 0 && <div className="blockers" role="note">
        <strong>Before publishing:</strong>
        <ul>{view.blockers.map(blocker => <li key={blocker}>{blocker}</li>)}</ul>
      </div>}
      {drafts.length > 0 && <p className="hint">Confirm or remove the proposed items above before publishing.</p>}
    </section>

    <section className="fact-box" aria-label="Patient teach-back" aria-live="polite">
      <h3>Patient teach-back</h3>
      {!teach || teach.status === 'none' ? <p className="hint">No teach-back yet.</p>
        : teach.status === 'stale' ? <p className="hint">The earlier teach-back is out of date after a plan change.</p>
        : <>
          <p>Patient said ({teach.attempt?.language}): “{teach.attempt?.exactText}”</p>
          <p className={`teach-result ${teachResultClass(teach.result)}`}><strong>{teach.resultText}</strong></p>
          <ul>{teach.perMedicine.map(item => <li key={item.factId}><strong>{item.name}</strong>
            {item.different.length > 0 && <> · Different: {item.different.join(', ')}</>}
            {item.missing.length > 0 && <> · Missing: {item.missing.join(', ')}</>}
            {item.repeated.length > 0 && <> · Repeated: {item.repeated.join(', ')}</>}
          </li>)}</ul>
        </>}
    </section>
    {message && <p role="status" className="notice">{message}</p>}
  </section>;
}
