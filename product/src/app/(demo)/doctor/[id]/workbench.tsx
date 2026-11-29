'use client';

import { useCallback, useEffect, useState } from 'react';
import { currentFact } from '@/domain/commands';
import { extractImplantSize } from '@/domain/implant-extract';
import { formatInstruction, parseInstruction, readInstruction } from '@/domain/instructions';
import { compareTeachBack, readTeachBackAttempt } from '@/domain/teachback';
import { demoAngioplastyRule, evaluateClaim } from '@/domain/claims';
import type { VisitSnapshot } from '@/server/store';

export default function DoctorWorkbench({ encounterId }: { encounterId: string }) {
  const [snapshot, setSnapshot] = useState<VisitSnapshot | null>(null);
  const [words, setWords] = useState('');
  const [instructionWords, setInstructionWords] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [registration, setRegistration] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const proposal = extractImplantSize(words);
  const current = snapshot ? currentFact(snapshot.encounter, 'implant-size') : undefined;
  const instructionProposal = parseInstruction(instructionWords);
  const instructionFact = snapshot ? currentFact(snapshot.encounter, 'care-instruction') : undefined;
  const reviewedInstruction = instructionFact ? readInstruction(instructionFact.value) : null;
  const attemptFact = snapshot ? currentFact(snapshot.encounter, 'teachback-attempt') : undefined;
  const attempt = attemptFact && instructionFact ? readTeachBackAttempt(attemptFact.value, attemptFact.source.exactText, instructionFact.revision) : null;
  const comparison = attempt && reviewedInstruction ? compareTeachBack(reviewedInstruction, attempt.text) : null;
  const claimReady = snapshot ? evaluateClaim(snapshot.encounter, snapshot.attachments, demoAngioplastyRule).ready : false;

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

  function saveInstruction() {
    if (!instructionProposal) return;
    void send({
      type: instructionFact ? 'correct' : 'propose',
      factId: 'care-instruction',
      ...(instructionFact ? {} : { kind: 'clinical_instruction' }),
      value: JSON.stringify(instructionProposal),
      source: { kind: 'staff_turn', id: crypto.randomUUID(), exactText: instructionWords }
    });
  }

  async function publishInstruction() {
    if (!snapshot) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(`/api/visits/${encodeURIComponent(encounterId)}/playback`, {
        method: 'POST', body: JSON.stringify({ expectedRevision: snapshot.encounter.revision, actionId: crypto.randomUUID(), actorRole: 'doctor' })
      });
      if (!response.ok) {
        const detail = await response.json() as { error?: string };
        if (response.status === 409) await refresh();
        throw new Error(detail.error || 'Could not publish');
      }
      await refresh();
      setMessage('Reviewed instruction is ready for patient playback.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not publish.');
    } finally { setBusy(false); }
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

  return (
    <section className="panel" aria-label="Doctor workbench">
      <label htmlFor="doctorWords"><strong>Doctor&apos;s exact words</strong></label>
      <p className="hint">Dictate with Wispr Flow or type. For this synthetic parser, say “We placed a 3 by 18 mm stent.” It does not infer missing details.</p>
      <textarea id="doctorWords" value={words} onChange={event => setWords(event.target.value)} rows={4} placeholder="Dictate the implant detail" />
      {proposal ? <p>Proposed size from these words: <strong>{proposal.value}</strong></p> : <p className="hint">No explicit, certain stent size found. Nothing will be added.</p>}
      <button type="button" disabled={!proposal || !snapshot || busy} onClick={saveProposal}>Save proposed fact</button>
      <div className="fact-box" aria-live="polite">
        <h2>Current implant detail</h2>
        {current ? <>
          <p><strong>{current.value}</strong> · <span className={`status ${current.status}`}>{current.status === 'confirmed' ? 'Confirmed' : 'Proposed'}</span></p>
          <p className="hint">Source: “{current.source.exactText || current.source.id}” · revision {current.revision}</p>
          {current.status === 'proposed' && <button type="button" disabled={busy} onClick={() => void send({ type: 'confirm', factId: current.id })}>Confirm implant detail</button>}
        </> : <p>No implant detail is on record yet.</p>}
      </div>
      <div className="fact-box" aria-live="polite">
        <h2>Care instruction for patient playback</h2>
        <label htmlFor="careWords"><strong>Doctor&apos;s exact instruction</strong></label>
        <p className="hint">Synthetic English demo grammar: “Take DemoMed 10 mg, one tablet three times a day for two days.” You may add “after food” or “before food” only when actually stated. The medicine name is fictional. Dictate with Wispr Flow or type, then check every number and meal instruction.</p>
        <textarea id="careWords" value={instructionWords} onChange={event => setInstructionWords(event.target.value)} rows={3} placeholder="Dictate a complete synthetic instruction" />
        {instructionProposal ? <p>Proposed playback: <strong>{formatInstruction(instructionProposal)}</strong></p> : <p className="hint">No complete, certain instruction found. Patient playback stays blocked.</p>}
        <button type="button" disabled={!instructionProposal || !snapshot || busy} onClick={saveInstruction}>Save instruction proposal</button>
        {instructionFact && <div>
          <p>Current status: <strong>{instructionFact.status}</strong> · revision {instructionFact.revision}</p>
          <p className="hint">Source: “{instructionFact.source.exactText}”</p>
          {reviewedInstruction && <p><strong>{formatInstruction(reviewedInstruction)}</strong></p>}
          {instructionFact.status === 'proposed' && <button type="button" disabled={busy || !reviewedInstruction} onClick={() => void send({ type: 'confirm', factId: instructionFact.id })}>Confirm all instruction details</button>}
          {instructionFact.status === 'confirmed' && <button type="button" disabled={busy || !reviewedInstruction || snapshot?.outputs.patient_playback.status === 'current'} onClick={() => void publishInstruction()}>Publish for patient playback</button>}
          <p className="hint">Patient playback: {snapshot?.outputs.patient_playback.status ?? 'not created'}. A correction makes the old playback stale.</p>
        </div>}
      </div>
      <div className="fact-box" aria-live="polite">
        <h2>Patient repeat-back</h2>
        {comparison ? <>
          <p>Patient said: “{attempt?.text}”</p>
          <p><strong>{comparison.status === 'discrepancy' ? 'Difference needs clinician review' : comparison.status === 'review_required' ? 'Missing details need clinician review' : 'Key details repeated; check understanding with the patient'}</strong></p>
          {comparison.mismatches.length > 0 && <p>Different: {comparison.mismatches.join(', ')}</p>}
          {comparison.missing.length > 0 && <p>Missing: {comparison.missing.join(', ')}</p>}
        </> : <p>{attemptFact ? 'Earlier repeat-back is stale after an instruction change.' : 'No patient repeat-back has been saved.'}</p>}
      </div>
      <div className="fact-box" aria-live="polite">
        <h2>Claim record sign-off</h2>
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
