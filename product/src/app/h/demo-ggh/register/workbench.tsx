'use client';

// Patient registration on POST /api/registration/turn (contract §6). The server owns the form: field order,
// parsing, danger check and language switching. This screen shows, speaks and collects words only.
import { useCallback, useEffect, useRef, useState } from 'react';
import DemoBanner from '@/components/DemoBanner';
import LanguagePicker from '@/components/LanguagePicker';
import MicButton from '@/components/MicButton';
import { ApiError, fieldKeys, fill, register, registrationTurn, type FieldKey, type LanguageInfo, type TurnResponse } from '@/lib/client/api';
import { speak, stopSpeaking, unlockAudio } from '@/lib/client/speak';
import { useLanguage } from '@/lib/client/use-language';

type Phase = 'loading' | 'form' | 'readback' | 'choose-field' | 'emergency';

function phaseOf(turn: TurnResponse | null): Phase {
  if (!turn) return 'loading';
  if (turn.warning) return 'emergency';
  if (turn.readback) return 'readback';
  return 'form';
}

export default function RegistrationWorkbench() {
  const language = useLanguage();
  const { pack, info, code, setCode, infoFor } = language;
  const [turn, setTurn] = useState<TurnResponse | null>(null);
  const [choosingField, setChoosingField] = useState(false);
  const [correcting, setCorrecting] = useState<FieldKey | null>(null);
  const [words, setWords] = useState('');
  const [sttLanguage, setSttLanguage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A UI text key (shown in the current language) or a ready message.
  const [notice, setNotice] = useState<string | null>(null);
  const [voiceMissing, setVoiceMissing] = useState(false);
  const [switchedTo, setSwitchedTo] = useState<string | null>(null);
  const [openRow, setOpenRow] = useState<FieldKey | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const pending = useRef<{ key: string; actionId: string } | null>(null);
  const opened = useRef(false);
  const lastSpoken = useRef<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const ui = pack?.ui ?? {};
  const t = (key: string, values: Record<string, string | number> = {}) => fill(ui[key] ?? '', values);
  const label = (field: FieldKey) => ui[`fieldLabels.${field}`] ?? field;
  const phase: Phase = choosingField ? 'choose-field' : phaseOf(turn);

  const say = useCallback(async (text: string, target: LanguageInfo | null) => {
    if (!target) return;
    const result = await speak(text, target);
    if (result !== 'blocked') setVoiceMissing(result === 'text-only');
  }, []);

  /** Sends one turn. Resending the same words reuses the actionId, so a double tap or retry is safe. */
  const sendTurn = useCallback(async (exactText: string, options: { field?: FieldKey | null; language?: string } = {}) => {
    const target = options.language ?? code;
    if (!target) return null;
    const key = JSON.stringify([turn?.sessionId ?? null, target, exactText, options.field ?? null]);
    if (pending.current?.key !== key) pending.current = { key, actionId: crypto.randomUUID() };
    setBusy(true);
    try {
      const response = await registrationTurn({ sessionId: turn?.sessionId ?? null, language: target, exactText,
        field: options.field ?? null, sttLanguage: exactText ? sttLanguage : null, actionId: pending.current.actionId });
      pending.current = null;
      setTurn(response);
      if (response.language !== target) setCode(response.language);
      setSwitchedTo(response.switched ? response.language : null);
      return response;
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        // Session expired (30 minutes): open a fresh one. The filled fields are gone, so say so.
        pending.current = null;
        setNotice('sessionExpired');
        setTurn(null);
        opened.current = false;
      } else setNotice(error instanceof ApiError && error.status === 422 ? error.message : 'connectionError');
      return null;
    } finally { setBusy(false); }
  }, [code, setCode, sttLanguage, turn?.sessionId]);

  // Open a session (empty text) as soon as the language is known.
  useEffect(() => {
    if (!code || opened.current || turn) return;
    opened.current = true;
    void sendTurn('');
  }, [code, sendTurn, turn]);

  // Speak what the screen now asks, in the session language. Nothing plays before the first tap.
  useEffect(() => {
    if (!turn) return;
    const text = turn.warning?.message ?? turn.error ?? turn.readback?.spokenText ?? turn.nextQuestion?.text ?? null;
    if (!text || text === lastSpoken.current) return;
    lastSpoken.current = text;
    void say(text, infoFor(turn.language));
  }, [turn, infoFor, say]);

  useEffect(() => () => stopSpeaking(), []);

  async function submit() {
    unlockAudio();
    const exactText = words.trim();
    if (!exactText || busy) return;
    setNotice(null);
    lastSpoken.current = null;
    const response = await sendTurn(exactText, { field: correcting });
    if (response && !response.error) { setWords(''); setSttLanguage(null); setReviewing(false); setCorrecting(null); }
  }

  async function pickLanguage(next: string) {
    unlockAudio();
    setCode(next);
    setNotice(null);
    lastSpoken.current = null;
    if (turn) await sendTurn('', { language: next });
  }

  async function confirmRegistration() {
    if (!turn || busy) return;
    unlockAudio();
    setBusy(true);
    setNotice('gettingToken');
    const key = `register:${turn.sessionId}`;
    if (pending.current?.key !== key) pending.current = { key, actionId: crypto.randomUUID() };
    try {
      const receipt = await register({ sessionId: turn.sessionId, actionId: pending.current.actionId, syntheticAcknowledged: true });
      window.location.assign(`/token/${encodeURIComponent(receipt.encounterId)}`);
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : 'connectionError');
      setBusy(false);
    }
  }

  function startCorrection(field: FieldKey) {
    setChoosingField(false);
    setCorrecting(field);
    setWords('');
    setReviewing(false);
    setNotice(null);
    setTimeout(() => input.current?.focus(), 0);
  }

  if (language.error) return <section className="panel"><p role="alert">{language.error}</p></section>;
  if (!pack || !info) return <section className="panel" aria-busy="true"><p>Loading…</p></section>;

  const filledCount = turn ? fieldKeys.filter(field => turn.fields[field]).length : 0;
  const noticeText = notice ? ui[notice] ?? notice : null;
  const switchedInfo = switchedTo ? infoFor(switchedTo) : null;
  const showInput = turn !== null && (phase === 'form' || (phase !== 'choose-field' && correcting !== null));
  const prompt = correcting ? t('newWordsFor', { field: label(correcting) }) : turn?.nextQuestion?.text ?? '';
  const sessionInfo = turn ? infoFor(turn.language) : null;

  return <div className="register" lang={info.bcp47}>
    <DemoBanner reminder={ui.demoBanner} />
    <p className="lead">{ui.welcome}</p>
    <LanguagePicker languages={language.languages} value={code} onChange={next => void pickLanguage(next)}
      label={ui.chooseLanguage} draftLabel={ui.draftBadge} disabled={busy} />

    {switchedInfo && <div className="toast" role="status">{t('switchedTo', { language: switchedInfo.nativeName })}</div>}
    {voiceMissing && <p className="hint" role="note">{ui.voiceUnavailable}</p>}

    <div className="register-grid">
      <section className="panel question-panel" aria-labelledby="register-question" aria-busy={busy}>
        {phase === 'loading' && <p id="register-question">…</p>}

        {phase === 'emergency' && turn?.warning && correcting === null && <div className="emergency" role="alert">
          <h2 id="register-question">⚠ {ui.emergencyTitle}</h2>
          <p className="emergency-message">{turn.warning.message}</p>
          <div className="button-row">
            <button type="button" className="secondary-button" onClick={() => { unlockAudio(); void say(turn.warning!.message, sessionInfo); }}>🔊 {ui.hearAgain}</button>
            <button type="button" className="ghost-button" onClick={() => startCorrection('problem')}>{ui.changeSomething}: {label('problem')}</button>
          </div>
        </div>}

        {phase === 'readback' && turn?.readback && correcting === null && <div className="readback">
          <h2 id="register-question">{ui.readbackTitle}</h2>
          <p className="care-text">{turn.readback.text}</p>
          <button type="button" className="secondary-button" onClick={() => { unlockAudio(); void say(turn.readback!.spokenText, sessionInfo); }}>🔊 {ui.hearAgain}</button>
          <div className="button-row">
            <button type="button" onClick={() => void confirmRegistration()} disabled={busy}>{ui.yesCorrect}</button>
            <button type="button" className="ghost-button" onClick={() => setChoosingField(true)} disabled={busy}>{ui.changeSomething}</button>
          </div>
        </div>}

        {phase === 'choose-field' && <div>
          <h2 id="register-question">{ui.whichToChange}</h2>
          <div className="field-choices">{fieldKeys.map(field => <button key={field} type="button" className="secondary-button" onClick={() => startCorrection(field)}>{label(field)}</button>)}</div>
          <button type="button" className="ghost-button" onClick={() => setChoosingField(false)}>{ui.cancel}</button>
        </div>}

        {showInput && <div>
          <h2 id="register-question" className="question-text">{prompt}</h2>
          {!correcting && turn.nextQuestion && <button type="button" className="secondary-button" onClick={() => { unlockAudio(); void say(turn.nextQuestion!.text, sessionInfo); }}>🔊 {ui.hearAgain}</button>}
          {turn.error && <p className="turn-error" role="alert">{turn.error}</p>}
          <MicButton language={info} disabled={busy}
            labels={{ speak: ui.speak, stop: ui.stop, listening: ui.listening, micUnavailable: ui.micUnavailable, notHeard: ui.notHeard }}
            onTranscript={(text, heardLanguage) => { setWords(text); setSttLanguage(heardLanguage); setReviewing(true); setNotice(null); input.current?.focus(); }}
            onUnavailable={message => { setNotice(message); input.current?.focus(); }}
            onNotice={message => setNotice(message)} />
          <label htmlFor="registration-words" className="field-label">{ui.typeHere}</label>
          <textarea id="registration-words" ref={input} value={words} rows={3} maxLength={300}
            onChange={event => { setWords(event.target.value); setSttLanguage(null); }}
            onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void submit(); } }} />
          {reviewing && <p className="hint">{ui.reviewWords}</p>}
          <div className="button-row">
            <button type="button" onClick={() => void submit()} disabled={!words.trim() || busy}>{ui.send}</button>
            {correcting && <button type="button" className="ghost-button" onClick={() => { setCorrecting(null); setWords(''); }}>{ui.cancel}</button>}
          </div>
        </div>}

        {noticeText && <p className="notice" role="status">{noticeText}</p>}
      </section>

      <section className="panel form-panel" aria-label="Registration form">
        <div className="eyebrow">{t('filledCount', { filled: filledCount, total: fieldKeys.length })}</div>
        <ul className="form-rows">{fieldKeys.map(field => {
          const filled = turn?.fields[field];
          const fresh = turn?.filledThisTurn.includes(field) ?? false;
          const open = openRow === field && Boolean(filled);
          return <li key={field} className={`form-row${filled ? ' filled' : ''}${fresh ? ' fresh' : ''}`} data-field={field}>
            <button type="button" className="form-row-button" aria-expanded={open} disabled={!filled}
              onClick={() => setOpenRow(open ? null : field)}>
              <span className="form-row-label">{label(field)}</span>
              <span className="form-row-value">{filled ? filled.display ?? filled.value : ui.stillNeeded}</span>
            </button>
            {open && filled && <p className="from-words">{ui.fromYourWords}: “{filled.exactText}”</p>}
          </li>;
        })}</ul>
      </section>
    </div>
  </div>;
}
