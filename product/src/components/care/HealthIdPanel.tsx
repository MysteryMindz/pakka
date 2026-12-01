'use client';

// Staff panel for the SIMULATED health exchange: link the patient's ABHA (or create one with a demo Aadhaar OTP), ask the
// patient for their records from other hospitals, and read them once the patient says yes, until the time they chose.
// When the patient is in front of you, another staff member can hold the device: Pakka reads the question in the
// patient's language and records their spoken answer. The person who asked can never answer their own request.
import { useCallback, useEffect, useState } from 'react';
import MicButton from '@/components/MicButton';
import { useStaffUser } from '@/components/StaffGate';
import { consentQuestion, RECORD_LABEL, type RecordType } from '@/domain/abha';
import { spokenConfirmation } from '@/domain/spoken';
import { speak, unlockAudio } from '@/lib/client/speak';
import { useLanguage } from '@/lib/client/use-language';

interface Consent { id: string; requester: { id: string; name: string; role: string }; purpose: string; types: RecordType[]; hours: number; status: string;
  requestedAt: string; expiresAt: string | null; decidedVia: string | null; words: string | null; assistedBy: string | null }
interface State { simulated: true; link: { abha: string; masked: string; address: string | null; method: string; linkedAt: string } | null; consents: Consent[]; recordTypes: RecordType[]; hours: number[] }
interface Records { until: string; external: { source: string; date: string; type: RecordType; title: string; lines: string[] }[]; thisHospital: { encounterId: string; token: string | null; problem: string | null; duration: string | null }[] }

const STATUS: Record<string, string> = { requested: 'Waiting for the patient', granted: 'Allowed', denied: 'Patient said no', revoked: 'Withdrawn', expired: 'Ended' };
const time = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

export default function HealthIdPanel({ visitId, patientLanguage = 'hi' }: { visitId: string; patientLanguage?: string }) {
  const me = useStaffUser();
  const { infoFor } = useLanguage();
  const [state, setState] = useState<State | null>(null);
  const [abha, setAbha] = useState('');
  const [aadhaar, setAadhaar] = useState('');
  const [otp, setOtp] = useState('');
  const [demoOtp, setDemoOtp] = useState<string | null>(null);
  const [types, setTypes] = useState<RecordType[]>(['visits', 'prescriptions', 'lab_reports', 'allergies']);
  const [hours, setHours] = useState(24);
  const [purpose, setPurpose] = useState('Treatment at this visit');
  const [records, setRecords] = useState<Records | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [listenToken, setListenToken] = useState(0);
  const [helping, setHelping] = useState<string | null>(null);

  const url = `/api/visits/${encodeURIComponent(visitId)}/abha`;
  const load = useCallback(async () => {
    const response = await fetch(url, { cache: 'no-store' }).catch(() => null);
    if (response?.ok) setState(await response.json() as State);
  }, [url]);
  useEffect(() => { void load(); const timer = setInterval(() => void load(), 15_000); return () => clearInterval(timer); }, [load]);

  async function act(body: Record<string, unknown>, done?: string) {
    setBusy(true); setMessage('');
    try {
      const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => ({})) as { error?: string; demoOtp?: string };
      if (!response.ok) throw new Error(result.error || 'That did not work.');
      if (result.demoOtp) setDemoOtp(result.demoOtp);
      if (done) setMessage(done);
      await load();
      return true;
    } catch (problem) { setMessage(problem instanceof Error ? problem.message : 'That did not work.'); return false; }
    finally { setBusy(false); }
  }

  async function viewRecords() {
    setBusy(true); setMessage('');
    const response = await fetch(`${url}?records=1`, { cache: 'no-store' }).catch(() => null);
    const body = response ? await response.json().catch(() => ({})) as Records & { error?: string } : null;
    if (!response?.ok || !body) setMessage(body?.error ?? 'Could not load the records.'); else setRecords(body);
    setBusy(false);
  }

  /** Holding the device for the patient: read the question in their language, then listen once for yes or no. */
  async function helpPatient(consent: Consent) {
    const info = infoFor(patientLanguage as never) ?? infoFor('en');
    setHelping(consent.id);
    unlockAudio();
    if (info) {
      const result = await speak(consentQuestion(info.code, consent.requester.name, consent.hours, consent.types), info);
      if (result === 'server' || result === 'browser') setListenToken(value => value + 1);
    }
  }
  async function heard(consent: Consent, words: string) {
    const answer = spokenConfirmation(words);
    if (!answer) { setMessage(`Heard “${words}”. Not a clear yes or no; ask again.`); return; }
    if (await act({ action: 'decide', consentId: consent.id, decision: answer === 'yes' ? 'grant' : 'deny', words }, answer === 'yes' ? 'The patient allowed it.' : 'The patient said no.')) setHelping(null);
  }

  if (!state) return null;
  const clinical = me?.role === 'doctor' || me?.role === 'nurse';
  const myGrant = state.consents.find(item => item.status === 'granted' && item.requester.id === me?.id);
  const helpInfo = infoFor(patientLanguage as never) ?? infoFor('en');

  return <section className="panel health-id" id="health-id" aria-label="ABHA and records from other hospitals">
    <div className="health-id-head">
      <div>
        <h2>ABHA health records</h2>
        <p className="hint">Simulated ABDM exchange: fictional records from fictional hospitals. Records are shown only after the patient allows it, for the time they choose. Aadhaar is never stored.</p>
      </div>
      {state.link && <p className="health-id-badge"><strong>ABHA {state.link.masked}</strong><span>{state.link.address ?? (state.link.method === 'existing' ? 'linked' : '')}</span></p>}
    </div>

    {!state.link && <div className="health-id-link">
      <form onSubmit={event => { event.preventDefault(); void act({ action: 'link', abha }, 'ABHA linked.'); }}>
        <label htmlFor="abha-number">Patient’s ABHA number</label>
        <div className="health-id-row"><input id="abha-number" inputMode="numeric" placeholder="91-1234-5678-9012" value={abha} onChange={event => setAbha(event.target.value)} />
          <button type="submit" className="secondary-button" disabled={busy || !abha.trim()}>Link</button></div>
      </form>
      <details>
        <summary>No ABHA yet? Create one with Aadhaar OTP (demo)</summary>
        <form onSubmit={event => { event.preventDefault(); void act(demoOtp ? { action: 'create', aadhaar, otp } : { action: 'send_otp', aadhaar }, demoOtp ? 'ABHA created and linked.' : undefined); }}>
          <label htmlFor="aadhaar-number">Aadhaar number (checked, then dropped: never stored)</label>
          <div className="health-id-row"><input id="aadhaar-number" inputMode="numeric" autoComplete="off" placeholder="12 digits" value={aadhaar} onChange={event => setAadhaar(event.target.value)} />
            {demoOtp && <input aria-label="OTP" inputMode="numeric" placeholder="OTP" value={otp} onChange={event => setOtp(event.target.value)} />}
            <button type="submit" className="secondary-button" disabled={busy || !aadhaar.trim()}>{demoOtp ? 'Create ABHA' : 'Send OTP'}</button></div>
          {demoOtp && <p className="hint">Simulated: no SMS is sent. Demo OTP: <strong>{demoOtp}</strong>. Try Aadhaar 2341 2341 2346 (a valid test number).</p>}
        </form>
      </details>
    </div>}

    {state.link && clinical && !myGrant && !state.consents.some(item => item.status === 'requested' && item.requester.id === me?.id) && <form className="health-id-request"
      onSubmit={event => { event.preventDefault(); void act({ action: 'request', types, hours, purpose }, 'Request sent. The patient answers on their phone, or someone can hold the device for them.'); }}>
      <p><strong>Ask the patient for their records from other hospitals</strong></p>
      <div className="health-id-types">{state.recordTypes.map(type => <label key={type}><input type="checkbox" checked={types.includes(type)}
        onChange={event => setTypes(previous => event.target.checked ? [...previous, type] : previous.filter(item => item !== type))} /> {RECORD_LABEL[type]}</label>)}</div>
      <div className="health-id-row">
        <label>For <select value={hours} onChange={event => setHours(Number(event.target.value))}>{state.hours.map(value => <option key={value} value={value}>{value} hour{value === 1 ? '' : 's'}</option>)}</select></label>
        <label className="grow">Purpose <input value={purpose} onChange={event => setPurpose(event.target.value)} maxLength={200} /></label>
        <button type="submit" className="accent-button" disabled={busy || !types.length}>Ask the patient</button>
      </div>
    </form>}

    {state.consents.length > 0 && <ul className="health-id-consents">{state.consents.map(consent => <li key={consent.id} className={`is-${consent.status}`}>
      <div><strong>{consent.requester.name}</strong> ({consent.requester.role}) · {consent.types.map(type => RECORD_LABEL[type]).join(', ')} · {consent.hours} h
        <span className="health-id-status">{STATUS[consent.status] ?? consent.status}{consent.status === 'granted' && consent.expiresAt ? ` until ${time(consent.expiresAt)}` : ''}</span>
        {consent.words && <span className="hint"> · Patient said “{consent.words}”{consent.assistedBy ? ` (device held by ${consent.assistedBy})` : ''}</span>}</div>
      <div className="health-id-actions">
        {consent.status === 'requested' && consent.requester.id !== me?.id && helpInfo && <>
          <button type="button" className="secondary-button" onClick={() => void helpPatient(consent)}>🔊 Ask the patient here</button>
          {helping === consent.id && <MicButton language={helpInfo} listenToken={listenToken} onTranscript={words => void heard(consent, words)}
            labels={{ speak: 'Patient answers', stop: 'Stop', listening: 'Listening…', micUnavailable: 'No microphone: ask the patient to answer on their phone.', notHeard: 'Not heard. Ask again.' }}
            onUnavailable={note => setMessage(note)} onNotice={note => setMessage(note)} />}
        </>}
        {consent.status === 'requested' && consent.requester.id === me?.id && <span className="hint">The patient answers on their phone, or another staff member can hold the device for them.</span>}
        {(consent.status === 'granted' || consent.status === 'requested') && consent.requester.id === me?.id &&
          <button type="button" className="secondary-button" disabled={busy} onClick={() => void act({ action: 'revoke', consentId: consent.id }, 'Withdrawn.')}>Withdraw</button>}
      </div>
    </li>)}</ul>}

    {myGrant && <div className="health-id-records">
      {!records ? <button type="button" className="accent-button" disabled={busy} onClick={() => void viewRecords()}>View records (allowed until {time(myGrant.expiresAt!)})</button> : <>
        <p className="hint">Shown under the patient’s consent until {time(records.until)}. Every view is recorded in the audit log.</p>
        {records.thisHospital.length > 0 && <><h3>Earlier visits at this hospital</h3>
          <ul>{records.thisHospital.map(visit => <li key={visit.encounterId}>{visit.token ?? visit.encounterId}: {visit.problem ?? 'no problem recorded'}{visit.duration ? `, ${visit.duration}` : ''}</li>)}</ul></>}
        <h3>From other hospitals <span className="draft-badge">simulated</span></h3>
        <ol className="health-id-list">{records.external.map((record, index) => <li key={index}>
          <p><strong>{record.title}</strong> <span className="hint">· {record.date} · {record.source}</span></p>
          <ul>{record.lines.map(line => <li key={line}>{line}</li>)}</ul>
        </li>)}</ol>
      </>}
    </div>}
    {message && <p className="health-id-message" role="status">{message}</p>}
  </section>;
}
