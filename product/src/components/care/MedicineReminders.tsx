'use client';

// Medicine reminders by voice, on the patient's own phone. The patient turns them on; while this page is open,
// Pakka says "time for your medicine" at each dose time in their language, then listens once for "le li" /
// "took it" / "எடுத்தேன்". Times come only from the doctor's pattern (1-0-1 → morning and night) or the number of
// doses a day; nothing is guessed. What the patient says is kept on this phone only, as their own checklist.
import { useCallback, useEffect, useRef, useState } from 'react';
import MicButton, { type MicLabels } from '@/components/MicButton';
import type { LanguageInfo } from '@/lib/client/api';
import type { PlaybackLine } from '@/lib/client/care-api';
import { speak, unlockAudio, waitUntilSilent } from '@/lib/client/speak';

type Slot = 'morning' | 'afternoon' | 'night';
const HOURS: Record<Slot, number> = { morning: 8, afternoon: 14, night: 21 };
const BY_COUNT: Record<number, Slot[]> = { 1: ['morning'], 2: ['morning', 'night'], 3: ['morning', 'afternoon', 'night'] };

/** Which doses a medicine has: the dictated pattern, else the number a day (1-3), else none (no reminder is invented). */
export function doseSlots(line: PlaybackLine): Slot[] {
  const m = line.medicine;
  if (!m) return [];
  if (m.slots) return (Object.keys(HOURS) as Slot[]).filter(slot => m.slots![slot]);
  return m.timesPerDay ? BY_COUNT[m.timesPerDay] ?? [] : [];
}

/** "le li", "kha li", "took it", "done", "எடுத்தேன்", "சாப்பிட்டேன்". */
export function saysTaken(words: string): boolean {
  return /\b(?:took|taken|done|yes|ok|haan|le li|le liya|kha li|kha liya|li|liya|eduthen|saapten|sapten)\b|ले ली|ले लिया|खा ली|हाँ|எடுத்தேன்|சாப்பிட்டேன்|ஆமா/iu.test(words.toLowerCase());
}

const TEXT: Record<string, { title: string; on: string; off: string; due: (name: string) => string; ask: string; taken: string; later: string; note: string }> = {
  en: { title: 'Medicine reminders', on: 'Reminders on', off: 'Turn on reminders', due: name => `Time for your medicine: ${name}.`, ask: 'Say “took it” when you have taken it.', taken: 'Taken', later: 'Not yet', note: 'Works while this page is open on your phone. Morning 8 am, afternoon 2 pm, night 9 pm.' },
  hi: { title: 'दवा की याद', on: 'याद दिलाना चालू', off: 'याद दिलाना चालू करें', due: name => `दवा का समय: ${name}.`, ask: 'दवा लेने के बाद “ले ली” बोलिए।', taken: 'ले ली', later: 'अभी नहीं', note: 'यह पेज खुला रहने पर काम करता है। सुबह 8, दोपहर 2, रात 9 बजे।' },
  ta: { title: 'மருந்து நினைவூட்டல்', on: 'நினைவூட்டல் இயக்கத்தில்', off: 'நினைவூட்டலை இயக்கு', due: name => `மருந்து நேரம்: ${name}.`, ask: 'எடுத்த பிறகு “எடுத்தேன்” என்று சொல்லுங்கள்.', taken: 'எடுத்தேன்', later: 'இன்னும் இல்லை', note: 'இந்தப் பக்கம் திறந்திருக்கும்போது வேலை செய்யும். காலை 8, மதியம் 2, இரவு 9 மணி.' },
};

const today = () => new Date().toLocaleDateString('en-CA');
const storageKey = (visitId: string) => `pakka-meds-${visitId}`;
type Taken = Record<string, string[]>; // day → "factId:slot"

export default function MedicineReminders({ visitId, lines, language, micLabels }: { visitId: string; lines: PlaybackLine[]; language: LanguageInfo; micLabels: MicLabels }) {
  const t = TEXT[language.code] ?? TEXT.en;
  const doses = lines.flatMap(line => doseSlots(line).map(slot => ({ key: `${line.factId}:${slot}`, slot, name: [line.medicine?.name, line.medicine?.strength].filter(Boolean).join(' '), line })));
  const [on, setOn] = useState(false);
  const [taken, setTaken] = useState<Taken>({});
  const [due, setDue] = useState<(typeof doses)[number] | null>(null);
  const [listenToken, setListenToken] = useState(0);
  const announced = useRef(new Set<string>());

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey(visitId)) ?? '{}') as { on?: boolean; taken?: Taken };
      setOn(Boolean(saved.on)); setTaken(saved.taken ?? {});
    } catch { /* private mode */ }
  }, [visitId]);
  const save = (next: { on: boolean; taken: Taken }) => { try { window.localStorage.setItem(storageKey(visitId), JSON.stringify(next)); } catch { /* private mode */ } };

  const mark = useCallback((key: string) => {
    setTaken(previous => {
      const next = { ...previous, [today()]: [...new Set([...(previous[today()] ?? []), key])] };
      save({ on, taken: next });
      return next;
    });
    setDue(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, visitId]);

  // Every half minute: the first dose whose time has come today, not yet taken and not yet announced.
  useEffect(() => {
    if (!on || !doses.length) return;
    const check = async () => {
      const hour = new Date().getHours();
      const done = new Set(taken[today()] ?? []);
      const next = doses.find(dose => HOURS[dose.slot] <= hour && hour < HOURS[dose.slot] + 3 && !done.has(dose.key) && !announced.current.has(`${today()}:${dose.key}`));
      if (!next) return;
      announced.current.add(`${today()}:${next.key}`);
      setDue(next);
      const result = await speak(`${t.due(next.name)} ${next.line.draft?.language === language.code ? next.line.draft.text : ''} ${t.ask}`, language);
      if (result === 'server' || result === 'browser') { await waitUntilSilent(); setListenToken(value => value + 1); }
    };
    void check();
    const timer = setInterval(() => void check(), 30_000);
    return () => clearInterval(timer);
  }, [on, doses, taken, t, language]);

  if (!doses.length) return null;
  const done = new Set(taken[today()] ?? []);

  return <section className="med-reminders" aria-label={t.title}>
    <div className="med-reminders-head">
      <h3>⏰ {t.title}</h3>
      <button type="button" className={on ? 'accent-button' : 'secondary-button'} aria-pressed={on}
        onClick={() => { unlockAudio(); const next = !on; setOn(next); save({ on: next, taken }); }}>{on ? t.on : t.off}</button>
    </div>
    <p className="hint">{t.note}</p>
    <ul className="med-slots">
      {doses.map(dose => <li key={dose.key} className={done.has(dose.key) ? 'is-taken' : due?.key === dose.key ? 'is-due' : ''}>
        <span>{dose.slot === 'morning' ? '🌅' : dose.slot === 'afternoon' ? '☀️' : '🌙'} {dose.name}</span>
        {done.has(dose.key) ? <strong>✓ {t.taken}</strong>
          : <button type="button" className="secondary-button" onClick={() => mark(dose.key)}>{t.taken}</button>}
      </li>)}
    </ul>
    {due && <div className="med-due" role="status">
      <p>{t.due(due.name)} {t.ask}</p>
      <MicButton language={language} labels={micLabels} listenToken={listenToken}
        onTranscript={words => { if (saysTaken(words)) mark(due.key); }} onUnavailable={() => undefined} onNotice={() => undefined} />
      <button type="button" className="secondary-button" onClick={() => setDue(null)}>{t.later}</button>
    </div>}
  </section>;
}
