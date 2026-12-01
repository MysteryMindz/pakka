'use client';

// "Your steps today" (guide contract G2–G4): after the doctor publishes the plan, tests first, then the pharmacy,
// then the doctor's words about the next visit, each with the room and directions in the patient's language.
// Move on with the buttons or by saying "I'm done" / "where now?". Stale or unpublished plans show no steps.
import { useLive } from '@/lib/client/use-live';
import { useCallback, useEffect, useState } from 'react';
import MicButton, { type MicLabels } from '@/components/MicButton';
import type { LanguageInfo } from '@/lib/client/api';
import { getGuide, GuideChanged, markStepDone, sayToGuide, type Guide, type GuideStep, type Localized } from '@/lib/client/care-api';
import { speak, unlockAudio } from '@/lib/client/speak';
import { useStaffUser } from '@/components/StaffGate';

// English defaults until every pack has these keys.
const defaults: Record<string, string> = {
  guideTitle: 'Your steps today', guideDone: 'I’m done', guideWhereNow: 'Where now?', guideSay: 'Say or type: “where now?” or “I’m done”',
  guideSend: 'Send', guideCurrent: 'Now', guideFinished: 'Done', guideFloor: 'Floor', guideHelpDesk: 'Ask at the help desk for this step.',
  guidePlanChanged: 'Your plan changed. These are the new steps.',
};

export default function PatientGuide({ visitId, language, ui, draftLabel, micLabels, typeHere, infoFor }: {
  visitId: string; language: LanguageInfo; ui: Record<string, string>; draftLabel: string; micLabels: MicLabels; typeHere: string;
  infoFor: (code: string) => LanguageInfo | null;
}) {
  const role = useStaffUser()?.role;
  const canMove = Boolean(role && ['patient', 'nurse', 'desk'].includes(role));
  const t = (key: string) => ui[key] ?? defaults[key] ?? key;
  const [guide, setGuide] = useState<Guide | null>(null);
  const [words, setWords] = useState('');
  const [reply, setReply] = useState<{ text: Localized; danger: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try { setGuide(await getGuide(visitId, language.code)); setLoadError(null); }
    catch { setGuide(null); setLoadError('Your current steps could not load. Please try again or ask the desk.'); }
  }, [visitId, language.code]);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000); // safety net
    return () => window.clearInterval(timer);
  }, [refresh]);
  useLive([`visit:${visitId}`], () => { void refresh(); });

  const say = (text: Localized) => { const target = infoFor(text.language); if (target) void speak(text.text, target); };

  async function act(action: () => Promise<Guide | { guide: Guide; reply: Localized; intent: string }>) {
    unlockAudio();
    setBusy(true); setMessage(null);
    try {
      const result = await action();
      if ('reply' in result) {
        setGuide(result.guide);
        setReply({ text: result.reply, danger: result.intent === 'danger' });
        say(result.reply);
      } else {
        setGuide(result);
        const next = result.steps.find(step => step.id === result.current);
        if (next) say(next.instruction); else if (result.message) say(result.message);
        setReply(null);
      }
    } catch (error) {
      if (error instanceof GuideChanged) { setGuide(error.guide); setMessage(t('guidePlanChanged')); }
      else setMessage(error instanceof Error ? error.message : 'Could not update your steps.');
    } finally { setBusy(false); }
  }

  if (!guide) return loadError ? <section className="panel"><p role="alert">{loadError}</p><button type="button" onClick={() => void refresh()}>Retry steps</button></section> : null;
  const Shown = ({ value }: { value: Localized }) => <span lang={infoFor(value.language)?.bcp47}>{value.text}
    {value.draft && <span className="draft-badge">{draftLabel}</span>}</span>;

  function Step({ step, index }: { step: GuideStep; index: number }) {
    const current = guide!.current === step.id;
    return <li className={`guide-step${step.done ? ' done' : ''}${current ? ' current' : ''}`} aria-current={current ? 'step' : undefined}>
      <div className="guide-step-head">
        <span className="guide-number" aria-hidden="true">{step.done ? '✓' : index + 1}</span>
        <p className="guide-instruction"><Shown value={step.instruction} /></p>
        {current && <span className="status proposed">{t('guideCurrent')}</span>}
        {step.done && <span className="status confirmed">{t('guideFinished')}</span>}
      </div>
      {step.tests && step.tests.length > 0 && <ul className="guide-tests">{step.tests.map(test => <li key={test.name}>{test.name}{test.when ? ` · ${test.when}` : ''}</li>)}</ul>}
      {step.doctorWords && step.doctorWords.length > 0 && <ul className="guide-tests">{step.doctorWords.map(item => <li key={item} lang="en">“{item}”</li>)}</ul>}
      {step.room ? <p className="guide-room"><strong><Shown value={step.room.name} /></strong> · {step.room.floor}<br /><Shown value={step.room.directions} /></p>
        : step.kind !== 'followup' && <p className="hint">{t('guideHelpDesk')}</p>}
      {!step.done && <div className="button-row">
        {canMove && <button type="button" disabled={busy || guide!.planRevision === null} onClick={() => void act(() => markStepDone(visitId, step.id, guide!.planRevision!))}>{t('guideDone')}</button>}
        <button type="button" className="secondary-button" onClick={() => { unlockAudio(); say(step.instruction); if (step.room) say(step.room.directions); }}>🔊</button>
      </div>}
    </li>;
  }

  return <section className="panel guide" aria-label={t('guideTitle')} lang={language.bcp47}>
    <h2>{t('guideTitle')}</h2>
    {!canMove && <p className="hint">Read-only: the patient or accompanying nurse or desk staff records completed steps.</p>}
    {guide.fictional && <p className="hint">{ui.guideFictional ?? 'These rooms are the fictional sample hospital.'}</p>}
    {guide.message && <p className={guide.complete ? 'guide-finished' : 'waiting'} role="status"><Shown value={guide.message} /></p>}
    {guide.status === 'ready' && guide.steps.length > 0 && <>
      <ol className="guide-steps">{guide.steps.map((step, index) => <Step key={step.id} step={step} index={index} />)}</ol>
      {canMove && <div className="guide-talk">
        <button type="button" className="secondary-button" disabled={busy}
          onClick={() => void act(() => sayToGuide(visitId, t('guideWhereNow'), language.code, guide.planRevision))}>{t('guideWhereNow')}</button>
        <MicButton language={language} disabled={busy} labels={micLabels}
          onTranscript={text => setWords(text)} onUnavailable={text => setMessage(text)} onNotice={text => setMessage(text)} />
        <label htmlFor="guide-words" className="field-label">{t('guideSay')}</label>
        <input id="guide-words" type="text" maxLength={300} value={words} placeholder={typeHere} onChange={event => setWords(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && words.trim()) { event.preventDefault(); const text = words.trim(); setWords(''); void act(() => sayToGuide(visitId, text, language.code, guide.planRevision)); } }} />
        <button type="button" disabled={busy || !words.trim()} onClick={() => { const text = words.trim(); setWords(''); void act(() => sayToGuide(visitId, text, language.code, guide.planRevision)); }}>{t('guideSend')}</button>
      </div>}
    </>}
    {reply && <p className={reply.danger ? 'emergency-message emergency' : 'guide-reply'} role={reply.danger ? 'alert' : 'status'}><Shown value={reply.text} /></p>}
    {message && <p role="status" className="notice">{message}</p>}
  </section>;
}
