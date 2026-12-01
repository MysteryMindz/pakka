'use client';

// Patient registration on POST /api/registration/turn (contract §6). The server owns the form: field order,
// parsing, danger check and language switching. This screen shows, speaks and collects words only.
import { useCallback, useEffect, useRef, useState } from 'react';
import AssistedIntake, { assistanceReady, type Assistance } from '@/components/AssistedIntake';
import ConsentCard from '@/components/ConsentCard';
import DemoBanner from '@/components/DemoBanner';
import KioskReceipt from '@/components/KioskReceipt';
import LanguagePicker from '@/components/LanguagePicker';
import MicButton from '@/components/MicButton';
import { ApiError, fieldKeys, fill, getConfig, register, registrationTurn, type AppConfig, type FieldKey, type LanguageInfo, type RegistrationReceipt, type TurnResponse } from '@/lib/client/api';
import { getConsent, me, type ConsentText, type SessionUser } from '@/lib/client/auth-api';
import { speak, stopSpeaking, unlockAudio, waitUntilSilent } from '@/lib/client/speak';
import AutoSend from '@/components/AutoSend';
import { useLanguage } from '@/lib/client/use-language';

// English defaults for consent and receipt text until every pack has these keys (requested from the backend).
const registerDefaults: Record<string, string> = {
  consentAgree: 'I agree', consentDecline: 'No, thank you', consentDraft: 'This consent text is not yet approved by the hospital.',
  consentDeclined: 'We cannot register you without your consent. Please go to the registration desk for help.',
  receiptSignIn: 'Your sign-in for Pakka', receiptId: 'ID', receiptPassword: 'Password',
  receiptWriteDown: 'Write these down or take a photo. Sign in on your phone to see your token and your care plan. You can change the password later.',
  receiptReturning: 'Sign in with your ID and your own password.',
  representativeMissing: 'Enter the name and relation of the person answering first.',
  receiptStaff: 'Give these details to the patient (or write them on the token slip). They sign in on their own phone later.',
  receiptClears: 'This screen clears in {seconds} seconds.', receiptDone: 'Done', receiptOpen: 'Open my visit', receiptReview: 'Staff will confirm the department and room.',
  tokenTitle: 'Your token',
  editField: 'Edit', submitForm: 'Submit', submitNeedsAll: 'Answer the {count} still needed, then submit.',
};

type ConsentState = 'loading' | 'show' | 'accepted' | 'declined' | 'not-required';

/** The answer box holds at most this much (the server takes 300 characters). */
const MAX_ANSWER = 300;

/** Adds newly heard words to words still waiting in the box, within the box's limit. */
function joinAnswer(current: string, heard: string): string {
  const before = current.trim();
  return (before ? `${before} ${heard.trim()}` : heard.trim()).slice(0, MAX_ANSWER);
}
const HANDS_FREE_KEY = 'pakka.handsFree';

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
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [consent, setConsent] = useState<ConsentText | null>(null);
  const [consentState, setConsentState] = useState<ConsentState>('loading');
  const [receipt, setReceipt] = useState<RegistrationReceipt | null>(null);
  // Staff-assisted registration: a desk, nurse or admin signed in on this device (I1). Kiosks have nobody signed in.
  const [helper, setHelper] = useState<SessionUser | null>(null);
  const [assistance, setAssistance] = useState<Assistance>({ answeredBy: 'patient' });
  // ?device=own (the QR poster flow): the patient's own phone, so they are signed in and nothing auto-clears.
  const [ownDevice] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('device') === 'own');
  // Hands-free (on unless switched off): Pakka listens after each question and sends after a countdown that can be stopped.
  const [handsFree, setHandsFree] = useState(() => {
    try { return typeof window === 'undefined' || window.localStorage.getItem(HANDS_FREE_KEY) !== 'off'; } catch { return true; }
  });
  const handsFreeRef = useRef(handsFree);
  useEffect(() => { handsFreeRef.current = handsFree; }, [handsFree]);
  const [armed, setArmed] = useState<number | null>(null);
  const [listenToken, setListenToken] = useState(0);
  // Listen by itself only while the patient is answering by voice; someone typing is never interrupted by the microphone.
  const answeringByVoice = useRef(false);
  // Hands-free listens only for the question on screen now, and never while recognised words wait to be sent.
  const currentTurn = useRef<TurnResponse | null>(null);
  const armedRef = useRef<number | null>(null);
  useEffect(() => { armedRef.current = armed; }, [armed]);
  const ui = pack?.ui ?? {};
  const t = (key: string, values: Record<string, string | number> = {}) => fill(ui[key] ?? registerDefaults[key] ?? '', values);
  const label = (field: FieldKey) => ui[`fieldLabels.${field}`] ?? field;
  const phase: Phase = choosingField ? 'choose-field' : phaseOf(turn);

  const say = useCallback(async (text: string, target: LanguageInfo | null) => {
    if (!target) return null;
    const result = await speak(text, target);
    if (result !== 'blocked' && result !== 'cancelled') setVoiceMissing(result === 'text-only');
    return result;
  }, []);

  /** Sends one turn. Resending the same words reuses the actionId, so a double tap or retry is safe. */
  const sendTurn = useCallback(async (exactText: string, options: { field?: FieldKey | null; language?: string } = {}) => {
    const target = options.language ?? code;
    if (!target) return null;
    const key = JSON.stringify([turn?.sessionId ?? null, target, exactText, options.field ?? null]);
    if (pending.current?.key !== key) pending.current = { key, actionId: crypto.randomUUID() };
    setBusy(true);
    try {
      const opening = !turn?.sessionId && !exactText;
      const response = await registrationTurn({ sessionId: turn?.sessionId ?? null, language: target, exactText,
        field: options.field ?? null, sttLanguage: exactText ? sttLanguage : null, actionId: pending.current.actionId,
        ...(opening && consent && consentState === 'accepted' ? { consent: { version: consent.version, language: consent.language, accepted: true as const } } : {}),
        ...(opening && helper && assistance.answeredBy === 'representative' ? { assistance: { ...assistance, representative: { ...assistance.representative, name: assistance.representative.name.trim() } } } : {}) });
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
  }, [assistance, code, consent, consentState, helper, setCode, sttLanguage, turn?.sessionId]);

  useEffect(() => { getConfig().then(setConfig).catch(() => setConfig(null)); }, []);
  useEffect(() => { me().then(({ user }) => { if (['desk', 'nurse', 'admin'].includes(user.role)) setHelper(user); }).catch(() => undefined); }, []);

  // Consent first (auth contract A7), in the chosen language, until the patient accepts it.
  useEffect(() => {
    if (!code || consentState === 'accepted' || consentState === 'not-required' || turn) return;
    let live = true;
    getConsent(code).then(text => { if (live) { setConsent(text); setConsentState(current => current === 'declined' ? current : 'show'); } })
      .catch(error => {
        if (!live) return;
        // A server without the consent endpoint (404) does not require it; anything else blocks registration.
        if (error instanceof ApiError && error.status === 404) setConsentState('not-required');
        else setNotice('connectionError');
      });
    return () => { live = false; };
  }, [code, consentState, turn]);

  // Open a session (empty text) once consent is given and the language is known.
  useEffect(() => {
    if (!code || opened.current || turn || (consentState !== 'accepted' && consentState !== 'not-required')) return;
    opened.current = true;
    void sendTurn('');
  }, [code, consentState, sendTurn, turn]);

  // Speak what the screen now asks, in the session language. Nothing plays before the first tap.
  useEffect(() => {
    if (!turn) return;
    currentTurn.current = turn;
    const text = turn.warning?.message ?? turn.error ?? turn.readback?.spokenText ?? turn.nextQuestion?.text ?? null;
    if (!text || text === lastSpoken.current) return;
    lastSpoken.current = text;
    const asking = Boolean(turn.nextQuestion && !turn.warning && !turn.readback);
    void say(text, infoFor(turn.language)).then(async result => {
      // Hands-free: once Pakka has finished reading the question, listen for the answer without a tap.
      // Before the first tap the browser blocks sound and the microphone, so the patient starts with one tap.
      if (!asking || !handsFreeRef.current || !answeringByVoice.current || result === 'blocked' || result === 'cancelled' || result === null) return;
      await waitUntilSilent();
      if (currentTurn.current !== turn || armedRef.current !== null) return;
      setListenToken(value => value + 1);
    });
  }, [turn, infoFor, say]);

  useEffect(() => () => stopSpeaking(), []);

  async function submit() {
    unlockAudio();
    setArmed(null);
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
      // syntheticAcknowledged only in synthetic data mode (auth contract A0).
      const synthetic = config?.dataMode !== 'real';
      const result = await register({ sessionId: turn.sessionId, actionId: pending.current.actionId,
        ...(synthetic ? { syntheticAcknowledged: true as const } : {}), ...(ownDevice && !helper ? { signIn: true as const } : {}) });
      pending.current = null;
      if (result.patientAccount) { setReceipt(result); setBusy(false); setNotice(null); }
      else window.location.assign(`/token/${encodeURIComponent(result.encounterId)}`); // server without patient accounts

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

  // A fresh page clears the receipt, the sign-in details and every answer: the next person starts clean.
  if (receipt) return <KioskReceipt receipt={receipt} ui={t} ownDevice={ownDevice && receipt.signedIn !== false} staffDevice={Boolean(helper)}
    onDone={() => ownDevice && receipt.signedIn === true ? window.location.assign(`/patient/${encodeURIComponent(receipt.encounterId)}`) : window.location.reload()} />;

  if (consentState === 'loading' || ((consentState === 'show' || consentState === 'declined') && consent)) {
    return <div className="register" lang={info.bcp47}>
      <DemoBanner reminder={ui.demoBanner} />
      <p className="lead">{ui.welcome}</p>
      <LanguagePicker languages={language.languages} value={code} onChange={next => void pickLanguage(next)}
        label={ui.chooseLanguage} draftLabel={ui.draftBadge} />
      {helper && <AssistedIntake value={assistance} onChange={setAssistance} ui={ui} helper={helper.name} />}
      {consent && consentState !== 'loading'
        ? <ConsentCard consent={consent} language={info} ui={key => t(key)} draftLabel={ui.draftBadge} busy={busy}
          declined={consentState === 'declined'} onAccept={() => { if (assistanceReady(assistance)) setConsentState('accepted'); else setNotice('representativeMissing'); }} onDecline={() => setConsentState('declined')} />
        : <p aria-busy="true">…</p>}
      {notice && <p className="notice" role="status">{ui[notice] ?? notice}</p>}
    </div>;
  }

  const filledCount = turn ? fieldKeys.filter(field => turn.fields[field]).length : 0;
  const noticeText = notice ? ui[notice] ?? notice : null;
  const switchedInfo = switchedTo ? infoFor(switchedTo) : null;
  const showInput = turn !== null && (phase === 'form' || (phase !== 'choose-field' && correcting !== null));
  const prompt = correcting ? t('newWordsFor', { field: label(correcting) }) : turn?.nextQuestion?.text ?? '';
  const sessionInfo = turn ? infoFor(turn.language) : null;
  // Submit once every field is filled (the server's read-back exists), with no danger warning or edit in progress.
  const canSubmit = Boolean(turn?.readback && !turn.warning) && correcting === null && !busy;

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
            <button type="button" className="accent-button" onClick={() => void confirmRegistration()} disabled={busy}>{ui.yesCorrect}</button>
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
          <MicButton language={info} disabled={busy} listenToken={correcting ? undefined : listenToken}
            labels={{ speak: ui.speak, stop: ui.stop, listening: ui.listening, micUnavailable: ui.micUnavailable, notHeard: ui.notHeard }}
            // Speaking again while words wait to be sent: hold them, so the rest of the answer joins them.
            onListening={() => setArmed(null)}
            onTranscript={(text, heardLanguage) => {
              answeringByVoice.current = true;
              // Words not yet sent (cut off, or not understood) are kept: the new words add to them, never replace them.
              setWords(current => joinAnswer(current, text));
              setSttLanguage(heardLanguage); setReviewing(true); setNotice(null);
              if (handsFreeRef.current) setArmed(Date.now()); else input.current?.focus();
            }}
            onUnavailable={message => { setNotice(message); input.current?.focus(); }}
            onNotice={message => setNotice(message)} />
          <label className="hands-free">
            <input type="checkbox" checked={handsFree} onChange={event => {
              const on = event.target.checked;
              setHandsFree(on);
              if (!on) setArmed(null);
              try { window.localStorage.setItem(HANDS_FREE_KEY, on ? 'on' : 'off'); } catch { /* private mode */ }
            }} /> {t('handsFree')}
          </label>
          <label htmlFor="registration-words" className="field-label">{ui.typeHere}</label>
          <textarea id="registration-words" ref={input} value={words} rows={3} maxLength={MAX_ANSWER}
            onChange={event => { answeringByVoice.current = false; setWords(event.target.value); setSttLanguage(null); setArmed(null); }}
            onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void submit(); } }} />
          {reviewing && <p className="hint">{ui.reviewWords}</p>}
          <AutoSend armed={armed} onSend={() => void submit()} onStop={() => { setArmed(null); input.current?.focus(); }}
            sendingIn={t('sendingIn')} stopLabel={t('stopToEdit')} />
          <div className="button-row">
            <button type="button" className="accent-button" onClick={() => void submit()} disabled={!words.trim() || busy}>{ui.send}</button>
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
          const editing = correcting === field;
          return <li key={field} className={`form-row${filled ? ' filled' : ''}${fresh ? ' fresh' : ''}${editing ? ' editing' : ''}`} data-field={field}>
            <div className="form-row-line">
              <button type="button" className="form-row-button" aria-expanded={open} disabled={!filled}
                onClick={() => setOpenRow(open ? null : field)}>
                <span className="form-row-label">{label(field)}</span>
                <span className="form-row-value">{filled ? filled.display ?? filled.value : ui.stillNeeded}</span>
              </button>
              {/* Any answer can be changed at any point: the server takes words for just this field. */}
              {filled && <button type="button" className="form-row-edit" disabled={busy || editing}
                aria-label={`${t('editField')}: ${label(field)}`} onClick={() => startCorrection(field)}>✎ {t('editField')}</button>}
            </div>
            {open && filled && <p className="from-words">{ui.fromYourWords}: “{filled.exactText}”</p>}
          </li>;
        })}</ul>
        <div className="form-submit">
          <button type="button" className="accent-button" onClick={() => void confirmRegistration()}
            disabled={!canSubmit}>{t('submitForm')}</button>
          {!turn?.readback && turn && <p className="hint">{t('submitNeedsAll', { count: fieldKeys.length - filledCount })}</p>}
        </div>
      </section>
    </div>
  </div>;
}
