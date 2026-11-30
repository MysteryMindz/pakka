'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { demoAngioplastyRule, evaluateClaim } from '@/domain/claims';
import ClaimChecklist from '@/components/claim/ClaimChecklist';
import type { VisitSnapshot } from '@/server/store';
import { claimProgress } from '@/domain/claim-progress';
import ClaimProgressStrip from '@/components/claim/ClaimProgressStrip';

export default function MitraDesk({ encounterId }: { encounterId: string }) {
  const [snapshot, setSnapshot] = useState<VisitSnapshot | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [reviewedValue, setReviewedValue] = useState('');
  const [reviewer, setReviewer] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const checklist = snapshot ? evaluateClaim(snapshot.encounter, snapshot.attachments, demoAngioplastyRule) : null;
  const attachment = snapshot?.attachments.find(item => item.id === 'stent-label');
  const clinical = checklist?.items.find(item => item.id === demoAngioplastyRule.implantFactId);
  const progress = checklist && snapshot ? claimProgress(checklist.items, demoAngioplastyRule.implantFactId, demoAngioplastyRule.documentId, snapshot.outputs.claim_pack.status) : null;

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/visits/${encodeURIComponent(encounterId)}`, { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load the shared case');
    setSnapshot(await response.json() as VisitSnapshot);
  }, [encounterId]);

  useEffect(() => {
    refresh().catch(() => setMessage('Could not load the case. Refresh this page.'));
    const timer = window.setInterval(() => refresh().catch(() => {}), 4000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function finish(response: Response, success: string) {
    if (!response.ok) {
      const detail = await response.json() as { error?: string };
      if (response.status === 409) await refresh();
      throw new Error(detail.error || 'Action failed');
    }
    await refresh();
    setMessage(success);
  }

  async function upload() {
    if (!file || !snapshot) return;
    setBusy(true); setMessage('');
    try {
      const body = new FormData();
      body.set('expectedRevision', String(snapshot.encounter.revision));
      body.set('actionId', crypto.randomUUID());
      body.set('actorRole', 'mitra');
      body.set('file', file);
      await finish(await fetch(`/api/visits/${encodeURIComponent(encounterId)}/attachments`, { method: 'POST', body }), 'Document stored. Review the actual label before it can count.');
      setFile(null);
      setReviewedValue('');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Upload failed.'); }
    finally { setBusy(false); }
  }

  async function changeAttachment(action: 'review' | 'remove') {
    if (!snapshot) return;
    setBusy(true); setMessage('');
    const base = `/api/visits/${encodeURIComponent(encounterId)}/attachments/stent-label`;
    try {
      const body = { expectedRevision: snapshot.encounter.revision, actionId: crypto.randomUUID(), actorRole: 'mitra',
        ...(action === 'review' ? { reviewedValue, reviewer } : {}) };
      const response = await fetch(action === 'review' ? `${base}/review` : base, {
        method: action === 'review' ? 'POST' : 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
      });
      await finish(response, action === 'review' ? 'Label review saved. Check the resulting status.' : 'Document removed; this item is missing again.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Action failed.'); }
    finally { setBusy(false); }
  }

  /** Explicit handoff of the current step; the server decides the step from the checklist and never guesses a person. */
  async function sendToDoctorInbox() {
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`/api/visits/${encodeURIComponent(encounterId)}/claim-workflow`, { method: 'POST' });
      const result = await response.json() as { status?: string; recipientName?: string; error?: string };
      if (!response.ok) throw new Error(result.error || 'The handoff could not be sent.');
      setMessage(result.status === 'sent' ? `Sent to ${result.recipientName}'s task inbox.`
        : result.status === 'already_open' ? `Already open in ${result.recipientName}'s task inbox.`
        : result.status === 'choose_recipient' ? 'No treating doctor is assigned and Pakka will not pick between doctors. Assign the treating doctor in “Care team” above, or use “Send task to staff”.'
        : 'Nothing to hand off for this step right now.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'The handoff could not be sent.'); }
    finally { setBusy(false); }
  }

  function askDoctorAloud() {
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
      setMessage('Speech output is unavailable; use the question shown below.'); return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(demoAngioplastyRule.question);
    utterance.lang = 'en-IN';
    window.speechSynthesis.speak(utterance);
  }

  return <section className="panel" aria-label="Claim readiness checklist">
    <p className="hint">{demoAngioplastyRule.label} · rule version {demoAngioplastyRule.version} · {demoAngioplastyRule.source}</p>
    {progress && <ClaimProgressStrip progress={progress} viewer="mitra" />}
    {checklist ? <>
      <h2>Readiness</h2>
      <ClaimChecklist items={checklist.items} testIdPrefix="claim" />
      {checklist.ready ? <p className="ready-banner">Locally ready for clinician acknowledgment</p> : <p className="hint">The claim pack stays blocked until both items are ready.</p>}
      {checklist.ready && snapshot?.outputs.claim_pack.status === 'current' ? <div className="fact-box">
        <h2>Prepared record</h2>
        <p>Doctor&apos;s synthetic acknowledgment: {snapshot.acknowledgment?.typedName} · revision {snapshot.acknowledgment?.revision}</p>
        <a className="download-link" href={`/api/visits/${encodeURIComponent(encounterId)}/export`}>Download prepared PDF</a>
        <p className="hint">The PDF is a local preparation record. It is not a government claim submission or approval.</p>
        <p className="hint">This demo PDF uses an English/Roman-script font. Export stops if it cannot preserve the doctor&apos;s original script.</p>
      </div> : checklist.ready && <p className="hint">A doctor must acknowledge this exact version before PDF export. <Link href={`/doctor/${encounterId}`}>Go to doctor sign-off</Link>.</p>}
    </> : <p>Loading the shared case…</p>}

    <div className="fact-box">
      <h2>Ask the doctor</h2>
      {clinical?.status === 'ready' ? <>
        <p>The doctor answered and confirmed: <strong>{clinical.detail.replace(/^From doctor: /, '')}</strong></p>
        <p className="hint">This came from the doctor&apos;s own confirmed words. If the actual label disagrees, the checklist shows a conflict and the doctor reviews the source.</p>
      </> : <>
        <p className="desk-question-text">“{demoAngioplastyRule.question}”</p>
        {clinical?.status === 'proposed' && <p className="hint">The doctor&apos;s words are saved but not confirmed yet. This item stays amber until the doctor confirms them.</p>}
        <button type="button" onClick={askDoctorAloud}>Speak this question</button>{' '}
        <button type="button" disabled={busy} onClick={() => void sendToDoctorInbox()}>Send to the doctor&apos;s task inbox</button>
        <p className="hint">This question is open on the <Link href={`/doctor/${encounterId}`}>doctor view</Link> for as long as the detail is missing. The doctor dictates the answer (for example with Wispr Flow), reviews the words and confirms them. Speaking “sticker attached” cannot add a file.</p>
      </>}
    </div>

    <div className="fact-box">
      <h2>Actual stent label</h2>
      <label htmlFor="stentFile"><strong>Attach synthetic stent label</strong></label>
      <input id="stentFile" type="file" accept=".png,.jpg,.jpeg,.pdf" onChange={event => setFile(event.target.files?.[0] ?? null)} />
      <button type="button" disabled={!file || !snapshot || busy} onClick={() => void upload()}>Upload label</button>
      {attachment && <>
        <p>Stored file: <strong>{attachment.name}</strong> · {attachment.bytes} bytes · {attachment.reviewedValue ? `reviewed size ${attachment.reviewedValue}` : 'not reviewed'}</p>
        <p><a href={`/api/visits/${encodeURIComponent(encounterId)}/attachments/stent-label`} target="_blank" rel="noopener noreferrer">View attached file</a></p>
        <label htmlFor="labelSize"><strong>Size printed on label</strong></label>
        <input id="labelSize" type="text" value={reviewedValue} onChange={event => setReviewedValue(event.target.value)} placeholder="3 by 18 mm" />
        <label htmlFor="reviewerName"><strong>Demo reviewer name</strong></label>
        <input id="reviewerName" type="text" value={reviewer} onChange={event => setReviewer(event.target.value)} placeholder="Demo Mitra" />
        <button type="button" disabled={!reviewedValue.trim() || !reviewer.trim() || busy} onClick={() => void changeAttachment('review')}>Review label</button>
        <button type="button" disabled={busy} onClick={() => void changeAttachment('remove')}>Remove label</button>
      </>}
    </div>
    {message && <p role="status">{message}</p>}
  </section>;
}
