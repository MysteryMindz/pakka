'use client';

// Staff view of a patient form: where it stands, what the patient said, and the spoken consent with its witness.
// Answers are patient-reported: they never confirm a clinical fact and are never shown green.
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useStaffUser } from '@/components/StaffGate';
import { displayValue, notKnownLabel, relationshipLabels, type Relationship } from '@/domain/form-extract';
import type { FormStatus, FormTemplate } from '@/domain/forms';
import { languageInfo } from '@/domain/languages';
import { ApiError } from '@/lib/client/api';
import { formAction, getForm, type FormView } from '@/lib/client/form-api';
import { useLive } from '@/lib/client/use-live';

const statusText: Record<FormStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  awaiting_consent: 'Answers confirmed · consent not recorded yet',
  awaiting_witness: 'Consent recorded · waiting for a staff witness',
  complete: 'Complete',
};
const statusClass: Record<FormStatus, string> = {
  not_started: 'status called', in_progress: 'status proposed', awaiting_consent: 'status proposed', awaiting_witness: 'status proposed', complete: 'status form-done',
};
const WITNESSES = ['nurse', 'doctor', 'desk'];
const when = (at: string) => new Date(at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

export default function FormStatusPanel({ template, visitId }: { template: FormTemplate; visitId: string }) {
  const user = useStaffUser();
  const [view, setView] = useState<FormView | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  useLive([`visit:${visitId}`], () => setTick(value => value + 1));

  const load = useCallback(async () => setView(await getForm(visitId, template.id)), [visitId, template.id]);
  useEffect(() => { load().catch(() => setMessage('The admission form could not load.')); }, [load, tick]);

  async function witness() {
    if (!view) return;
    setBusy(true); setMessage('');
    try {
      setView(await formAction(visitId, template.id, { action: 'witness', expectedRevision: view.record?.revision ?? 0 }));
      setMessage('You are recorded as the witness for this consent.');
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : 'The witness could not be saved.');
      void load();
    } finally { setBusy(false); }
  }

  const record = view?.record ?? null;
  const consent = record?.consent ?? null;
  const confirmed = record?.confirmedSections.length ?? 0;
  const canFill = Boolean(user && WITNESSES.includes(user.role));
  return <section className="panel form-status" aria-labelledby={`form-${template.id}-${visitId}`} data-testid={`form-panel-${template.id}`}>
    <div className="form-status-head">
      <h2 id={`form-${template.id}-${visitId}`}>{template.title.en.replace(/^Your /, '').replace(/^./, letter => letter.toUpperCase())}</h2>
      {view && <span className={statusClass[view.status]} data-testid="form-status">{statusText[view.status]}</span>}
    </div>
    <p className="hint">Filled by the patient by voice. Answers are patient-reported and not confirmed by a doctor.
      {view?.status === 'in_progress' && ` ${confirmed} of ${template.sections.length} sections confirmed by the patient.`}</p>
    {canFill && view?.status !== 'complete' && <p><Link className="home-action" href={`/forms/${template.id}/${encodeURIComponent(visitId)}`}>
      {view?.status === 'not_started' ? 'Start the form with the patient' : 'Continue the form with the patient'}</Link></p>}
    {record && <div className="form-status-sections">
      {template.sections.filter(section => record.confirmedSections.includes(section.id)).map(section => <div key={section.id} className="form-status-section">
        <p className="care-team-role">{section.title.en}</p>
        <dl>{section.fields.map(field => {
          const answer = record.answers[field.id];
          if (!answer) return null;
          const value = answer.status === 'not_known' ? `${notKnownLabel.en} (check with the patient)` : displayValue(field.kind, answer.value ?? '', 'en');
          return <div key={field.id}><dt>{field.label.en}</dt><dd>{value}
            {answer.source !== 'registration' && <span className="form-status-words"> · {answer.source === 'typed' ? 'typed' : 'said'} “{answer.sourceWords}”
              {answer.language !== 'en' ? ` (${languageInfo[answer.language].name})` : ''}
              {/* A yes to a doubtful answer: show what it was a yes to, so staff can judge it. */}
              {answer.context && <>, answering Pakka&apos;s question about “{answer.context}”</>}</span>}
            {answer.source === 'registration' && <span className="form-status-words"> · from registration</span>}
          </dd></div>;
        })}</dl>
      </div>)}
    </div>}
    {consent && <div className="form-status-consent" data-testid="form-consent">
      <p className="care-team-role">Spoken consent</p>
      <p><strong>{consent.decision === 'agreed' ? 'Agreed' : 'Declined: talk to the patient before any procedure'}</strong>
        {' '}· {consent.consenter === 'patient' ? 'by the patient' : `by ${consent.representative?.name} (${relationshipLabels[consent.representative?.relationship as Relationship]?.en ?? consent.representative?.relationship})`}</p>
      <p lang={languageInfo[consent.language].bcp47}>Exact words ({languageInfo[consent.language].name}): “{consent.words}”</p>
      {consent.machineTranslation && <p className="hint">Machine translation, not checked: “{consent.machineTranslation}”</p>}
      {consent.language !== 'en' && !consent.machineTranslation && <p className="hint">No machine translation available. A staff member who speaks {languageInfo[consent.language].name} reads the exact words.</p>}
      {consent.interpreter && <p className="hint">Interpreter: {consent.interpreter}</p>}
      <p className="hint">Recorded {when(consent.recordedAt)} by {consent.recordedBy.name} ({consent.recordedBy.role}).</p>
      {consent.witness ? <p data-testid="form-witness">Witness: <strong>{consent.witness.name}</strong> ({consent.witness.role}), {when(consent.witness.at)}</p>
        : canFill ? <div className="form-status-witness">
          <p>Were you present when the patient said these words?</p>
          <button type="button" disabled={busy} onClick={() => void witness()}>I heard the patient say this</button>
        </div> : <p className="hint">Waiting for a nurse, doctor or desk staff member who was present to confirm as witness.</p>}
      <p className="note">The hospital&apos;s signed consent form is still required. Spoken consent is a record, not a signature.</p>
    </div>}
    {view && view.history.length > 0 && <details className="care-team-history">
      <summary>Form history ({view.history.length} saved versions)</summary>
      <ul>{view.history.map(entry => <li key={entry.revision}>{when(entry.at)}: version {entry.revision} saved by {entry.by.name} ({entry.by.role})</li>)}</ul>
    </details>}
    <p className="care-team-message" aria-live="polite">{message}</p>
  </section>;
}
