'use client';

// A patient form filled by voice (or typing), one section at a time. Pakka asks the section's question, shows what it
// heard with the words it came from, asks again for anything it was unsure of, and saves a section only when the
// patient says it is right. Then a read-back of everything, then spoken consent with the exact words.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MicButton from '@/components/MicButton';
import { useStaffUser } from '@/components/StaffGate';
import { displayValue, notKnownLabel, relationshipLabels, relationships } from '@/domain/form-extract';
import type { FieldProposal } from '@/domain/form-extract';
import { formT, formTextDraft, type FormTextKey } from '@/domain/form-text';
import type { FormAnswer, FormField, FormSection, FormTemplate } from '@/domain/forms';
import { isLanguageCode, type LanguageCode } from '@/domain/languages';
import { ApiError } from '@/lib/client/api';
import { formAction, formTurn, getForm, type FormView } from '@/lib/client/form-api';
import { speak, stopSpeaking, unlockAudio, waitUntilSilent } from '@/lib/client/speak';
import { useLanguage } from '@/lib/client/use-language';
import styles from './voice-form.module.css';

type Screen = 'start' | 'section' | 'readback' | 'consent' | 'done';
interface Draft {
  status: FieldProposal['status'];
  value: string | null;
  sourceWords: string;
  exactText: string;
  context: string | null;
  candidate: string | null;
  language: LanguageCode;
  source: FormAnswer['source'];
}
interface Ask { fieldId: string | null; candidate: string | null; context: string | null }

const HANDS_FREE_KEY = 'pakka.handsFree';
const newActionId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

function fromAnswer(answer: FormAnswer): Draft {
  return { status: answer.status === 'answered' ? 'heard' : 'not_known', value: answer.value, sourceWords: answer.sourceWords,
    exactText: answer.exactText, context: answer.context, candidate: null, language: answer.language, source: answer.source };
}

function toAnswer(draft: Draft): FormAnswer {
  return { status: draft.status === 'not_known' ? 'not_known' : 'answered', value: draft.status === 'not_known' ? null : draft.value,
    exactText: draft.exactText, sourceWords: draft.sourceWords, context: draft.context, language: draft.language, source: draft.source };
}

const complete = (draft: Draft | undefined) => Boolean(draft && (draft.status === 'not_known' || (draft.status === 'heard' && draft.value)));

function nextAsk(section: FormSection, drafts: Record<string, Draft>, sectionAsked: boolean): Ask | null {
  const pending = section.fields.find(field => !complete(drafts[field.id]));
  if (!pending) return null;
  if (!sectionAsked && section.fields.every(field => !drafts[field.id])) return { fieldId: null, candidate: null, context: null };
  const draft = drafts[pending.id];
  return { fieldId: pending.id, candidate: draft?.status === 'unsure' ? draft.candidate : null, context: draft?.status === 'unsure' ? draft.exactText : null };
}

function shown(field: FormField, draft: Draft, language: LanguageCode): string {
  if (draft.status === 'not_known') return notKnownLabel[language];
  return draft.value ? displayValue(field.kind, draft.value, language) : '';
}

export default function VoiceForm({ template, visitId }: { template: FormTemplate; visitId: string }) {
  const user = useStaffUser();
  const staff = Boolean(user && user.role !== 'patient');
  const { languages, code, info, setCode } = useLanguage();
  const language: LanguageCode = isLanguageCode(code) ? code : 'en';
  const t = useCallback((key: FormTextKey, values?: Record<string, string | number>) => formT(language, key, values), [language]);

  const [view, setView] = useState<FormView | null>(null);
  const [screen, setScreen] = useState<Screen>('start');
  const [sectionIndex, setSectionIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [sectionAsked, setSectionAsked] = useState(false);
  const [lastSaid, setLastSaid] = useState('');
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [warning, setWarning] = useState('');
  const [help, setHelp] = useState<{ text: string; draft: boolean } | null>(null);
  const [voiceOn, setVoiceOn] = useState(false);
  // Hands-free (shared with registration): Pakka listens after reading each question, no tap needed.
  const [handsFree, setHandsFree] = useState(() => {
    try { return typeof window === 'undefined' || window.localStorage.getItem(HANDS_FREE_KEY) !== 'off'; } catch { return true; }
  });
  const [listenToken, setListenToken] = useState(0);
  // Consent
  const [consentWords, setConsentWords] = useState('');
  const [consentDecision, setConsentDecision] = useState<'agreed' | 'declined' | 'unsure' | null>(null);
  const [consentTyped, setConsentTyped] = useState('');
  const [consenter, setConsenter] = useState<'patient' | 'representative'>('patient');
  const [repName, setRepName] = useState('');
  const [repRelation, setRepRelation] = useState('');
  const [interpreter, setInterpreter] = useState('');
  const [witnessed, setWitnessed] = useState(false);
  const [askFirst, setAskFirst] = useState(false);
  const typedInput = useRef<HTMLInputElement | null>(null);

  const section = template.sections[sectionIndex];
  const revision = view?.record?.revision ?? 0;

  const load = useCallback(async (initial = false) => {
    const next = await getForm(visitId, template.id);
    setView(next);
    if (initial) {
      const record = next.record;
      if (record?.consent) setScreen('done');
      else if (record?.reviewedAt && template.consent) setScreen('consent');
    }
    return next;
  }, [template, visitId]);

  useEffect(() => { void load(true).catch(() => setNotice(formT('en', 'saveFailed'))); }, [load]);

  function openSection(index: number, mode: 'voice' | 'type', current: FormView | null = view) {
    const target = template.sections[index];
    const saved = current?.record?.answers ?? {};
    const next: Record<string, Draft> = {};
    for (const field of target.fields) {
      const answer = saved[field.id] ?? (target.prefill ? current?.prefill[field.id] : undefined);
      if (answer) next[field.id] = fromAnswer(answer);
    }
    setSectionIndex(index);
    setDrafts(next);
    setSectionAsked(false);
    setLastSaid('');
    setTyping(mode === 'type');
    setTyped(Object.fromEntries(Object.entries(next).filter(([, draft]) => draft.status === 'heard' && draft.value).map(([id, draft]) => [id, draft.value!])));
    setNotice('');
    setWarning('');
    setScreen('section');
  }

  function begin(mode: 'voice' | 'type') {
    unlockAudio();
    setVoiceOn(mode === 'voice');
    const confirmed = view?.record?.confirmedSections ?? [];
    const index = template.sections.findIndex(item => !confirmed.includes(item.id));
    if (index < 0) { setScreen('readback'); return; }
    openSection(index, mode);
  }

  const ask = screen === 'section' && section ? nextAsk(section, drafts, sectionAsked) : null;
  const askField = ask?.fieldId ? section.fields.find(field => field.id === ask.fieldId) ?? null : null;
  const question = !section ? '' : !ask ? '' : !askField ? section.prompt[language]
    : ask.candidate && askField.confirmQuestion ? askField.confirmQuestion[language].replace('{candidate}', ask.candidate) : askField.question[language];
  const askingAgain = Boolean(askField && drafts[askField.id]?.status === 'unsure');
  // Once every answer is in, the section's question stays on screen for context (it is not read out again).
  const shownQuestion = question || (section ? section.prompt[language] : '');

  // Pakka reads each new question aloud once speaking has started.
  // Hands-free: when it has finished, it listens for the answer by itself.
  useEffect(() => {
    if (!voiceOn || typing || !question || !info) return;
    let live = true;
    void speak(question, info).then(async result => {
      if (!live || !handsFree || result === 'blocked' || result === 'cancelled') return;
      await waitUntilSilent();
      if (live) setListenToken(value => value + 1);
    });
    return () => { live = false; stopSpeaking(); };
  }, [question, voiceOn, typing, info, handsFree]);

  function failed(error: unknown) {
    if (error instanceof ApiError && error.status === 409) { setNotice(t('conflict')); void load(); return; }
    setNotice(error instanceof ApiError && error.status === 422 ? error.message : t('saveFailed'));
  }

  function apply(proposals: FieldProposal[], text: string, source: Draft['source'], current: Ask | null) {
    setDrafts(previous => {
      const next = { ...previous };
      for (const proposal of proposals) {
        const targeted = current?.fieldId === proposal.fieldId;
        const existing = next[proposal.fieldId];
        // An answer to the whole section never overwrites an answer already given.
        if (!targeted && complete(existing)) continue;
        next[proposal.fieldId] = {
          status: proposal.status, value: proposal.value, sourceWords: proposal.sourceWords, exactText: text,
          context: targeted && current?.context ? current.context : null,
          candidate: proposal.status === 'unsure' ? proposal.candidate ?? (targeted ? current?.candidate ?? null : null) : null,
          language, source,
        };
      }
      return next;
    });
  }

  async function answer(text: string, source: Draft['source'] = 'voice') {
    if (!section || !text.trim()) return;
    const current = ask;
    setBusy(true); setNotice(''); setWarning('');
    try {
      const result = await formTurn(visitId, template.id, { sectionId: section.id, fieldId: current?.fieldId ?? null, candidate: current?.candidate ?? null,
        language, exactText: text, actionId: newActionId() });
      if (result.warning) { setWarning(result.warning.message); return; }
      if (result.help) {
        // An explanation, not an answer: read it out, then ask the same question again.
        setHelp(result.help);
        if (info) void speak(result.help.text, info).then(async spoken => {
          if (spoken === 'blocked' || spoken === 'cancelled') return;
          await waitUntilSilent();
          if (handsFree && question) { await speak(question, info); await waitUntilSilent(); setListenToken(value => value + 1); }
        });
        return;
      }
      setHelp(null);
      setLastSaid(text);
      setSectionAsked(true);
      apply(result.proposals ?? [], text, source, current);
    } catch (error) { failed(error); } finally { setBusy(false); }
  }

  function dontKnow(field: FormField) {
    setDrafts(previous => ({ ...previous, [field.id]: { status: 'not_known', value: null, sourceWords: t('dontKnow'), exactText: t('dontKnow'),
      context: null, candidate: null, language, source: 'typed' } }));
    setSectionAsked(true);
  }

  async function applyTyped() {
    if (!section) return;
    setBusy(true); setNotice('');
    try {
      for (const field of section.fields) {
        const text = (typed[field.id] ?? '').trim();
        const existing = drafts[field.id];
        if (!text || (existing?.status === 'heard' && existing.value === text && existing.source !== 'voice')) continue;
        const words = field.kind === 'sex' || field.kind === 'relationship' || field.kind === 'yes_no' ? displayValue(field.kind, text, language) : text;
        const result = await formTurn(visitId, template.id, { sectionId: section.id, fieldId: field.id, candidate: null, language, exactText: words, actionId: newActionId() });
        if (result.warning) { setWarning(result.warning.message); return; }
        apply(result.proposals ?? [], words, 'typed', { fieldId: field.id, candidate: null, context: null });
      }
      setSectionAsked(true);
    } catch (error) { failed(error); } finally { setBusy(false); }
  }

  function restartSection() {
    if (!section) return;
    setDrafts(previous => Object.fromEntries(Object.entries(previous).filter(([, draft]) => draft.source === 'registration')));
    setSectionAsked(false);
    setLastSaid('');
  }

  function changeField(field: FormField) {
    setDrafts(previous => { const next = { ...previous }; delete next[field.id]; return next; });
    setSectionAsked(true);
    if (typing) typedInput.current?.focus();
  }

  async function saveSection() {
    if (!section || !view) return;
    setBusy(true); setNotice('');
    try {
      const answers = Object.fromEntries(section.fields.map(field => [field.id, toAnswer(drafts[field.id])]));
      const next = await formAction(visitId, template.id, { action: 'save_section', expectedRevision: revision, sectionId: section.id, answers });
      setView(next);
      const index = template.sections.findIndex(item => !next.record?.confirmedSections.includes(item.id));
      if (index < 0) { setScreen('readback'); return; }
      openSection(index, typing ? 'type' : 'voice', next);
    } catch (error) { failed(error); } finally { setBusy(false); }
  }

  const readbackLines = useMemo(() => template.sections.map(item => ({
    section: item,
    lines: item.fields.map(field => {
      const saved = view?.record?.answers[field.id];
      return { field, text: saved ? shown(field, fromAnswer(saved), language) : '' };
    }),
  })), [template, view, language]);

  async function confirmAll() {
    setBusy(true); setNotice('');
    try {
      const next = await formAction(visitId, template.id, { action: 'reviewed', expectedRevision: revision });
      setView(next);
      setScreen(template.consent ? 'consent' : 'done');
    } catch (error) { failed(error); } finally { setBusy(false); }
  }

  async function consentAnswer(text: string) {
    if (!text.trim()) return;
    setBusy(true); setNotice(''); setWarning(''); setAskFirst(false);
    try {
      const result = await formTurn(visitId, template.id, { consent: true, language, exactText: text, actionId: newActionId() });
      if (result.warning) { setWarning(result.warning.message); return; }
      setConsentWords(text);
      setConsentDecision(result.consent ?? 'unsure');
    } catch (error) { failed(error); } finally { setBusy(false); }
  }

  async function saveConsent() {
    setBusy(true); setNotice('');
    try {
      const next = await formAction(visitId, template.id, { action: 'consent', expectedRevision: revision, words: consentWords, language, consenter,
        representative: consenter === 'representative' ? { name: repName, relationship: repRelation } : undefined,
        interpreter: interpreter || undefined, witnessed: staff && witnessed });
      setView(next);
      setScreen('done');
    } catch (error) { failed(error); } finally { setBusy(false); }
  }

  const micLabels = { speak: t('answerByVoice'), stop: '■', listening: '…', micUnavailable: t('typeInstead'), notHeard: t('sayAgain') };
  const languagePills = <div role="group" aria-label="Language" className={styles.languages}>
    {languages.map(item => <button key={item.code} type="button" aria-pressed={item.code === language} onClick={() => setCode(item.code)}>{item.nativeName}</button>)}
  </div>;
  const draftNote = formTextDraft[language] ? <span className={styles.draft}>{t('draft')}</span> : null;
  const banner = <>
    {staff && <p className={styles.helping} role="note">{t('helping')}</p>}
    {warning && <div className={styles.warning} role="alert">{warning}</div>}
    {help && <div className={styles.help} role="status"><span aria-hidden="true">💡</span><p>{help.text}{help.draft && <span className="draft-badge">draft</span>}</p>
      <button type="button" aria-label="Close" onClick={() => setHelp(null)}>×</button></div>}
    {notice && <p className={styles.notice} role="status">{notice}</p>}
  </>;

  if (!view) return <div className={styles.phone}><p className={styles.body}>…</p></div>;

  if (screen === 'start') {
    const confirmed = view.record?.confirmedSections ?? [];
    return <div className={styles.phone} data-testid="voice-form">
      <div className={styles.body}>
        {languagePills}
        {banner}
        <div>
          <p className={styles.eyebrow}>{template.eyebrow[language]} {draftNote}</p>
          <h1 className={styles.title}>{template.title[language]}</h1>
          <p className={styles.lead}>{t('intro')}</p>
        </div>
        <ol className={styles.sections}>
          {template.sections.map((item, index) => <li key={item.id}>
            <span><strong>{index + 1} · {item.title[language]}</strong><br />
              <small>{item.prefill && item.fields.every(field => view.prefill[field.id]) ? t('fromRegistration') : item.summary[language]}</small></span>
            {confirmed.includes(item.id) ? <span className={styles.doneTag}>{t('doneTag')}</span>
              : <small>{t('questions', { n: item.fields.length })}</small>}
          </li>)}
        </ol>
        <p className={styles.small}>{t('synthetic')}</p>
      </div>
      <div className={styles.footer}>
        <button type="button" className={`accent-button ${styles.primary}`} onClick={() => begin('voice')}>🎤 {t('startSpeaking')}</button>
        <button type="button" className={styles.secondary} onClick={() => begin('type')}>{t('rather')}</button>
        <p className={styles.small}>{t('duration', { n: template.minutes })}</p>
      </div>
    </div>;
  }

  if (screen === 'section' && section) {
    const ready = section.fields.every(field => complete(drafts[field.id]));
    return <div className={styles.phone} data-testid="voice-form">
      <header className={styles.progressHeader}>
        <div><span>{t('sectionOf', { n: sectionIndex + 1, total: template.sections.length, title: section.title[language] })}</span>
          <select aria-label="Language" value={language} onChange={event => setCode(event.target.value as LanguageCode)}>
            {languages.map(item => <option key={item.code} value={item.code}>{item.nativeName}</option>)}
          </select></div>
        <div className={styles.bars} aria-hidden="true">{template.sections.map((item, index) =>
          <span key={item.id} className={index <= sectionIndex ? styles.barOn : undefined} />)}</div>
      </header>
      <div className={styles.body}>
        {banner}
        {shownQuestion && !typing && <div>
          <p className={styles.eyebrowSmall}>{askingAgain ? t('pakkaAsksAgain') : t('pakkaAsks')} {draftNote}</p>
          <h1 className={styles.question} data-testid="form-question">{shownQuestion}</h1>
          {info && <button type="button" className={styles.linkButton} onClick={() => { unlockAudio(); void speak(shownQuestion, info); }}>🔊 {t('readAloud')}</button>}
        </div>}
        {lastSaid && !typing && <div className={styles.card}>
          <p className={styles.cardLabel}>{t('youSaid')}</p>
          <p className={styles.said} data-testid="form-you-said">“{lastSaid}”</p>
        </div>}
        <div className={styles.fields}>
          {section.fields.map(field => {
            const draft = drafts[field.id];
            const value = draft ? shown(field, draft, language) : '';
            const doubt = draft?.status === 'unsure';
            return <div key={field.id} className={doubt ? styles.fieldUnsure : styles.field} data-testid={`form-field-${field.id}`}>
              <div className={styles.fieldTop}>
                <span>{field.label[language]}</span>
                {draft && <span className={doubt ? styles.tagUnsure : draft.status === 'not_known' ? styles.tagUnknown : styles.tagHeard}>
                  {doubt ? t('notSure') : draft.status === 'not_known' ? t('notKnown') : t('heard')}</span>}
              </div>
              {typing ? <TypedInput field={field} language={language} value={typed[field.id] ?? ''} placeholder={t('typeHere')} chooseLabel={t('choose')}
                inputRef={askField?.id === field.id ? typedInput : undefined}
                onChange={text => setTyped(previous => ({ ...previous, [field.id]: text }))} />
                : doubt ? <>
                  <p className={styles.empty}>{t('leftEmpty')}</p>
                  <p className={styles.source}>{t('saidDoubt', { words: draft.sourceWords })}</p>
                </> : value ? <>
                  <p className={styles.value}>{value}</p>
                  {draft.source !== 'registration' && draft.status === 'heard' && <p className={styles.source}>{t('from', { words: draft.sourceWords })}</p>}
                  {draft.source === 'registration' && <p className={styles.source}>{t('fromRegistration')}</p>}
                </> : <p className={styles.empty}>{t('notAnswered')}</p>}
              {field.note && <p className={styles.source}>{field.note[language]}</p>}
              {draft && !doubt && !typing && <button type="button" className={styles.linkButton} onClick={() => changeField(field)}>{t('change')} <span className="visually-hidden">{field.label[language]}</span></button>}
            </div>;
          })}
        </div>
      </div>
      <div className={styles.footer}>
        {typing ? <>
          <button type="button" className={ready ? styles.secondary : `accent-button ${styles.primary}`} disabled={busy} onClick={() => void applyTyped()}>{t('useTyped')}</button>
          {ready && <button type="button" className={`accent-button ${styles.primary}`} disabled={busy} onClick={() => void saveSection()}>{t('thatsRight')}</button>}
          <button type="button" className={styles.secondary} onClick={() => { unlockAudio(); setVoiceOn(true); setTyping(false); }}>🎤 {t('speakInstead')}</button>
        </> : ready ? <>
          <button type="button" className={`accent-button ${styles.primary}`} disabled={busy} onClick={() => void saveSection()}>{t('thatsRight')}</button>
          <div className={styles.row}>
            <button type="button" className={styles.secondary} onClick={restartSection}>{t('sayAgain')}</button>
            <button type="button" className={styles.secondary} onClick={() => setTyping(true)}>{t('typeInstead')}</button>
          </div>
        </> : <>
          {info && <div className={styles.mic}>
            <MicButton language={info} labels={micLabels} disabled={busy} listenToken={listenToken}
              onTranscript={text => void answer(text, 'voice')}
              onUnavailable={message => { setNotice(message); setTyping(true); }}
              onNotice={message => setNotice(message)} />
          </div>}
          <div className={styles.row}>
            <button type="button" className={styles.secondary} onClick={() => setTyping(true)}>{t('typeInstead')}</button>
            {askField?.allowUnknown && <button type="button" className={styles.secondary} onClick={() => dontKnow(askField)}>{t('dontKnow')}</button>}
          </div>
          {askField?.allowUnknown && <p className={styles.small}>{t('dontKnowNote')}</p>}
          <label className={styles.handsFree}><input type="checkbox" checked={handsFree} onChange={event => {
            setHandsFree(event.target.checked);
            try { window.localStorage.setItem(HANDS_FREE_KEY, event.target.checked ? 'on' : 'off'); } catch { /* private mode */ }
          }} /> {t('handsFree')}</label>
        </>}
      </div>
    </div>;
  }

  if (screen === 'readback') {
    const spoken = readbackLines.map(item => `${item.section.title[language]}: ${item.lines.map(line => `${line.field.label[language]} ${line.text}`).join(', ')}`).join('. ');
    return <div className={styles.phone} data-testid="voice-form">
      <header className={styles.plainHeader}>
        <p className={styles.eyebrowSmall}>{t('checkTitle')} {draftNote}</p>
        <h1 className={styles.titleSmall}>{t('checkQuestion')}</h1>
      </header>
      <div className={styles.body}>
        {banner}
        {info && <button type="button" className={styles.readButton} onClick={() => { unlockAudio(); void speak(spoken, info); }}>🔊 {t('readItOut')}</button>}
        {readbackLines.map(({ section: item, lines }) => {
          const index = template.sections.indexOf(item);
          return <section key={item.id} aria-label={item.title[language]} className={styles.card} data-testid={`readback-${item.id}`}>
            <div className={styles.fieldTop}><strong>{item.title[language]}</strong>
              <button type="button" className={styles.linkButton} onClick={() => openSection(index, typing ? 'type' : 'voice')}>{t('change')} <span className="visually-hidden">{item.title[language]}</span></button></div>
            <dl className={styles.readback}>{lines.map(line => <div key={line.field.id}><dt>{line.field.label[language]}</dt><dd>{line.text}</dd></div>)}</dl>
          </section>;
        })}
        <p className={styles.small}>{t('synthetic')}</p>
      </div>
      <div className={styles.footer}>
        <button type="button" className={`accent-button ${styles.primary}`} disabled={busy} onClick={() => void confirmAll()}>{t('allCorrect')}</button>
        <button type="button" className={styles.secondary} onClick={() => setScreen('start')}>{t('somethingWrong')}</button>
      </div>
    </div>;
  }

  if (screen === 'consent' && template.consent) {
    const repReady = consenter === 'patient' || (repName.trim().length >= 2 && repRelation);
    const canSave = (consentDecision === 'agreed' || consentDecision === 'declined') && repReady && !busy;
    const translation = view.record?.consent?.machineTranslation;
    return <div className={styles.phone} data-testid="voice-form">
      <header className={styles.progressHeader}>
        <div><span>{t('sectionOf', { n: template.sections.length, total: template.sections.length, title: template.sections.at(-1)!.title[language] })}</span><span>{draftNote}</span></div>
        <div className={styles.bars} aria-hidden="true">{template.sections.map(item => <span key={item.id} className={styles.barOn} />)}</div>
      </header>
      <div className={styles.body}>
        {banner}
        <div>
          <p className={styles.eyebrowSmall}>{t('consentReads')}</p>
          <h1 className={styles.consentQuestion} data-testid="consent-question">{template.consent.question[language]}</h1>
          {info && <button type="button" className={styles.linkButton} onClick={() => { unlockAudio(); void speak(template.consent!.question[language], info); }}>🔊 {t('readAloud')}</button>}
        </div>
        {consentWords && <div className={styles.card} data-testid="consent-words">
          <p className={styles.cardLabel}>{t('exactWords')}</p>
          <p lang={info?.bcp47} className={styles.said}>“{consentWords}”</p>
          {translation && <p className={styles.source}>{t('machine', { text: translation })}</p>}
          <p className={consentDecision === 'unsure' ? styles.unsureText : styles.source} role="status">
            {consentDecision === 'agreed' ? t('saidYes') : consentDecision === 'declined' ? t('saidNo') : t('consentUnsure')}</p>
        </div>}
        {askFirst && <p className={styles.notice} role="status">{t('askFirstNote')}</p>}
        <fieldset className={styles.card}>
          <legend className={styles.cardLabel}>{t('whoConsents')}</legend>
          <label className={styles.choice}><input type="radio" name="consenter" checked={consenter === 'patient'} onChange={() => setConsenter('patient')} /> {t('thePatient')}</label>
          <label className={styles.choice}><input type="radio" name="consenter" checked={consenter === 'representative'} onChange={() => setConsenter('representative')} /> {t('representative')}</label>
          {consenter === 'representative' ? <div className={styles.rep}>
            <label>{t('repName')}<input value={repName} maxLength={80} onChange={event => setRepName(event.target.value)} /></label>
            <label>{t('repRelation')}<select value={repRelation} onChange={event => setRepRelation(event.target.value)}>
              <option value="">{t('choose')}</option>
              {relationships.map(item => <option key={item} value={item}>{relationshipLabels[item][language]}</option>)}
            </select></label>
          </div> : <p className={styles.source}>{t('representativeNote')}</p>}
          <label className={styles.rep}>{t('interpreter')}<input value={interpreter} maxLength={80} onChange={event => setInterpreter(event.target.value)} /></label>
        </fieldset>
        <div className={styles.card}>
          <p className={styles.cardLabel}>{t('witness')}</p>
          {staff ? <label className={styles.choice}><input type="checkbox" checked={witnessed} onChange={event => setWitnessed(event.target.checked)} /> {t('witnessStaff')} ({user?.name})</label>
            : <p className={styles.source}>{t('witnessPatient')}</p>}
        </div>
        <p className={styles.noteBox}>{template.consent.note[language]}</p>
      </div>
      <div className={styles.footer}>
        {canSave ? <button type="button" className={`accent-button ${styles.primary}`} onClick={() => void saveConsent()}>{t('saveConsent')}</button>
          : info && <div className={styles.mic}><MicButton language={info} labels={micLabels} disabled={busy}
            onTranscript={text => void consentAnswer(text)} onUnavailable={message => setNotice(message)} onNotice={message => setNotice(message)} /></div>}
        <form className={styles.row} onSubmit={event => { event.preventDefault(); void consentAnswer(consentTyped); }}>
          <input aria-label={t('typeHere')} placeholder={t('typeHere')} value={consentTyped} maxLength={500} onChange={event => setConsentTyped(event.target.value)} />
          <button type="submit" className={styles.secondary} disabled={busy || !consentTyped.trim()}>✓</button>
        </form>
        <button type="button" className={styles.secondary} onClick={() => { setAskFirst(true); setConsentDecision(null); setConsentWords(''); }}>{t('askFirst')}</button>
      </div>
    </div>;
  }

  const consent = view.record?.consent;
  return <div className={styles.phone} data-testid="voice-form">
    <div className={styles.body}>
      {banner}
      <h1 className={styles.titleSmall} data-testid="form-done">{t('doneTitle')}</h1>
      <p className={styles.lead}>{t('doneNote')}</p>
      {consent && <div className={styles.card}>
        <p className={styles.cardLabel}>{t('exactWords')}</p>
        <p className={styles.said}>“{consent.words}”</p>
        {consent.machineTranslation && <p className={styles.source}>{t('machine', { text: consent.machineTranslation })}</p>}
        <p className={styles.source}>{consent.decision === 'agreed' ? t('saidYes') : t('saidNo')}</p>
        {!consent.witness && <p className={styles.unsureText}>{t('doneWitness')}</p>}
      </div>}
      {template.consent && <p className={styles.noteBox}>{template.consent.note[language]}</p>}
    </div>
    <div className={styles.footer}>
      <button type="button" className={styles.secondary} onClick={() => setScreen('readback')}>{t('checkTitle')}</button>
    </div>
  </div>;
}

function TypedInput({ field, language, value, placeholder, chooseLabel, onChange, inputRef }: {
  field: FormField; language: LanguageCode; value: string; placeholder: string; chooseLabel: string;
  onChange: (value: string) => void; inputRef?: React.Ref<HTMLInputElement>;
}) {
  const options = field.kind === 'sex' ? ['female', 'male', 'other'] : field.kind === 'relationship' ? [...relationships] : field.kind === 'yes_no' ? ['yes', 'no'] : null;
  if (options) return <select aria-label={field.label[language]} value={value} onChange={event => onChange(event.target.value)}>
    <option value="">{chooseLabel}</option>
    {options.map(option => <option key={option} value={option}>{displayValue(field.kind, option, language)}</option>)}
  </select>;
  return <input ref={inputRef} aria-label={field.label[language]} placeholder={placeholder} value={value} maxLength={200}
    inputMode={field.kind === 'mobile' || field.kind === 'age' ? 'numeric' : undefined} onChange={event => onChange(event.target.value)} />;
}
