'use client';

import { useCallback, useEffect, useState } from 'react';
import { currentFact } from '@/domain/commands';
import { extractClaimValue } from '@/domain/claim-extractors';
import { evaluateClaim } from '@/domain/claims';
import { claimPackage, ILLUSTRATIVE_NOTE } from '@/domain/claim-packages';
import type { VisitSnapshot } from '@/server/store';
import { claimProgress } from '@/domain/claim-progress';
import ClaimProgressStrip from '@/components/claim/ClaimProgressStrip';
import ClaimChecklist from '@/components/claim/ClaimChecklist';
import { useStaffUser } from '@/components/StaffGate';

/** The doctor's side of the claim loop for any illustrative package: answer, review, confirm, sign off. */
export default function DoctorWorkbench({ encounterId }: { encounterId: string }) {
  const canEdit = useStaffUser()?.role === 'doctor';
  const [snapshot, setSnapshot] = useState<VisitSnapshot | null>(null);
  const [words, setWords] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [registration, setRegistration] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const base = `/api/visits/${encodeURIComponent(encounterId)}`;
  const rule = claimPackage(snapshot?.claimPackage?.ruleId);
  const checklist = snapshot && rule ? evaluateClaim(snapshot.encounter, snapshot.attachments, rule) : null;
  const claimReady = checklist?.ready ?? false;
  const progress = checklist && snapshot && rule ? claimProgress(checklist.items, rule, snapshot.outputs.claim_pack.status) : null;
  const openFacts = rule && checklist ? rule.clinicalFacts.filter(fact => checklist.items.find(item => item.id === fact.id)?.status !== 'ready') : [];
  // Every fact the words state explicitly; each extractor returns nothing unless its value is said outright.
  const proposals = rule ? rule.clinicalFacts.flatMap(fact => {
    const proposal = words.trim() ? extractClaimValue(fact.extractor, words) : null;
    return proposal ? [{ fact, proposal }] : [];
  }) : [];

  const refresh = useCallback(async () => {
    const response = await fetch(base, { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load the shared record');
    setSnapshot(await response.json() as VisitSnapshot);
  }, [base]);

  useEffect(() => {
    refresh().catch(() => setMessage('Could not load the shared record. Refresh the page.'));
    const timer = window.setInterval(() => refresh().catch(() => {}), 4000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  /** Sends commands one after another, each against the revision the previous one produced. */
  async function sendAll(commands: Record<string, unknown>[], success: string) {
    if (!snapshot || !commands.length) return;
    setBusy(true); setMessage('');
    let revision = snapshot.encounter.revision;
    try {
      for (const command of commands) {
        const response = await fetch(`${base}/commands`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ encounterId, expectedRevision: revision, actionId: crypto.randomUUID(), actorRole: 'doctor', command: { ...command, actorRole: 'doctor' } })
        });
        const body = await response.json() as { error?: string; encounter?: { revision: number } };
        if (!response.ok) {
          if (response.status === 409) await refresh();
          throw new Error(body.error || 'Could not save');
        }
        revision = body.encounter!.revision;
      }
      await refresh();
      setMessage(success);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  function saveProposals() {
    if (!snapshot || !proposals.length) return;
    void sendAll(proposals.map(({ fact, proposal }) => {
      const existing = currentFact(snapshot.encounter, fact.id);
      return {
        type: existing ? 'correct' : 'propose', factId: fact.id, ...(existing ? {} : { kind: fact.kind }), value: proposal.value,
        source: { kind: 'staff_turn', id: crypto.randomUUID(), exactText: proposal.source }
      };
    }), 'Saved to the shared synthetic record.');
  }

  async function acknowledgeClaim() {
    if (!snapshot || !claimReady) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`${base}/acknowledge`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expectedRevision: snapshot.encounter.revision, actionId: crypto.randomUUID(), actorRole: 'doctor', typedName: doctorName, registration })
      });
      if (!response.ok) {
        const detail = await response.json() as { error?: string };
        if (response.status === 409) await refresh();
        throw new Error(detail.error || 'Acknowledgment failed');
      }
      await refresh();
      setMessage('Synthetic doctor acknowledgment saved for this record version.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Acknowledgment failed.'); }
    finally { setBusy(false); }
  }

  function hearQuestions() {
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) { setMessage('Speech output is unavailable; read the question above.'); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(openFacts.map(fact => fact.question).join(' '));
    utterance.lang = 'en-IN';
    window.speechSynthesis.speak(utterance);
  }

  if (snapshot && !rule) return <section className="panel" id="claim-record" aria-label="Inpatient claim record">
    <h2>Claim details and sign-off</h2>
    <p>The Ayushman desk has not chosen the claim package for this case yet, so there are no claim questions. Pakka does not guess the package.</p>
  </section>;

  const examples = rule ? rule.clinicalFacts.map(fact => fact.example).filter(Boolean) : [];
  return (
    <section className="panel" id="claim-record" aria-label="Inpatient claim record">
      <h2>Claim details and sign-off</h2>
      {!canEdit && <p role="note" className="hint">Read-only: a doctor must confirm clinical details and acknowledge the claim record.</p>}
      {rule && <p className="hint"><strong>{rule.label}</strong> · {ILLUSTRATIVE_NOTE}</p>}
      {progress && <ClaimProgressStrip progress={progress} viewer="doctor" />}
      {checklist && <ClaimChecklist items={checklist.items} testIdPrefix="doctor-claim" />}
      {rule && checklist && (openFacts.length === 0
        ? <p className="desk-check">You answered the Ayushman desk&apos;s {rule.clinicalFacts.length === 1 ? 'question' : 'questions'}. To change a detail, dictate a correction below; the claim pack goes back to unprepared until you confirm again.</p>
        : <div className="desk-question">
          <p className="eyebrow">{openFacts.length === 1 ? 'Question from the Ayushman desk' : 'Questions from the Ayushman desk'}</p>
          {openFacts.map(fact => <p key={fact.id} className="desk-question-text">“{fact.question}”</p>)}
          <button type="button" onClick={hearQuestions}>{openFacts.length === 1 ? 'Hear the question' : 'Hear the questions'}</button>
        </div>)}
      <h3 className="doctor-step">1 · Dictate the answer</h3>
      <label htmlFor="doctorWords"><strong>Doctor&apos;s exact words</strong></label>
      <p className="hint">Dictate with Wispr Flow or type. Say each detail explicitly{examples.length ? `, for example “${examples.join(' ')}”` : ''}. Nothing is inferred: a detail that is not said clearly is not added.</p>
      <textarea id="doctorWords" disabled={!canEdit || busy} value={words} onChange={event => setWords(event.target.value)} rows={4} placeholder="Dictate the missing details" />
      <h3 className="doctor-step">2 · Review the transcript</h3>
      {proposals.length
        ? <ul className="proposal-list">{proposals.map(({ fact, proposal }) => <li key={fact.id}>Proposed {fact.label.charAt(0).toLowerCase() + fact.label.slice(1)} from these words: <strong>{proposal.value}</strong></li>)}</ul>
        : <p className="hint">No explicit, certain detail found. Nothing will be added.</p>}
      <button type="button" disabled={!canEdit || !proposals.length || !snapshot || busy} onClick={saveProposals}>{proposals.length > 1 ? `Save ${proposals.length} proposed facts` : 'Save proposed fact'}</button>
      <div className="fact-box" aria-live="polite">
        <h3 className="doctor-step">3 · Confirm: current details</h3>
        {rule && snapshot && rule.clinicalFacts.map(definition => {
          const current = currentFact(snapshot.encounter, definition.id);
          return <div key={definition.id} className="confirm-fact">
            <p className="care-team-role">{definition.label}</p>
            {current && current.status !== 'withdrawn' ? <>
              <p><strong>{current.value}</strong> · <span className={`status ${current.status}`}>{current.status === 'confirmed' ? 'Confirmed' : 'Proposed'}</span></p>
              <p className="hint">Source: “{current.source.exactText || current.source.id}” · revision {current.revision}</p>
              {current.status === 'proposed' && <button type="button" disabled={!canEdit || busy} onClick={() => void sendAll([{ type: 'confirm', factId: current.id }], 'Saved to the shared synthetic record.')}>Confirm {definition.name}</button>}
            </> : <p>Not on record yet.</p>}
          </div>;
        })}
      </div>
      <div className="fact-box" aria-live="polite">
        <h3 className="doctor-step">4 · Claim record sign-off</h3>
        <p className="hint">Review every confirmed detail and the Mitra-reviewed documents before acknowledging. This is a synthetic demo acknowledgment; the typed identity is not authenticated.</p>
        <p>Claim acknowledgment: {snapshot?.outputs.claim_pack.status ?? 'not_created'}</p>
        {claimReady && canEdit ? <>
          <label htmlFor="doctorName"><strong>Demo doctor name</strong></label>
          <input id="doctorName" type="text" value={doctorName} onChange={event => setDoctorName(event.target.value)} />
          <label htmlFor="registration"><strong>Demo registration number</strong></label>
          <input id="registration" type="text" value={registration} onChange={event => setRegistration(event.target.value)} />
          <button type="button" disabled={busy || !doctorName.trim() || !registration.trim() || snapshot?.outputs.claim_pack.status === 'current'} className="accent-button" onClick={() => void acknowledgeClaim()}>Acknowledge prepared claim</button>
        </> : <p>{claimReady ? 'The checklist is ready. Sign in as a doctor to acknowledge this record.' : 'Checklist is incomplete or conflicted. Return to the Ayushman desk for the missing evidence.'}</p>}
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
