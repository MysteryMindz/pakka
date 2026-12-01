'use client';

// Patient: the published care plan in the reviewed playback language, read aloud on request, plus teach-back
// in the patient's own language. Shows nothing old: a stale or unpublished plan shows a waiting message.
import { useLive } from '@/lib/client/use-live';
import { useStaffUser } from '@/components/StaffGate';
import { useCallback, useEffect, useState } from 'react';
import BridgePanel from '@/components/care/BridgePanel';
import MedicineReminders from '@/components/care/MedicineReminders';
import PatientGuide from '@/components/care/PatientGuide';
import PatientQuestions from '@/components/care/PatientQuestions';
import SchemeHelp from '@/components/care/SchemeHelp';
import LanguagePicker from '@/components/LanguagePicker';
import MicButton from '@/components/MicButton';
import { fill, type LanguageInfo } from '@/lib/client/api';
import { careUiDefaults, getCarePlan, sendCommand, type CareKind, type CarePlanView, type PlaybackLine } from '@/lib/client/care-api';
import { speak, stopSpeaking, unlockAudio } from '@/lib/client/speak';
import { useLanguage, usePack } from '@/lib/client/use-language';

const sections: { kind: CareKind; key: string }[] = [
  { kind: 'care_medicine', key: 'medicines' }, { kind: 'care_test', key: 'tests' }, { kind: 'care_warning', key: 'warnings' },
  { kind: 'care_avoid', key: 'avoid' }, { kind: 'care_followup', key: 'followUp' },
];

/** Line text with the untranslated medicine names and numbers in bold. */
function Verbatim({ text, verbatim }: { text: string; verbatim: string[] }) {
  const pieces = verbatim.filter(Boolean).sort((a, b) => b.length - a.length);
  if (!pieces.length) return <>{text}</>;
  const pattern = new RegExp(`(${pieces.map(piece => piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
  return <>{text.split(pattern).map((part, index) => pieces.includes(part) ? <strong key={index} className="verbatim">{part}</strong> : part)}</>;
}

export default function PatientCarePlan({ visitId }: { visitId: string }) {
  const canRepeatBack = useStaffUser()?.role === 'patient';
  const language = useLanguage();
  const { code, info, pack, infoFor } = language;
  const [view, setView] = useState<CarePlanView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [voiceMissing, setVoiceMissing] = useState(false);
  const clinicalPack = usePack(view?.playback.language ?? null);

  const ui = (key: string, values: Record<string, string> = {}) => fill(pack?.ui[key] ?? careUiDefaults[key] ?? key, values);
  // Clinical labels (Morning, After food…) come from the playback language's reviewed pack, never the UI language.
  const clinical = (key: string) => clinicalPack?.ui[key] ?? careUiDefaults[key] ?? key;

  const refresh = useCallback(async () => {
    if (!code) return;
    try { setView(await getCarePlan(visitId, code, 'patient')); setLoadError(null); }
    catch (error) { setView(null); setLoadError(error instanceof Error ? error.message : 'Could not load your care plan.'); }
  }, [code, visitId]);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000); // safety net
    return () => window.clearInterval(timer);
  }, [refresh]);
  useLive([`visit:${visitId}`], () => { void refresh(); });
  useEffect(() => () => stopSpeaking(), []);

  const playbackInfo: LanguageInfo | null = view ? infoFor(view.playback.language) : null;
  async function listen(text: string) {
    unlockAudio();
    if (!playbackInfo) return;
    const result = await speak(text, playbackInfo);
    setVoiceMissing(result === 'text-only');
  }

  async function sendRepeatBack() {
    const exactText = words.trim();
    if (!view || !code || !exactText || busy || view.playback.sourceRevision === null) return;
    setBusy(true); setMessage(null);
    const value = JSON.stringify({ text: exactText, language: code, playbackRevision: view.playback.sourceRevision });
    const source = { kind: 'patient_turn' as const, id: crypto.randomUUID(), exactText };
    try {
      await sendCommand(visitId, view.revision, 'patient', view.teachback.status === 'none'
        ? { type: 'propose', factId: 'teachback-attempt', kind: 'teachback_attempt', value, source }
        : { type: 'correct', factId: 'teachback-attempt', value, source });
      setWords('');
      setMessage(pack?.ui.repeatSaved ?? 'Your words were saved for your doctor to check with you.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save. Please try again.'); }
    finally { await refresh(); setBusy(false); }
  }

  if (language.error) return <section className="panel"><p role="alert">{language.error}</p></section>;
  if (!pack || !info) return <section className="panel" aria-busy="true"><p>Loading…</p></section>;

  const playback = view?.playback;
  const lines = playback?.status === 'current' ? playback.lines : [];
  const byKind = (kind: CareKind) => lines.filter(line => line.kind === kind);

  function MedicineCard({ line }: { line: PlaybackLine }) {
    const m = line.medicine;
    return <li className="medicine-card">
      <p className="medicine-line"><Verbatim text={line.text} verbatim={line.verbatim} /></p>
      {m && <div className="medicine-chips">
        {m.slots && <span className="slots" aria-label={[m.slots.morning && clinical('morning'), m.slots.afternoon && clinical('afternoon'), m.slots.night && clinical('night')].filter(Boolean).join(', ')}>
          <span className={m.slots.morning ? 'slot on' : 'slot'}><span aria-hidden="true">🌅</span> {clinical('morning')}</span>
          <span className={m.slots.afternoon ? 'slot on' : 'slot'}><span aria-hidden="true">☀️</span> {clinical('afternoon')}</span>
          <span className={m.slots.night ? 'slot on' : 'slot'}><span aria-hidden="true">🌙</span> {clinical('night')}</span>
        </span>}
        {m.food && <span className="chip">{clinical(m.food === 'before' ? 'beforeFood' : m.food === 'after' ? 'afterFood' : 'withFood')}</span>}
        {m.duration && <span className="chip">{m.duration.text}</span>}
      </div>}
      <button type="button" className="secondary-button" onClick={() => void listen(line.spokenText)}>🔊 {clinical('listen')}</button>
      {line.draft && infoFor(line.draft.language) && <div className="medicine-draft" lang={infoFor(line.draft.language)!.bcp47}>
        <p>{line.draft.text} <span className="draft-badge">{pack?.ui.draftBadge ?? 'draft'}</span></p>
        <p className="hint">Draft in your language, not yet checked by a doctor. The line above is the instruction.</p>
        <button type="button" className="secondary-button" onClick={() => { unlockAudio(); void speak(line.draft!.text, infoFor(line.draft!.language)!); }}>🔊 {infoFor(line.draft.language)!.nativeName ?? line.draft.language}</button>
      </div>}
    </li>;
  }

  return <><section className="panel care-patient" aria-label="Your care plan" lang={info.bcp47}>
    <LanguagePicker languages={language.languages} value={code} onChange={next => language.setCode(next)} label={pack.ui.chooseLanguage} draftLabel={pack.ui.draftBadge} />
    <h2>{ui('carePlanTitle')}</h2>
    {loadError && <p role="alert">{loadError}</p>}
    {!playback ? loadError ? <button type="button" onClick={() => void refresh()}>Retry care plan</button> : <p aria-busy="true">…</p>
      : playback.status === 'not_created' ? <p className="waiting">{ui('waitingForDoctor')}</p>
      : playback.status === 'stale' ? <p className="waiting" role="status">{ui('planChanged')}</p>
      : <div lang={playbackInfo?.bcp47}>
        {playback.languageStatus === 'awaiting_review' && <p className="review-notice" role="note" lang={info.bcp47}>
          {ui('awaitingReview', { language: playbackInfo?.nativeName ?? playback.language })}
          {playback.notice && <span className="hint" lang={playbackInfo?.bcp47}> {playback.notice}</span>}
        </p>}
        <button type="button" onClick={() => { unlockAudio(); void listen(lines.map(line => line.spokenText).join(' ')); }}>🔊 {clinical('listen')}: {clinical('carePlanTitle')}</button>
        {voiceMissing && <p className="hint">{pack.ui.voiceUnavailable}</p>}
        {sections.map(section => {
          const items = byKind(section.kind);
          if (!items.length) return null;
          return <div key={section.kind} className={`care-section ${section.kind}`}>
            <h3>{clinical(section.key)}</h3>
            {section.kind === 'care_medicine'
              ? <ul className="medicine-cards">{items.map(line => <MedicineCard key={line.factId} line={line} />)}</ul>
              : <ul className="care-lines">{items.map(line => <li key={line.factId}><Verbatim text={line.text} verbatim={line.verbatim} />{' '}
                <button type="button" className="secondary-button" aria-label={`${clinical('listen')}: ${line.text}`} onClick={() => void listen(line.spokenText)}>🔊</button></li>)}</ul>}
          </div>;
        })}

        {byKind('care_medicine').length > 0 && <MedicineReminders visitId={visitId} lines={byKind('care_medicine')} language={info}
          micLabels={{ speak: pack.ui.speak, stop: pack.ui.stop, listening: pack.ui.listening, micUnavailable: pack.ui.micUnavailable, notHeard: pack.ui.notHeard }} />}

        {byKind('care_medicine').length > 0 && canRepeatBack && <div className="fact-box teach-back">
          <h3>{ui('repeatBack')}</h3>
          <MicButton language={info} disabled={busy}
            labels={{ speak: pack.ui.speak, stop: pack.ui.stop, listening: pack.ui.listening, micUnavailable: pack.ui.micUnavailable, notHeard: pack.ui.notHeard }}
            onTranscript={text => { setWords(text); setMessage(pack.ui.reviewWords); }}
            onUnavailable={text => setMessage(text)} onNotice={text => setMessage(text)} />
          <label htmlFor="repeat-words" className="field-label">{pack.ui.typeHere}</label>
          <textarea id="repeat-words" rows={3} maxLength={500} value={words} onChange={event => setWords(event.target.value)} />
          <button type="button" disabled={!words.trim() || busy} onClick={() => void sendRepeatBack()}>{ui('repeatBackSend')}</button>
        </div>}
      </div>}
    {message && <p role="status" className="notice">{message}</p>}
  </section>
  <PatientGuide visitId={visitId} language={info} ui={pack.ui} draftLabel={pack.ui.draftBadge} typeHere={pack.ui.typeHere} infoFor={infoFor}
    micLabels={{ speak: pack.ui.speak, stop: pack.ui.stop, listening: pack.ui.listening, micUnavailable: pack.ui.micUnavailable, notHeard: pack.ui.notHeard }} />
  <PatientQuestions visitId={visitId} language={info} playbackLanguage={playbackInfo}
    playbackRevision={playback?.status === 'current' ? playback.sourceRevision : null} ui={pack.ui} typeHere={pack.ui.typeHere}
    micLabels={{ speak: pack.ui.speak, stop: pack.ui.stop, listening: pack.ui.listening, micUnavailable: pack.ui.micUnavailable, notHeard: pack.ui.notHeard }} />
  <SchemeHelp visitId={visitId} language={info} ui={pack.ui} draftLabel={pack.ui.draftBadge} infoFor={infoFor} />
  <BridgePanel visitId={visitId} role="patient" language={info} title={ui('talkingWithDoctor')} infoFor={infoFor}
    readOnly={!canRepeatBack}
    labels={{ speak: pack.ui.speak, stop: pack.ui.stop, listening: pack.ui.listening, micUnavailable: pack.ui.micUnavailable,
      notHeard: pack.ui.notHeard, typeHere: pack.ui.typeHere, send: pack.ui.send, draftBadge: pack.ui.draftBadge,
      doctorOwnWords: pack.ui.doctorOwnWords ?? 'the doctor’s own words, not translated' }} />
  </>;
}
