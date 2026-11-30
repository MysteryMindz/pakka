'use client';

import { useCallback, useEffect, useState } from 'react';
import { currentFact } from '@/domain/commands';
import { extractImplantSize } from '@/domain/implant-extract';
import { demoAngioplastyRule, evaluateClaim } from '@/domain/claims';
import type { VisitSnapshot } from '@/server/store';
import { claimProgress } from '@/domain/claim-progress';
import ClaimProgressStrip from '@/components/claim/ClaimProgressStrip';
import ClaimChecklist from '@/components/claim/ClaimChecklist';

export default function DoctorWorkbench({ encounterId }: { encounterId: string }) {
  const [snapshot, setSnapshot] = useState<VisitSnapshot | null>(null);
  const [words, setWords] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [registration, setRegistration] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const proposal = extractImplantSize(words);
  const current = snapshot ? currentFact(snapshot.encounter, 'implant-size') : undefined;
  const checklist = snapshot ? evaluateClaim(snapshot.encounter, snapshot.attachments, demoAngioplastyRule) : null;
  const claimReady = checklist?.ready ?? false;
  const progress = checklist && snapshot ? claimProgress(checklist.items, demoAngioplastyRule.implantFactId, demoAngioplastyRule.documentId, snapshot.outputs.claim_pack.status) : null;

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/visits/${encodeURIComponent(encounterId)}`, { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load the shared record');
    setSnapshot(await response.json() as VisitSnapshot);
  }, [encounterId]);

  useEffect(() => {
    refresh().catch(() => setMessage('Could not load the shared record. Refresh the page.'));
    const timer = window.setInterval(() => refresh().catch(() => {}), 4000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function send(command: Record<string, unknown>) {
    if (!snapshot) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(`/api/visits/${encodeURIComponent(encounterId)}/commands`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          encounterId, expectedRevision: snapshot.encounter.revision, actionId: crypto.randomUUID(),
          actorRole: 'doctor', command: { ...command, actorRole: 'doctor' }
        })
      });
      if (!response.ok) {
        const detail = await response.json() as { error?: string };
        if (response.status === 409) await refresh();
        throw new Error(detail.error || 'Could not save');
      }
      await refresh();
      setMessage('Saved to the shared synthetic record.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  function saveProposal() {
    if (!proposal) return;
    void send({
      type: current ? 'correct' : 'propose',
      factId: 'implant-size',
      ...(current ? {} : { kind: 'implant_detail' }),
      value: proposal.value,
      source: { kind: 'staff_turn', id: crypto.randomUUID(), exactText: proposal.source }
    });
  }

  async function acknowledgeClaim() {
    if (!snapshot || !claimReady) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`/api/visits/${encodeURIComponent(encounterId)}/acknowledge`, {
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

  function hearQuestion() {
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) { setMessage('Speech output is unavailable; read the question above.'); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(demoAngioplastyRule.question);
    utterance.lang = 'en-IN';
    window.speechSynthesis.speak(utterance);
  }

  return (
    <section className="panel" id="claim-record" aria-label="Inpatient implant and claim record">
      <h2>Implant detail and claim sign-off</h2>
      {progress && <ClaimProgressStrip progress={progress} viewer="doctor" />}
      {checklist && <ClaimChecklist items={checklist.items} testIdPrefix="doctor-claim" />}
      {checklist?.items.find(item => item.id === demoAngioplastyRule.implantFactId)?.status === 'ready'
        ? <p className="desk-check">You answered the Ayushman desk&apos;s question. To change the detail, dictate a correction below; the claim pack goes back to unprepared until you confirm again.</p>
        : <div className="desk-question">
          <p className="eyebrow">Question from the Ayushman desk</p>
          <p className="desk-question-text">“{demoAngioplastyRule.question}”</p>
          <button type="button" onClick={hearQuestion}>Hear the question</button>
        </div>}
      <h3 className="doctor-step">1 · Dictate the answer</h3>
      <label htmlFor="doctorWords"><strong>Doctor&apos;s exact words</strong></label>
      <p className="hint">Dictate with Wispr Flow or type. For this synthetic parser, say “We placed a 3 by 18 mm stent.” It does not infer missing details.</p>
      <textarea id="doctorWords" value={words} onChange={event => setWords(event.target.value)} rows={4} placeholder="Dictate the implant detail" />
      <h3 className="doctor-step">2 · Review the transcript</h3>
      {proposal ? <p>Proposed size from these words: <strong>{proposal.value}</strong></p> : <p className="hint">No explicit, certain stent size found. Nothing will be added.</p>}
      <button type="button" disabled={!proposal || !snapshot || busy} onClick={saveProposal}>Save proposed fact</button>
      <div className="fact-box" aria-live="polite">
        <h3 className="doctor-step">3 · Confirm: current implant detail</h3>
        {current ? <>
          <p><strong>{current.value}</strong> · <span className={`status ${current.status}`}>{current.status === 'confirmed' ? 'Confirmed' : 'Proposed'}</span></p>
          <p className="hint">Source: “{current.source.exactText || current.source.id}” · revision {current.revision}</p>
          {current.status === 'proposed' && <button type="button" disabled={busy} onClick={() => void send({ type: 'confirm', factId: current.id })}>Confirm implant detail</button>}
        </> : <p>No implant detail is on record yet.</p>}
      </div>
      <div className="fact-box" aria-live="polite">
        <h3 className="doctor-step">4 · Claim record sign-off</h3>
        <p className="hint">Review the doctor&apos;s stent detail and the Mitra-reviewed label before acknowledging. This is a synthetic demo acknowledgment; the typed identity is not authenticated.</p>
        <p>Claim acknowledgment: {snapshot?.outputs.claim_pack.status ?? 'not_created'}</p>
        {claimReady ? <>
          <label htmlFor="doctorName"><strong>Demo doctor name</strong></label>
          <input id="doctorName" type="text" value={doctorName} onChange={event => setDoctorName(event.target.value)} />
          <label htmlFor="registration"><strong>Demo registration number</strong></label>
          <input id="registration" type="text" value={registration} onChange={event => setRegistration(event.target.value)} />
          <button type="button" disabled={busy || !doctorName.trim() || !registration.trim() || snapshot?.outputs.claim_pack.status === 'current'} onClick={() => void acknowledgeClaim()}>Acknowledge prepared claim</button>
        </> : <p>Checklist is incomplete or conflicted. Return to the Ayushman desk for the missing evidence.</p>}
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
