'use client';

// Kiosk Ask (content contract C6): answers come only from the hospital's published content, in the patient's
// language (unreviewed translations labelled, English as fallback). Unknown questions go to a person. No medical advice.
import { useState } from 'react';
import DemoBanner from '@/components/DemoBanner';
import LanguagePicker from '@/components/LanguagePicker';
import MicButton from '@/components/MicButton';
import { askHospital, type AskResult, type ShownText } from '@/lib/client/content-api';
import { speak, unlockAudio } from '@/lib/client/speak';
import { useLanguage } from '@/lib/client/use-language';

// English defaults until every pack has these keys.
const defaults: Record<string, string> = {
  askTitle: 'What do you need to know?', askLabel: 'Ask in your own words', askGet: 'Get answer',
  askFromHospital: 'From the hospital information', askPerson: 'Ask a person', askDirections: 'How to get there',
};

export default function AskHospital() {
  const language = useLanguage();
  const { pack, info, infoFor } = language;
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<AskResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const t = (key: string) => pack?.ui[key] ?? defaults[key] ?? key;

  function say(shown: ShownText) {
    const target = infoFor(shown.language);
    if (target) void speak(shown.text, target);
  }

  async function ask() {
    const exactText = question.trim();
    if (!exactText || !language.code || busy) return;
    unlockAudio();
    setBusy(true); setMessage(null); setAnswer(null);
    try {
      const result = await askHospital(exactText, language.code);
      setAnswer(result);
      say(result.answer);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not get an answer.'); }
    finally { setBusy(false); }
  }

  if (!pack || !info) return <section className="panel" aria-busy="true"><p>Loading…</p></section>;
  const Shown = ({ value }: { value: ShownText }) => <span lang={infoFor(value.language)?.bcp47}>{value.text}
    {value.draft && <span className="draft-badge">{pack.ui.draftBadge}</span>}</span>;

  return <div lang={info.bcp47}>
    <DemoBanner reminder={pack.ui.demoBanner} />
    <LanguagePicker languages={language.languages} value={language.code} onChange={language.setCode} label={pack.ui.chooseLanguage} draftLabel={pack.ui.draftBadge} />
    <section className="panel" aria-labelledby="ask-heading">
      <h2 id="ask-heading">{t('askTitle')}</h2>
      <MicButton language={info} disabled={busy}
        labels={{ speak: pack.ui.speak, stop: pack.ui.stop, listening: pack.ui.listening, micUnavailable: pack.ui.micUnavailable, notHeard: pack.ui.notHeard }}
        onTranscript={text => { setQuestion(text); setAnswer(null); setMessage(pack.ui.reviewWords); }}
        onUnavailable={text => setMessage(text)} onNotice={text => setMessage(text)} />
      <label htmlFor="hospital-question" className="field-label">{t('askLabel')}</label>
      <textarea id="hospital-question" rows={3} maxLength={280} value={question} onChange={event => { setQuestion(event.target.value); setAnswer(null); }} />
      <button type="button" onClick={() => void ask()} disabled={busy || !question.trim()}>{t('askGet')}</button>
      {message && <p role="status" className="notice">{message}</p>}
      {answer && <div className="fact-box" aria-live="polite">
        <h3>{answer.kind === 'answered' ? t('askFromHospital') : t('askPerson')}</h3>
        <p className="care-text"><Shown value={answer.answer} /></p>
        {answer.kind === 'answered' && answer.directions && <p><strong>{t('askDirections')}:</strong> <Shown value={answer.directions.name} /> · {answer.directions.floor}<br /><Shown value={answer.directions.directions} /></p>}
        {answer.kind === 'answered' && <p className="hint">Source: {answer.answerId} · version {answer.version}{answer.fictional ? ' · fictional sample content' : ''}</p>}
        <button type="button" className="secondary-button" onClick={() => say(answer.answer)}>🔊 {pack.ui.hearAgain}</button>
      </div>}
    </section>
  </div>;
}
