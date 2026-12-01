'use client';

// Vitals by voice (vitals contract V2–V5). The nurse says or types the readings in one go ("BP 130 by 80, pulse 88,
// temp 99.4, SpO2 97"), checks what the server read, then saves. Nothing is guessed: refused readings block the save.
// Range labels are for the doctor, never a diagnosis; they apply only to registered adults.
import { useCallback, useEffect, useState } from 'react';
import MicButton from '@/components/MicButton';
import { ApiError, type LanguageInfo } from '@/lib/client/api';
import { useLive } from '@/lib/client/use-live';
import { useStaffUser } from '@/components/StaffGate';
import { getVitals, parseVitals, saveVitals, vitalLabel, VitalsRefused, withdrawVitals, type Parse, type Reading, type Vitals } from '@/lib/client/vitals-api';

const english: Pick<LanguageInfo, 'code' | 'bcp47' | 'speech'> = { code: 'en', bcp47: 'en-IN', speech: { serverStt: false, serverTts: false } };
const when = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function Flag({ reading }: { reading: Pick<Reading, 'flag' | 'flagText'> }) {
  if (!reading.flag || reading.flag === 'normal') return reading.flag === 'normal' ? <span className="vital-flag normal">usual range</span> : null;
  return <span className={`vital-flag ${reading.flag}`} title={reading.flagText ?? undefined}>{reading.flag === 'urgent' ? 'URGENT: tell the doctor now' : reading.flag}</span>;
}

export default function VitalsPanel({ visitId, canRecord: recordRequested }: { visitId: string; canRecord: boolean }) {
  const user = useStaffUser();
  const canRecord = recordRequested && Boolean(user && ['doctor', 'nurse'].includes(user.role));
  const [vitals, setVitals] = useState<Vitals | null>(null);
  const [words, setWords] = useState('');
  const [checked, setChecked] = useState<{ words: string; parse: Parse } | null>(null);
  const [actionId, setActionId] = useState(() => crypto.randomUUID());
  const [withdrawing, setWithdrawing] = useState<{ id: string; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => { try { setVitals(await getVitals(visitId)); } catch { /* keep the last reading list */ } }, [visitId]);
  useEffect(() => { void refresh(); }, [refresh]);
  useLive([`visit:${visitId}`], () => void refresh());

  async function check() {
    const exactText = words.trim();
    if (!exactText || busy) return;
    setBusy(true); setMessage(null);
    try { setChecked({ words: exactText, parse: await parseVitals(visitId, exactText) }); setActionId(crypto.randomUUID()); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not read those words.'); }
    finally { setBusy(false); }
  }

  async function save() {
    if (!checked || checked.parse.problems.length || !checked.parse.readings.length || busy) return;
    setBusy(true); setMessage(null);
    try {
      const result = await saveVitals(visitId, checked.words, checked.parse.readings, actionId);
      setVitals(result.latest); setChecked(null); setWords('');
      setMessage(result.alertId ? 'Saved. An urgent reading raised a nurse alert for the doctor.' : 'Saved.');
    } catch (error) {
      if (error instanceof VitalsRefused) { setChecked({ words: checked.words, parse: error.parse }); setMessage('The server read the words differently. Check the readings again.'); }
      else setMessage(error instanceof ApiError ? error.message : 'Could not save.');
    } finally { setBusy(false); }
  }

  async function withdraw() {
    if (!withdrawing || withdrawing.reason.trim().length < 3 || busy) return;
    setBusy(true); setMessage(null);
    try { await withdrawVitals(visitId, withdrawing.id, withdrawing.reason.trim()); setWithdrawing(null); await refresh(); setMessage('Withdrawn. Save the right words as a new record.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not withdraw.'); }
    finally { setBusy(false); }
  }

  const stale = checked && checked.words !== words.trim();
  return <section className="panel vitals" aria-label="Vitals">
    <h2>Vitals {vitals?.urgent && <span className="vital-flag urgent">URGENT</span>}</h2>
    {vitals && !vitals.rangeChecked && <p className="hint">No range labels: the patient is under 18 or the age is not known.</p>}
    {vitals?.latest.length ? <ul className="vital-list" aria-label="Latest readings">{vitals.latest.map(reading => <li key={reading.kind} className={`vital ${reading.flag ?? ''}`}>
      <span className="vital-name">{vitalLabel[reading.kind]}</span>
      <span className="vital-value">{reading.value} <small>{reading.unit}</small></span>
      <Flag reading={reading} />
      <small className="hint">{when(reading.recordedAt)} · {reading.recordedBy.name}</small>
    </li>)}</ul> : <p className="hint">No vitals recorded for this visit yet.</p>}

    {canRecord && <div className="fact-box">
      <h3>Record vitals</h3>
      <p className="hint">Say or type the readings in one go, with each name and number: “BP 130 by 80, pulse 88, temperature 99.4, SpO2 97, weight 62”. Exact numbers only; “about” is refused.</p>
      <MicButton language={english} disabled={busy}
        labels={{ speak: 'Speak', stop: 'Stop', listening: 'Listening…', micUnavailable: 'Microphone is unavailable. Please type.', notHeard: 'Sorry, please say that again.' }}
        onTranscript={text => { setWords(text); setChecked(null); }} onUnavailable={text => setMessage(text)} onNotice={text => setMessage(text)} />
      <label htmlFor={`vitals-words-${visitId}`} className="field-label">Readings, in your words</label>
      <textarea id={`vitals-words-${visitId}`} rows={2} maxLength={500} value={words} onChange={event => setWords(event.target.value)} />
      <button type="button" disabled={busy || !words.trim()} onClick={() => void check()}>Check readings</button>

      {checked && !stale && <div className="vitals-check" aria-label="Readings to save">
        {checked.parse.readings.length > 0 && <ul className="vital-list">{checked.parse.readings.map(reading => <li key={`${reading.kind}-${reading.exactText}`} className={`vital ${reading.flag ?? ''}`}>
          <span className="vital-name">{vitalLabel[reading.kind]}</span>
          <span className="vital-value">{reading.value} <small>{reading.unit}{!reading.unitSaid && ' (unit not said: check it)'}</small></span>
          <Flag reading={reading} />
          <small className="hint">From: “{reading.exactText}”</small>
        </li>)}</ul>}
        {checked.parse.problems.map(problem => <p key={problem.exactText} className="missing-line" role="alert">“{problem.exactText}”: {problem.message}</p>)}
        {checked.parse.unparsed.length > 0 && <p className="hint">Not a reading, not saved: {checked.parse.unparsed.map(text => `“${text}”`).join(', ')}</p>}
        {!checked.parse.readings.length && !checked.parse.problems.length && <p className="missing-line">No readings found. Say each name with its number.</p>}
        <button type="button" disabled={busy || checked.parse.problems.length > 0 || !checked.parse.readings.length} onClick={() => void save()}>
          Save {checked.parse.readings.length} reading{checked.parse.readings.length === 1 ? '' : 's'}</button>
        {checked.parse.problems.length > 0 && <p className="hint">Correct the words and check again before saving.</p>}
      </div>}
    </div>}

    {vitals && vitals.records.length > 0 && <details className="fact-box"><summary>All records ({vitals.records.length})</summary>
      <ul className="vital-records">{vitals.records.map(record => <li key={record.id} className={record.withdrawn ? 'withdrawn' : ''}>
        <span>{new Date(record.recordedAt).toLocaleString()} · {record.recordedBy.name}: “{record.exactText}”</span>
        {record.withdrawn ? <small> Withdrawn by {record.withdrawn.by.name}: {record.withdrawn.reason}</small>
          : canRecord && (withdrawing?.id === record.id
            ? <span className="inline-form"><input type="text" aria-label="Reason for withdrawing" placeholder="Reason, e.g. wrong patient" value={withdrawing.reason}
                onChange={event => setWithdrawing({ id: record.id, reason: event.target.value })} />
                <button type="button" className="danger-button" disabled={busy || withdrawing.reason.trim().length < 3} onClick={() => void withdraw()}>Withdraw</button>
                <button type="button" className="ghost-button" onClick={() => setWithdrawing(null)}>Cancel</button></span>
            : <button type="button" className="secondary-button" onClick={() => setWithdrawing({ id: record.id, reason: '' })}>Withdraw…</button>)}
      </li>)}</ul>
    </details>}
    {message && <p role="status" className="notice">{message}</p>}
  </section>;
}
