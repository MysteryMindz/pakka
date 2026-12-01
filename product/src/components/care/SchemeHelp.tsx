'use client';

// "Help with treatment costs" (scheme contract S2–S5): three questions, then the schemes from the hospital's
// published list that MIGHT apply, with why, what to bring, the source and when it was last checked.
// Pakka never decides eligibility; the desk checks the official portal and its words are shown as the desk's.
import { useCallback, useEffect, useState } from 'react';
import type { LanguageInfo } from '@/lib/client/api';
import { deskOutcomeText, getSchemeHelp, indianStates, saveSchemeAnswers, type SchemeHelp as Help, type SchemeResult, type Shown, type YesNo } from '@/lib/client/scheme-api';
import { speak, unlockAudio } from '@/lib/client/speak';
import { useLive } from '@/lib/client/use-live';
import { useStaffUser } from '@/components/StaffGate';

// English defaults until every pack has the S2 keys.
const defaults: Record<string, string> = {
  schemeTitle: 'Help with treatment costs', schemeIntro: 'Answer three questions. The registration desk will check the official portal for you.',
  schemeAyushmanCard: 'Do you have an Ayushman card (PM-JAY card)?', schemeRationCard: 'Do you have a ration card?', schemeState: 'Which state is your home in?',
  schemeYes: 'Yes', schemeNo: 'No', schemeNotSure: 'Not sure', schemeCheck: 'Show schemes', schemeMightApply: 'These schemes might apply to you',
  schemeAskDesk: 'Ask the desk about these', schemeNone: 'No scheme in the hospital’s list matches your answers. The desk can still help.',
  schemeDocuments: 'Bring', schemeSource: 'Source', schemeLastChecked: 'Last checked',
  schemeDeskWillCheck: 'The registration desk will check this on the official portal. This is not a decision.', schemeDeskChecked: 'The desk checked:',
  schemeNotThisVisit: 'Not for this visit', schemeChange: 'Change my answers',
  schemeFictional: 'These schemes are the fictional sample list, not real scheme rules.',
};

export default function SchemeHelp({ visitId, language, ui, draftLabel, infoFor }: {
  visitId: string; language: LanguageInfo; ui: Record<string, string>; draftLabel: string; infoFor: (code: string) => LanguageInfo | null;
}) {
  const canAnswer = useStaffUser()?.role !== 'doctor';
  const t = (key: string) => ui[key] ?? defaults[key] ?? key;
  const [help, setHelp] = useState<Help | null>(null);
  const [answers, setAnswers] = useState<{ ayushmanCard?: YesNo; rationCard?: YesNo; state?: string }>({});
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = await getSchemeHelp(visitId, language.code);
      setHelp(next);
      setAnswers(current => Object.keys(current).length ? current
        : { ayushmanCard: next.answers.ayushmanCard, rationCard: next.answers.rationCard, state: next.answers.state ?? next.suggestedState ?? undefined });
    } catch { /* the feature may not be available for this visit; stay hidden */ }
  }, [visitId, language.code]);
  useEffect(() => { void refresh(); }, [refresh]);
  useLive([`visit:${visitId}`], () => void refresh());

  async function submit() {
    if (!answers.ayushmanCard || !answers.rationCard || !answers.state || busy) return;
    unlockAudio();
    setBusy(true); setMessage(null);
    try { const next = await saveSchemeAnswers(visitId, answers as Required<typeof answers>, language.code); setHelp(next); setEditing(false); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save your answers.'); }
    finally { setBusy(false); }
  }

  if (!help) return null;
  const Text = ({ value }: { value?: Shown }) => value ? <span lang={infoFor(value.language)?.bcp47}>{value.text}{value.draft && <span className="draft-badge">{draftLabel}</span>}</span> : null;
  const Choice = ({ field, label }: { field: 'ayushmanCard' | 'rationCard'; label: string }) => <fieldset className="scheme-question">
    <legend>{label}</legend>
    <div className="choice-row">{(['yes', 'no', 'not_sure'] as YesNo[]).map(value =>
      <label key={value} className={answers[field] === value ? 'choice on' : 'choice'}>
        <input type="radio" name={`scheme-${field}`} checked={answers[field] === value} onChange={() => setAnswers({ ...answers, [field]: value })} />
        {t(value === 'yes' ? 'schemeYes' : value === 'no' ? 'schemeNo' : 'schemeNotSure')}
      </label>)}</div>
  </fieldset>;
  const Card = ({ result, kind }: { result: SchemeResult; kind: 'might' | 'desk' | 'not' }) => <li className={`scheme-card ${kind}`}>
    <strong><Text value={result.name} /></strong>
    {result.summary && <p><Text value={result.summary} /></p>}
    <p className="scheme-why"><Text value={result.why} /></p>
    {result.documents && kind !== 'not' && <p><strong>{t('schemeDocuments')}:</strong> <Text value={result.documents} /></p>}
    {result.source && <p className="hint">{t('schemeSource')}: <a href={result.source.url} target="_blank" rel="noopener noreferrer">{result.source.title}</a>
      {result.lastCheckedOn && <> · {t('schemeLastChecked')}: {result.lastCheckedOn}</>}</p>}
    <button type="button" className="secondary-button" onClick={() => { unlockAudio(); const target = infoFor(result.name.language); if (target) void speak(`${result.name.text}. ${result.why.text}`, target); }}>🔊</button>
  </li>;

  const asking = canAnswer && (help.status === 'not_started' || editing);
  return <section className="panel scheme-help" aria-label={t('schemeTitle')} lang={language.bcp47}>
    <h2>{t('schemeTitle')}</h2>
    {!canAnswer && help.status === 'not_started' && <p className="hint">The patient, nurse or desk staff provides these answers. Doctors can review the recorded scheme information.</p>}
    {help.fictional && <p className="hint">{t('schemeFictional')}</p>}
    {asking ? <>
      <p>{t('schemeIntro')}</p>
      <Choice field="ayushmanCard" label={t('schemeAyushmanCard')} />
      <Choice field="rationCard" label={t('schemeRationCard')} />
      <label className="field-label" htmlFor={`scheme-state-${visitId}`}>{t('schemeState')}</label>
      <select id={`scheme-state-${visitId}`} value={answers.state ?? ''} onChange={event => setAnswers({ ...answers, state: event.target.value || undefined })}>
        <option value="">—</option>
        {indianStates.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select>
      <button type="button" disabled={busy || !answers.ayushmanCard || !answers.rationCard || !answers.state} onClick={() => void submit()}>{t('schemeCheck')}</button>
    </> : help.status !== 'not_started' && <>
      <p className="review-notice" role="note">{t('schemeDeskWillCheck')}</p>
      {help.desk.status === 'checked' && help.desk.outcome && <p className="desk-check" role="status"><strong>{t('schemeDeskChecked')}</strong> {deskOutcomeText[help.desk.outcome]}
        {help.desk.note && <> · “{help.desk.note}”</>}{help.desk.checkedBy && <span className="hint"> ({help.desk.checkedBy})</span>}</p>}
      {help.mightApply.length > 0 && <><h3>{t('schemeMightApply')}</h3><ul className="scheme-cards">{help.mightApply.map(result => <Card key={result.schemeId} result={result} kind="might" />)}</ul></>}
      {help.askDesk.length > 0 && <><h3>{t('schemeAskDesk')}</h3><ul className="scheme-cards">{help.askDesk.map(result => <Card key={result.schemeId} result={result} kind="desk" />)}</ul></>}
      {help.notForThisVisit.length > 0 && <details><summary>{t('schemeNotThisVisit')} ({help.notForThisVisit.length})</summary>
        <ul className="scheme-cards">{help.notForThisVisit.map(result => <Card key={result.schemeId} result={result} kind="not" />)}</ul></details>}
      {!help.mightApply.length && !help.askDesk.length && <p className="waiting">{t('schemeNone')}</p>}
      {canAnswer && <button type="button" className="ghost-button" onClick={() => setEditing(true)}>{t('schemeChange')}</button>}
    </>}
    {message && <p role="status" className="notice">{message}</p>}
  </section>;
}
