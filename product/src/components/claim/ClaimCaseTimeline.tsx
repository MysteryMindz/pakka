'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useStaffUser } from '@/components/StaffGate';
import { getClaimCase, recordCaseStep, withdrawCaseStep, type CaseStepKind, type ClaimCase } from '@/lib/client/claim-case-api';
import styles from './ClaimCaseTimeline.module.css';

const needsReference = new Set<CaseStepKind>(['preauth_requested', 'preauth_approved', 'claim_submitted']);
const needsNote = new Set<CaseStepKind>(['preauth_query', 'preauth_query_answered', 'preauth_rejected']);
const nurseSteps = new Set<CaseStepKind>(['admitted', 'discharged']);

function localNow(): string {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const showTime = (value: string) => new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
}).format(new Date(value));

export default function ClaimCaseTimeline({ encounterId }: { encounterId: string }) {
  const user = useStaffUser();
  const [caseView, setCaseView] = useState<ClaimCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<CaseStepKind | ''>('');
  const [at, setAt] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [withdrawId, setWithdrawId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    const view = await getClaimCase(encounterId);
    setCaseView(view);
    return view;
  }, [encounterId]);

  useEffect(() => {
    let active = true;
    getClaimCase(encounterId).then(view => { if (active) setCaseView(view); })
      .catch(caught => { if (active) setError(caught instanceof Error ? caught.message : 'Could not load the case.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [encounterId]);

  const allowed = caseView?.next.filter(item => user?.role === 'desk' || (user?.role === 'nurse' && nurseSteps.has(item.kind))) ?? [];
  const selected = allowed.find(item => item.kind === step) ?? allowed[0];

  async function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !at) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const iso = new Date(at).toISOString();
      const result = await recordCaseStep(encounterId, { kind: selected.kind, at: iso,
        reference: needsReference.has(selected.kind) ? reference.trim() || null : null,
        note: needsNote.has(selected.kind) ? note.trim() || null : null });
      setCaseView(result.case);
      setStep(''); setAt(''); setReference(''); setNote('');
      setMessage(`${selected.label} recorded in Pakka.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not record the step.');
      await refresh().catch(() => undefined);
    } finally { setBusy(false); }
  }

  async function withdraw(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!withdrawId) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await withdrawCaseStep(encounterId, withdrawId, reason.trim());
      setCaseView(result.case); setWithdrawId(null); setReason('');
      setMessage('Step withdrawn. Its history remains visible.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not withdraw the step.');
      await refresh().catch(() => undefined);
    } finally { setBusy(false); }
  }

  return <section className={`panel ${styles.timeline}`} aria-label="Scheme case timeline">
    <h2>Scheme case timeline</h2>
    <p className={styles.intro}>Record the steps staff see on the government portal. Pakka does not connect to that portal, submit a claim, or decide approval.</p>
    <p className={styles.notice}><strong>Synthetic demonstration.</strong> The seven-day preparation target is illustrative, not an official PM-JAY deadline. Check the applicable rules on the portal.</p>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {message && <p role="status">{message}</p>}
    {!caseView ? loading ? <p aria-busy="true">Loading case timeline…</p> : <p>Case timeline unavailable. Refresh this page or ask the desk.</p> : <>
      <div className={styles.summary}>
        <strong>Current stage: {caseView.status.replaceAll('_', ' ')}</strong>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => void refresh().catch(caught => setError(caught instanceof Error ? caught.message : 'Could not refresh.'))}>Refresh timeline</button>
      </div>
      {caseView.countdown && <div className={`${styles.countdown} ${caseView.countdown.overdue ? styles.countdownLate : ''}`}>
        <strong>Claim preparation reminder</strong>
        <p>{caseView.countdown.text}</p>
        <small>{caseView.countdown.source} · Target: {showTime(caseView.countdown.deadline)} · Illustrative only</small>
      </div>}
      <h3>Recorded steps</h3>
      {caseView.events.length === 0 ? <p className={styles.muted}>No steps recorded yet. Start with admission.</p> :
        <ol className={styles.events}>{caseView.events.map(item => <li key={item.id} className={`${styles.event} ${item.withdrawn ? styles.withdrawn : ''}`}>
          <h3>{item.label}{item.withdrawn ? ' · withdrawn' : ''}</h3>
          <small>Happened {showTime(item.at)} · Entered by {item.recordedBy.name} ({item.recordedBy.role}) on {showTime(item.recordedAt)}</small>
          {item.reference && <p>Portal reference: <strong>{item.reference}</strong></p>}
          {item.note && <p>Portal note: {item.note}</p>}
          {item.withdrawn ? <p>Withdrawn by {item.withdrawn.by.name} on {showTime(item.withdrawn.at)}: {item.withdrawn.reason}</p> :
            (user?.role === 'desk' || user?.role === 'nurse') && <button type="button" className="secondary-button" disabled={busy} onClick={() => { setWithdrawId(item.id); setReason(''); }}>Withdraw this step</button>}
          {withdrawId === item.id && !item.withdrawn && <form className={styles.form} onSubmit={event => void withdraw(event)}>
            <label>Reason for withdrawal <input value={reason} maxLength={200} minLength={3} required onChange={event => setReason(event.target.value)} /></label>
            <div><button type="submit" disabled={busy || reason.trim().length < 3}>Confirm withdrawal</button>{' '}
              <button type="button" className="ghost-button" onClick={() => setWithdrawId(null)}>Cancel</button></div>
          </form>}
        </li>)}</ol>}
      {allowed.length > 0 && <form className={styles.form} onSubmit={event => void record(event)}>
        <h3>Record a step</h3>
        <label>Step seen on the portal or ward
          <select value={selected?.kind ?? ''} onChange={event => { setStep(event.target.value as CaseStepKind); setReference(''); setNote(''); }}>
            {allowed.map(item => <option key={item.kind} value={item.kind}>{item.label}</option>)}
          </select>
        </label>
        <label>When it happened <input type="datetime-local" value={at} max={localNow()} required onChange={event => setAt(event.target.value)} /></label>
        <button type="button" className="secondary-button" onClick={() => setAt(localNow())}>Use current time</button>
        {selected && needsReference.has(selected.kind) && <label>Portal reference number <input value={reference} maxLength={60} required onChange={event => setReference(event.target.value)} /></label>}
        {selected && needsNote.has(selected.kind) && <label>What the portal says <textarea value={note} maxLength={300} required rows={3} onChange={event => setNote(event.target.value)} /></label>}
        <button type="submit" disabled={busy || !at || (selected && needsReference.has(selected.kind) && !reference.trim()) || (selected && needsNote.has(selected.kind) && !note.trim())}>Record step in Pakka</button>
      </form>}
      {allowed.length === 0 && user?.role === 'desk' && <p className={styles.muted}>No further step is available in the current sequence.</p>}
      {user?.role === 'admin' && <p className={styles.muted}>Administrators can review this timeline. The desk or nurse records steps.</p>}
    </>}
  </section>;
}
