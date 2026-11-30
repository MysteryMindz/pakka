'use client';

// Live doctor–patient conversation (contract P6). The patient sees approved translations of the doctor's
// non-clinical words, or the doctor's own words when there is no translation. Clinical words (drugs, numbers,
// frequencies, negations) never go through the bridge: they belong in the care plan.
import { useLive } from '@/lib/client/use-live';
import { useCallback, useEffect, useRef, useState } from 'react';
import MicButton, { type MicLabels } from '@/components/MicButton';
import type { LanguageInfo } from '@/lib/client/api';
import { approveBridge, listBridge, sendBridge, type BridgeTurn } from '@/lib/client/care-api';
import { speak, unlockAudio } from '@/lib/client/speak';

interface Props {
  visitId: string;
  role: 'doctor' | 'patient';
  readOnly?: boolean;
  /** The speaker's language: the patient's chosen one, or English for the doctor. */
  language: LanguageInfo;
  title: string;
  labels: MicLabels & { typeHere: string; send: string; draftBadge: string; doctorOwnWords: string };
  infoFor: (code: string) => LanguageInfo | null;
}

/** What the patient may see of a doctor turn: an approved translation, or the doctor's own non-clinical words
 *  ("shown": no translation available). Clinical ("withheld") and unapproved turns never reach the patient.
 *  The server's patient view already filters these; this is a second check. */
function patientText(turn: BridgeTurn): { text: string; language: string; draft: boolean; untranslated: boolean } | null {
  if (turn.clinical || turn.translation.status === 'withheld') return null;
  if (turn.translation.status === 'approved' && turn.translation.text) return { text: turn.translation.text, language: turn.translation.language, draft: turn.translation.draft, untranslated: false };
  if (turn.translation.status === 'shown') return { text: turn.exactText, language: turn.language, draft: false, untranslated: true };
  return null;
}

export default function BridgePanel({ visitId, role, language, title, labels, infoFor, readOnly = false }: Props) {
  const [turns, setTurns] = useState<BridgeTurn[]>([]);
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const spoken = useRef(new Set<string>());

  const refresh = useCallback(async () => {
    try { setTurns(await listBridge(visitId, role)); } catch { /* keep the last list; the next poll retries */ }
  }, [visitId, role]);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000); // safety net
    return () => window.clearInterval(timer);
  }, [refresh]);
  useLive([`visit:${visitId}`], () => { void refresh(); });

  async function send() {
    const exactText = words.trim();
    if (!exactText || busy) return;
    unlockAudio();
    setBusy(true); setMessage(null);
    try { await sendBridge(visitId, role, language.code, exactText); setWords(''); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not send.'); }
    finally { await refresh(); setBusy(false); }
  }

  async function approve(turn: BridgeTurn) {
    setBusy(true);
    try { await approveBridge(visitId, turn.id); } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not approve.'); }
    finally { await refresh(); setBusy(false); }
  }

  function say(text: string, code: string) {
    const target = infoFor(code);
    if (target) void speak(text, target);
  }

  // The patient hears each newly approved doctor line once, after their first tap.
  useEffect(() => {
    if (role !== 'patient') return;
    for (const turn of turns) {
      const shown = turn.speaker === 'doctor' ? patientText(turn) : null;
      if (shown && !spoken.current.has(turn.id)) { spoken.current.add(turn.id); say(shown.text, shown.language); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turns, role]);

  const visible = role === 'doctor' ? turns : turns.filter(turn => turn.speaker === 'patient' || patientText(turn));

  return <section className="panel bridge" aria-label={title}>
    <h2>{title}</h2>
    <ol className="bridge-turns">{visible.map(turn => {
      const mine = turn.speaker === role;
      if (role === 'patient' && turn.speaker === 'doctor') {
        const shown = patientText(turn)!;
        return <li key={turn.id} className="bridge-turn theirs" lang={infoFor(shown.language)?.bcp47}>
          <span className="bridge-speaker">👩‍⚕️</span> {shown.text} {shown.draft && <span className="draft-badge">{labels.draftBadge}</span>}
          {shown.untranslated && <span className="hint"> ({labels.doctorOwnWords})</span>}
          <button type="button" className="secondary-button" aria-label="Listen" onClick={() => { unlockAudio(); say(shown.text, shown.language); }}>🔊</button>
        </li>;
      }
      return <li key={turn.id} className={`bridge-turn ${mine ? 'mine' : 'theirs'}`}>
        <span className="bridge-speaker">{turn.speaker === 'doctor' ? 'Doctor' : 'Patient'} · {turn.language}</span>
        <p lang={infoFor(turn.language)?.bcp47}>{turn.exactText}</p>
        {role === 'doctor' && turn.speaker === 'patient' && turn.translation.text && <p className="bridge-translation">
          Machine translation: {turn.translation.text} {turn.translation.draft && <span className="draft-badge">Draft</span>}</p>}
        {role === 'doctor' && turn.speaker === 'doctor' && (turn.clinical || turn.translation.status === 'withheld'
          ? <p className="missing-line">Not shown to the patient: it has a medicine, number, dose, timing or &quot;do not&quot;. Add this to the care plan instead.</p>
          : turn.translation.status === 'shown'
            ? <p className="hint">No translation available, so the patient sees your own words, marked as untranslated.</p>
            : <div className="bridge-translation">
              <p>Proposed {turn.translation.language} translation: <span lang={infoFor(turn.translation.language)?.bcp47}>{turn.translation.text}</span></p>
              {turn.translation.status === 'approved' ? <span className="status confirmed">Shown to patient</span>
                : !readOnly && <button type="button" className="secondary-button" disabled={busy} onClick={() => void approve(turn)}>Approve and show to patient</button>}
            </div>)}
      </li>;
    })}</ol>
    {readOnly && <p className="hint">Read-only conversation history. A signed-in participant sends new messages; a doctor approves translations.</p>}
    {!readOnly && <>
    {role === 'doctor' && <p className="hint">Dictate with Wispr Flow or type. Keep medicines, doses and numbers in the care plan, not here.</p>}
    <MicButton language={language} disabled={busy} labels={labels}
      onTranscript={text => setWords(text)} onUnavailable={text => setMessage(text)} onNotice={text => setMessage(text)} />
    <label htmlFor={`bridge-${role}`} className="field-label">{labels.typeHere}</label>
    <textarea id={`bridge-${role}`} rows={2} maxLength={500} value={words} onChange={event => setWords(event.target.value)} />
    <button type="button" disabled={!words.trim() || busy} onClick={() => void send()}>{labels.send}</button>
    </>}
    {message && <p role="status" className="notice">{message}</p>}
  </section>;
}
