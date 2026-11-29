'use client';

// Registration desk: help a patient sign in (auth contract A6). Reset a forgotten password (a new temporary one,
// shown once; their old sessions end), or attach today's visit to a returning patient's existing ID.
// Check the person in front of you first: these actions hand over access to a patient's record.
import { useState } from 'react';
import { useStaffUser } from '@/components/StaffGate';
import { authRedirect, linkPatientAccount, resetPatientPassword, type PatientAccount } from '@/lib/client/auth-api';

const grouped = (password: string) => /^\d{8}$/.test(password) ? `${password.slice(0, 4)} ${password.slice(4)}` : password;

export default function DeskPatientAccounts() {
  const user = useStaffUser();
  const [username, setUsername] = useState('');
  const [visitId, setVisitId] = useState('');
  const [linkUsername, setLinkUsername] = useState('');
  const [shown, setShown] = useState<PatientAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  if (user && user.role !== 'desk' && user.role !== 'admin') return null;

  async function run(action: () => Promise<PatientAccount | { patientAccount: PatientAccount }>, done: (account: PatientAccount) => string) {
    setBusy(true); setMessage(null); setShown(null);
    try {
      const result = await action();
      const account = 'patientAccount' in result ? result.patientAccount : result;
      setShown(account);
      setMessage(done(account));
    } catch (error) {
      const target = authRedirect(error);
      if (target) window.location.assign(target);
      else setMessage(error instanceof Error ? error.message : 'Could not complete that.');
    } finally { setBusy(false); }
  }

  return <section className="panel" aria-label="Patient sign-in help">
    <h2>Patient sign-in help</h2>
    <p className="hint">Check the patient&apos;s identity in person before resetting a password or linking a visit.</p>
    <form className="toolbar" onSubmit={event => {
      event.preventDefault();
      const id = username.trim();
      if (id) void run(() => resetPatientPassword(id), account => `New temporary password for ${account.username}. Give it to the patient in person; their old sign-ins have ended.`);
    }}>
      <label>Patient ID <input type="text" value={username} autoCapitalize="characters" spellCheck={false} placeholder="P-4821937" onChange={event => setUsername(event.target.value)} /></label>
      <button type="submit" disabled={busy || !username.trim()}>Reset password</button>
    </form>
    <form className="toolbar" onSubmit={event => {
      event.preventDefault();
      const id = visitId.trim(), name = linkUsername.trim();
      if (id && name) void run(() => linkPatientAccount(id, name), account => `Visit ${id} is now on ${account.username}. The patient signs in with their own password.`);
    }}>
      <label>Today&apos;s visit <input type="text" value={visitId} spellCheck={false} placeholder="SYN-OPD-…" onChange={event => setVisitId(event.target.value)} /></label>
      <label>Existing patient ID <input type="text" value={linkUsername} autoCapitalize="characters" spellCheck={false} placeholder="P-4821937" onChange={event => setLinkUsername(event.target.value)} /></label>
      <button type="submit" disabled={busy || !visitId.trim() || !linkUsername.trim()}>Link to returning patient</button>
    </form>
    {shown?.temporaryPassword && <div className="sign-in-slip" aria-label="New sign-in">
      <dl><dt>ID</dt><dd className="slip-value">{shown.username}</dd><dt>Password</dt><dd className="slip-value">{grouped(shown.temporaryPassword)}</dd></dl>
      <button type="button" className="secondary-button" onClick={() => setShown(null)}>Hide</button>
    </div>}
    {message && <p role="status" className="notice">{message}</p>}
  </section>;
}
