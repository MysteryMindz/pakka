'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { evaluateClaim } from '@/domain/claims';
import { claimPackage, claimPackages, ILLUSTRATIVE_NOTE } from '@/domain/claim-packages';
import type { ClaimDocumentRule } from '@/domain/claim-rules';
import type { VisitSnapshot } from '@/server/store';
import { claimProgress } from '@/domain/claim-progress';
import ClaimProgressStrip from '@/components/claim/ClaimProgressStrip';
import ClaimChecklist from '@/components/claim/ClaimChecklist';
import { useStaffUser } from '@/components/StaffGate';

type FieldValues = Record<string, Record<string, string>>;

/** The Ayushman desk for any illustrative package: the checklist, the doctor's open questions and every required document. */
export default function MitraDesk({ encounterId }: { encounterId: string }) {
  const canEditDocuments = useStaffUser()?.role === 'desk';
  const [snapshot, setSnapshot] = useState<VisitSnapshot | null>(null);
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [values, setValues] = useState<FieldValues>({});
  const [reviewers, setReviewers] = useState<Record<string, string>>({});
  const [packageChoice, setPackageChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const base = `/api/visits/${encodeURIComponent(encounterId)}`;
  const rule = claimPackage(snapshot?.claimPackage?.ruleId);
  const checklist = snapshot && rule ? evaluateClaim(snapshot.encounter, snapshot.attachments, rule) : null;
  const progress = checklist && snapshot && rule ? claimProgress(checklist.items, rule, snapshot.outputs.claim_pack.status) : null;
  const openFacts = rule && checklist ? rule.clinicalFacts.filter(fact => checklist.items.find(item => item.id === fact.id)?.status !== 'ready') : [];

  const refresh = useCallback(async () => {
    const response = await fetch(base, { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load the shared case');
    setSnapshot(await response.json() as VisitSnapshot);
  }, [base]);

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

  async function act(work: () => Promise<void>) {
    setBusy(true); setMessage('');
    try { await work(); } catch (error) { setMessage(error instanceof Error ? error.message : 'Action failed.'); }
    finally { setBusy(false); }
  }

  const choosePackage = (ruleId: string) => act(async () => {
    if (!snapshot) return;
    await finish(await fetch(`${base}/claim-package`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ruleId, expectedRevision: snapshot.encounter.revision, actionId: crypto.randomUUID() }) }),
      `Package set: ${claimPackage(ruleId)?.label}. The checklist below now follows it.`);
    setPackageChoice('');
  });

  const upload = (document: ClaimDocumentRule) => act(async () => {
    const file = files[document.id];
    if (!file || !snapshot) return;
    const body = new FormData();
    body.set('expectedRevision', String(snapshot.encounter.revision));
    body.set('actionId', crypto.randomUUID());
    body.set('actorRole', 'mitra');
    body.set('documentId', document.id);
    body.set('file', file);
    await finish(await fetch(`${base}/attachments`, { method: 'POST', body }), 'Document stored. Review the actual document before it can count.');
    setFiles(previous => ({ ...previous, [document.id]: null }));
    setValues(previous => ({ ...previous, [document.id]: {} }));
  });

  const changeAttachment = (document: ClaimDocumentRule, action: 'review' | 'remove') => act(async () => {
    if (!snapshot) return;
    const url = `${base}/attachments/${encodeURIComponent(document.id)}`;
    const body = { expectedRevision: snapshot.encounter.revision, actionId: crypto.randomUUID(), actorRole: 'mitra',
      ...(action === 'review' ? { values: values[document.id] ?? {}, reviewer: reviewers[document.id] ?? '' } : {}) };
    const response = await fetch(action === 'review' ? `${url}/review` : url, {
      method: action === 'review' ? 'POST' : 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
    });
    await finish(response, action === 'review' ? 'Review saved. Check the resulting status.' : 'Document removed; this item is missing again.');
  });

  /** Explicit handoff of the current step; the server decides the step from the checklist and never guesses a person. */
  const sendToDoctorInbox = () => act(async () => {
    const response = await fetch(`${base}/claim-workflow`, { method: 'POST' });
    const result = await response.json() as { status?: string; recipientName?: string; error?: string };
    if (!response.ok) throw new Error(result.error || 'The handoff could not be sent.');
    setMessage(result.status === 'sent' ? `Sent to ${result.recipientName}'s task inbox.`
      : result.status === 'already_open' ? `Already open in ${result.recipientName}'s task inbox.`
      : result.status === 'choose_recipient' ? 'No treating doctor is assigned and Pakka will not pick between doctors. Assign the treating doctor in “Care team” above, or use “Send task to staff”.'
      : 'Nothing to hand off for this step right now.');
  });

  function askDoctorAloud() {
    if (!openFacts.length) return;
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
      setMessage('Speech output is unavailable; use the question shown below.'); return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(openFacts.map(fact => fact.question).join(' '));
    utterance.lang = 'en-IN';
    window.speechSynthesis.speak(utterance);
  }

  if (!snapshot) return <section className="panel" aria-label="Claim readiness checklist"><p>Loading the shared case…</p>
    {message && <p role="status">{message}</p>}</section>;

  // No package yet: the desk chooses one. Pakka never infers it from what was said.
  if (!rule) return <section className="panel" aria-label="Claim readiness checklist">
    <h2>Choose the package</h2>
    <p>This case has no claim package yet, so there is no checklist. Choose the package the hospital is preparing; Pakka never picks one from dictation.</p>
    <label htmlFor="packageChoice"><strong>Claim package</strong></label>
    <select id="packageChoice" value={packageChoice} onChange={event => setPackageChoice(event.target.value)}>
      <option value="">Select a package</option>
      {claimPackages.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
    </select>
    <button type="button" className="accent-button" disabled={busy || !packageChoice} onClick={() => void choosePackage(packageChoice)}>Use this package</button>
    <p className="hint">{ILLUSTRATIVE_NOTE}</p>
    {message && <p role="status">{message}</p>}
  </section>;

  const facts = rule.clinicalFacts.map(fact => ({ fact, item: checklist!.items.find(item => item.id === fact.id)! }));
  return <section className="panel" aria-label="Claim readiness checklist">
    <p className="hint"><strong>{rule.label}</strong> · rule version {rule.version} · {ILLUSTRATIVE_NOTE}</p>
    <details className="package-change">
      <summary>Change package</summary>
      <p className="hint">Changing the package replaces this checklist and marks any prepared pack out of date; the doctor must sign off again.</p>
      <label htmlFor="packageChange"><strong>New package</strong></label>
      <select id="packageChange" value={packageChoice} onChange={event => setPackageChoice(event.target.value)}>
        <option value="">Select a package</option>
        {claimPackages.filter(item => item.id !== rule.id).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
      <button type="button" disabled={busy || !packageChoice} onClick={() => void choosePackage(packageChoice)}>Change package</button>
    </details>
    {progress && <ClaimProgressStrip progress={progress} viewer="mitra" />}
    <h2>Readiness</h2>
    <ClaimChecklist items={checklist!.items} testIdPrefix="claim" />
    {checklist!.ready ? <p className="ready-banner">Locally ready for clinician acknowledgment</p> : <p className="hint">The claim pack stays blocked until every item is ready.</p>}
    {checklist!.ready && snapshot.outputs.claim_pack.status === 'current' ? <div className="fact-box">
      <h2>Prepared record</h2>
      <p>Doctor&apos;s synthetic acknowledgment: {snapshot.acknowledgment?.typedName} · revision {snapshot.acknowledgment?.revision}</p>
      {snapshot.acknowledgment?.recordDigest && <p className="hint">Signed record digest: <code>{snapshot.acknowledgment.recordDigest.slice(0, 16)}…</code> The PDF matches exactly this signed version.</p>}
      <a className="download-link accent-button" href={`${base}/export`}>Download prepared PDF</a>
      <p className="hint">The PDF is a local preparation record. It is not a government claim submission or approval.</p>
      <p className="hint">This demo PDF uses an English/Roman-script font. Export stops if it cannot preserve the doctor&apos;s original script.</p>
    </div> : checklist!.ready && <p className="hint">A doctor must acknowledge this exact version before PDF export. <Link href={`/doctor/${encounterId}`}>Go to doctor sign-off</Link>.</p>}

    <div className="fact-box">
      <h2>Ask the doctor</h2>
      {openFacts.length === 0 ? <>
        <p>The doctor answered and confirmed:</p>
        <ul>{facts.map(({ fact, item }) => <li key={fact.id}>{fact.label}: <strong>{item.detail.replace(/^From doctor: /, '')}</strong></li>)}</ul>
        <p className="hint">These came from the doctor&apos;s own confirmed words. If a document disagrees, the checklist shows a conflict and the doctor reviews the source.</p>
      </> : <>
        {openFacts.map(fact => <p key={fact.id} className="desk-question-text">“{fact.question}”</p>)}
        {facts.some(({ item }) => item.status === 'proposed') && <p className="hint">Some of the doctor&apos;s words are saved but not confirmed yet. Those items stay amber until the doctor confirms them.</p>}
        <button type="button" onClick={askDoctorAloud}>{openFacts.length === 1 ? 'Speak this question' : 'Speak these questions'}</button>{' '}
        <button type="button" className="accent-button" disabled={busy} onClick={() => void sendToDoctorInbox()}>Send to the doctor&apos;s task inbox</button>
        <p className="hint">The questions stay open on the <Link href={`/doctor/${encounterId}`}>doctor view</Link> until every detail is confirmed. The doctor dictates the answer (for example with Wispr Flow), reviews the words and confirms them. Saying a document is attached cannot add a file.</p>
      </>}
    </div>

    {!canEditDocuments && <p className="hint">Document review is read-only here. A signed-in desk worker attaches and reviews the source files.</p>}
    {rule.documents.map(document => {
      const attachment = snapshot.attachments.find(item => item.id === document.id);
      const inputId = `file-${document.id}`;
      const reviewerId = `reviewer-${document.id}`;
      return <section className="fact-box" key={document.id} aria-label={document.label}>
        <h2>{document.label}</h2>
        {canEditDocuments && <><label htmlFor={inputId}><strong>Attach synthetic {document.name}</strong></label>
        <input id={inputId} type="file" accept={document.acceptedMimeTypes.join(',')} onChange={event => setFiles(previous => ({ ...previous, [document.id]: event.target.files?.[0] ?? null }))} />
        <button type="button" disabled={!files[document.id] || busy} onClick={() => void upload(document)}>Upload {document.name}</button></>}
        {attachment && <>
          <p>Stored file: <strong>{attachment.name}</strong> · {attachment.bytes} bytes · {attachment.reviewedBy ? `reviewed by ${attachment.reviewedBy}` : 'not reviewed'}</p>
          <p><a href={`${base}/attachments/${encodeURIComponent(document.id)}`} target="_blank" rel="noopener noreferrer">View attached file</a></p>
          {canEditDocuments && <>{document.reviewFields.map(field => {
            const fieldId = `review-${document.id}-${field.id}`;
            return <div key={field.id}>
              <label htmlFor={fieldId}><strong>{field.label}</strong></label>
              <input id={fieldId} type="text" value={values[document.id]?.[field.id] ?? ''} placeholder={field.placeholder ?? undefined}
                onChange={event => setValues(previous => ({ ...previous, [document.id]: { ...previous[document.id], [field.id]: event.target.value } }))} />
            </div>;
          })}
          <label htmlFor={reviewerId}><strong>Demo reviewer name</strong></label>
          <input id={reviewerId} type="text" value={reviewers[document.id] ?? ''} onChange={event => setReviewers(previous => ({ ...previous, [document.id]: event.target.value }))} placeholder="Demo Mitra" />
          <button type="button" disabled={busy || !reviewers[document.id]?.trim() || document.reviewFields.some(field => !values[document.id]?.[field.id]?.trim())}
            onClick={() => void changeAttachment(document, 'review')}>Review {document.name}</button>
          <button type="button" disabled={busy} onClick={() => void changeAttachment(document, 'remove')}>Remove {document.name}</button></>}
        </>}
      </section>;
    })}
    {message && <p role="status">{message}</p>}
  </section>;
}
