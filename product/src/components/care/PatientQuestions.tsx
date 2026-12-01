'use client';

// Patient questions about their own published care plan (contract P7). An answer repeats only the doctor's
// confirmed words; anything else is saved for the doctor, and Pakka gives no new medical advice. An answer is
// dropped as soon as the plan changes, so the patient never sees an answer from an older plan.
import { useCallback, useEffect, useState } from 'react';
import MicButton, { type MicLabels } from '@/components/MicButton';
import { ApiError, getConfig, type LanguageInfo } from '@/lib/client/api';
import { speak, unlockAudio } from '@/lib/client/speak';
import { useStaffUser } from '@/components/StaffGate';

type Result =
  | { kind: 'answered'; answer: string; sourceText: string; sourceRevision: number; factIds?: string[]; saved: false; language?: string; notice?: string | null }
  | { kind: 'deferred'; answer: string; saved: true; language?: string; draft?: boolean };
interface SavedQuestion { id: string; exactText: string; }

// English defaults until every pack has these keys (requested from the backend).
const defaults: Record<string, string> = {
  askQuestion: 'Ask a question', askHint: 'Pakka can only repeat what your doctor confirmed. Other questions are saved for your doctor.',
  askSend: 'Ask', fromDoctorWords: 'From your doctor’s words', savedForDoctor: 'Saved for your doctor', yourQuestions: 'Questions saved for your doctor',
  doctorWords: 'Doctor’s exact words',
};

export default function PatientQuestions({ visitId, language, playbackLanguage, playbackRevision, ui, micLabels, typeHere }: {
  visitId: string;
  language: LanguageInfo;
  playbackLanguage: LanguageInfo | null;
  /** The current published plan's revision; null when nothing is published. */
  playbackRevision: number | null;
  ui: Record<string, string>;
  micLabels: MicLabels;
  typeHere: string;
}) {
  const role = useStaffUser()?.role;
  const canAsk = Boolean(role && ['patient', 'nurse', 'doctor'].includes(role));
  const canRead = canAsk || role === 'admin';
  const t = (key: string) => ui[key] ?? defaults[key] ?? key;
  const [words, setWords] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [saved, setSaved] = useState<SavedQuestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [synthetic, setSynthetic] = useState(true);
  useEffect(() => { getConfig().then(config => setSynthetic(config.dataMode !== 'real')).catch(() => undefined); }, []);
  const url = `/api/visits/${encodeURIComponent(visitId)}/care-questions`;

  const refresh = useCallback(async () => {
    if (!canRead) return;
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (response.ok) setSaved(await response.json() as SavedQuestion[]);
    } catch { setMessage('Questions could not load. Please try again.'); }
  }, [url, canRead]);
  useEffect(() => { void refresh(); }, [refresh]);

  // A changed or withdrawn plan invalidates an earlier answer.
  useEffect(() => {
    setResult(previous => previous?.kind === 'answered' && (playbackRevision === null
      || (previous.factIds ? previous.sourceRevision !== playbackRevision : previous.sourceRevision > playbackRevision)) ? null : previous);
  }, [playbackRevision]);

  async function ask() {
    const exactText = words.trim();
    if (exactText.length < 3 || busy) return;
    unlockAudio();
    setBusy(true); setResult(null); setMessage(null);
    try {
      const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ exactText, language: language.code, actionId: crypto.randomUUID(),
          // The fictional-data acknowledgment exists only in synthetic data mode (auth contract A0).
          ...(synthetic ? { syntheticAcknowledged: true } : {}) }) });
      const data = await response.json().catch(() => ({})) as Result & { error?: string };
      if (!response.ok) throw new ApiError(response.status, data.error ?? 'Could not check the question.');
      setResult(data);
      setWords('');
      if (data.kind === 'deferred') await refresh();
      // Answers are in the published plan's language (the doctor's confirmed words).
      const target = data.kind === 'answered' ? playbackLanguage ?? language : language;
      void speak(data.answer, target);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not check the question.'); }
    finally { setBusy(false); }
  }

  return <section className="panel" aria-label="My care plan questions">
    <h2>{t('askQuestion')}</h2>
    <p className="hint">{t('askHint')}</p>
    {!canAsk && <p className="hint">Read-only: the patient, nurse or doctor asks questions in the patient's own words.</p>}
    {canAsk && <>
    <MicButton language={language} labels={micLabels} disabled={busy}
      onTranscript={text => { setWords(text); setResult(null); }} onUnavailable={text => setMessage(text)} onNotice={text => setMessage(text)} />
    <label htmlFor="care-question" className="field-label">{typeHere}</label>
    <textarea id="care-question" rows={2} maxLength={280} value={words} onChange={event => { setWords(event.target.value); setResult(null); }} />
    <button type="button" onClick={() => void ask()} disabled={busy || words.trim().length < 3}>{t('askSend')}</button>
    </>}
    {message && <p role="status" className="notice">{message}</p>}
    {result && <div className={`fact-box answer ${result.kind}`} aria-live="polite">
      <h3>{result.kind === 'answered' ? t('fromDoctorWords') : t('savedForDoctor')}</h3>
      {result.kind === 'answered' && result.notice && <p className="review-notice" role="note">{result.notice}</p>}
      <p className="care-text" lang={result.kind === 'answered' ? playbackLanguage?.bcp47 : language.bcp47}>{result.answer}{result.kind === 'deferred' && result.draft && <span className="draft-badge">{ui.draftBadge ?? 'draft translation'}</span>}</p>
      {result.kind === 'answered' && <p className="hint">{t('doctorWords')}: “{result.sourceText}”</p>}
      <button type="button" className="secondary-button" onClick={() => void speak(result.answer, result.kind === 'answered' ? playbackLanguage ?? language : language)}>🔊 {ui.hearAgain ?? 'Hear again'}</button>
    </div>}
    {saved.length > 0 && <>
      <h3>{t('yourQuestions')}</h3>
      <ul>{saved.map(question => <li key={question.id}>“{question.exactText}”</li>)}</ul>
    </>}
  </section>;
}
