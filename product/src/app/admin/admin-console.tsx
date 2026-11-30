'use client';

import { useCallback, useEffect, useState } from 'react';
import { useStaffUser } from '@/components/StaffGate';
import ContentAdmin from '@/components/content/ContentAdmin';
import { authRedirect, createUser, eraseVisit, listAudit, listUsers, resetUserPassword, roleLabel, updateUser, type AuditEvent, type StaffAccount, type StaffRole } from '@/lib/client/auth-api';

const roles: StaffRole[] = ['doctor', 'nurse', 'desk', 'admin'];
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.';
const when = (iso: string | null) => iso ? new Date(iso).toLocaleString() : 'Never';

function Users() {
  const self = useStaffUser();
  const [users, setUsers] = useState<StaffAccount[] | null>(null);
  const [form, setForm] = useState({ username: '', name: '', role: 'doctor' as StaffRole, initialPassword: '' });
  const [resetFor, setResetFor] = useState<{ id: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try { setUsers((await listUsers()).users); }
    catch (error) { const target = authRedirect(error); if (target) window.location.assign(target); else setMessage(errorText(error)); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true); setMessage(null);
    try { await action(); setMessage(done); await refresh(); return true; }
    catch (error) { setMessage(errorText(error)); return false; }
    finally { setBusy(false); }
  }

  const formProblem = form.initialPassword && form.initialPassword.length < 10 ? 'The temporary password needs at least 10 characters.' : null;

  return <section className="panel" aria-label="Staff accounts">
    <h2>Staff accounts</h2>
    <form className="admin-form" aria-label="Add a staff account" onSubmit={event => {
      event.preventDefault();
      if (formProblem) return;
      void run(() => createUser({ ...form, username: form.username.trim(), name: form.name.trim() }), `Account created for ${form.name.trim()}. Give them the temporary password in person and ask them to change it after signing in.`)
        .then(ok => { if (ok) setForm({ username: '', name: '', role: 'doctor', initialPassword: '' }); });
    }}>
      <label>Full name <input type="text" value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} required maxLength={80} /></label>
      <label>Username <input type="text" autoCapitalize="none" spellCheck={false} value={form.username} onChange={event => setForm({ ...form, username: event.target.value })} required maxLength={40} /></label>
      <label>Role <select value={form.role} onChange={event => setForm({ ...form, role: event.target.value as StaffRole })}>
        {roles.map(role => <option key={role} value={role}>{roleLabel[role]}</option>)}</select></label>
      <label>Temporary password <input type="password" autoComplete="new-password" minLength={10} value={form.initialPassword} onChange={event => setForm({ ...form, initialPassword: event.target.value })} required /></label>
      <button type="submit" disabled={busy || Boolean(formProblem)}>Add account</button>
      {formProblem && <p className="hint">{formProblem}</p>}
    </form>

    {!users ? <p aria-busy="true">Loading…</p> : <table className="worklist">
      <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Last sign-in</th><th>Status</th><th></th></tr></thead>
      <tbody>{users.map(user => <tr key={user.id} className={user.disabled ? 'disabled-row' : ''}>
        <td>{user.name}{user.id === self?.id && <small> (you)</small>}</td>
        <td><code>{user.username}</code></td>
        <td><select aria-label={`Role for ${user.name}`} value={user.role} disabled={busy}
          onChange={event => void run(() => updateUser(user.id, { role: event.target.value as StaffRole }), `${user.name} is now ${roleLabel[event.target.value as StaffRole].toLowerCase()}.`)}>
          {roles.map(role => <option key={role} value={role}>{roleLabel[role]}</option>)}</select></td>
        <td>{when(user.lastLoginAt)}</td>
        <td>{user.disabled ? <span className="status missing">Disabled</span> : <span className="status confirmed">Active</span>}</td>
        <td className="row-actions">
          <button type="button" className="secondary-button" disabled={busy || user.id === self?.id}
            onClick={() => void run(() => updateUser(user.id, { disabled: !user.disabled }), user.disabled ? `${user.name} can sign in again.` : `${user.name} is disabled and signed out everywhere.`)}>
            {user.disabled ? 'Enable' : 'Disable'}</button>
          {resetFor?.id === user.id ? <span className="inline-form">
            <input type="password" aria-label={`New temporary password for ${user.name}`} autoComplete="new-password" minLength={10} value={resetFor.password} onChange={event => setResetFor({ id: user.id, password: event.target.value })} />
            <button type="button" className="secondary-button" disabled={busy || resetFor.password.length < 10}
              onClick={() => void run(() => resetUserPassword(user.id, resetFor.password), `Temporary password set for ${user.name}. Their previous sessions have ended; ask them to change it after signing in.`).then(ok => { if (ok) setResetFor(null); })}>Set</button>
            <button type="button" className="ghost-button" onClick={() => setResetFor(null)}>Cancel</button>
          </span> : <button type="button" className="secondary-button" disabled={busy} onClick={() => setResetFor({ id: user.id, password: '' })}>Reset password</button>}
        </td>
      </tr>)}</tbody>
    </table>}
    {message && <p role="status" className="notice">{message}</p>}
  </section>;
}

function Audit() {
  const [filter, setFilter] = useState({ visitId: '', userId: '', from: '', to: '' });
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (cursor: string | null) => {
    setBusy(true); setError(null);
    try {
      if (filter.from && filter.to && filter.from > filter.to) throw new Error('Choose an end date on or after the start date.');
      // Date inputs describe the admin's local calendar day; the audit stores UTC instants.
      const from = filter.from ? new Date(`${filter.from}T00:00:00`).toISOString() : '';
      const to = filter.to ? new Date(`${filter.to}T23:59:59.999`).toISOString() : '';
      const result = await listAudit({ ...filter, from, to, cursor });
      setEvents(current => cursor ? [...current, ...result.events] : result.events);
      setNext(result.next);
    } catch (caught) { const target = authRedirect(caught); if (target) window.location.assign(target); else setError(errorText(caught)); }
    finally { setBusy(false); }
  }, [filter]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(null); }, []);

  return <section className="panel" aria-label="Access audit">
    <h2>Access audit</h2>
    <p className="hint">Every staff read of a patient&apos;s visit, every patient-link access and every change. The audit cannot be edited or deleted.</p>
    <form className="toolbar" onSubmit={event => { event.preventDefault(); void load(null); }}>
      <label>Visit <input type="text" value={filter.visitId} onChange={event => setFilter({ ...filter, visitId: event.target.value.trim() })} placeholder="Visit id" /></label>
      <label>User id <input type="text" value={filter.userId} onChange={event => setFilter({ ...filter, userId: event.target.value.trim() })} /></label>
      <label>From <input type="date" value={filter.from} onChange={event => setFilter({ ...filter, from: event.target.value })} /></label>
      <label>To <input type="date" value={filter.to} onChange={event => setFilter({ ...filter, to: event.target.value })} /></label>
      <button type="submit" disabled={busy}>Search</button>
    </form>
    {error && <p role="alert" className="turn-error">{error}</p>}
    <table className="worklist audit">
      <thead><tr><th>When</th><th>Who</th><th>Role</th><th>Visit</th><th>Action</th><th>Detail</th><th>Result</th></tr></thead>
      <tbody>{events.map((event, index) => <tr key={`${event.at}-${index}`} className={event.result === 'denied' ? 'denied-row' : ''}>
        <td>{when(event.at)}</td><td>{event.userName ?? (event.role === 'patient' ? 'Patient link' : '—')}</td><td>{event.role}</td>
        <td>{event.visitId ?? '—'}</td><td><code>{event.action}</code></td><td>{event.detail ? <code className="audit-detail">{event.detail}</code> : ''}</td>
        <td>{event.result === 'denied' ? <span className="status missing">Denied</span> : 'Allowed'}</td>
      </tr>)}</tbody>
    </table>
    {!events.length && !busy && <p className="hint">No matching events.</p>}
    {next && <button type="button" className="secondary-button" disabled={busy} onClick={() => void load(next)}>Load more</button>}
  </section>;
}

/** Erasure on request (auth contract A10). Cannot be undone, so it needs a typed reason and the visit id typed again. */
function Erase() {
  const [visitId, setVisitId] = useState('');
  const [reason, setReason] = useState('');
  const [confirmId, setConfirmId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const id = visitId.trim();
  const ready = id.length > 2 && reason.trim().length >= 5 && reason.trim().length <= 500 && confirmId.trim() === id;

  async function erase(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true); setMessage(null);
    try {
      const result = await eraseVisit(id, reason.trim());
      setMessage(`Visit ${result.visitId} was erased${result.removedPatientAccount ? ', with the patient account it was the only visit of' : ''}. Only an audit entry remains.`);
      setVisitId(''); setReason(''); setConfirmId('');
    } catch (error) {
      const target = authRedirect(error);
      if (target) window.location.assign(target);
      else setMessage(error instanceof Error ? error.message : 'Could not erase the visit.');
    } finally { setBusy(false); }
  }

  return <section className="panel erase" aria-label="Erase a visit">
    <h2>Erase a visit</h2>
    <p className="missing-line">This permanently removes the visit and everything about it: answers, care plan, questions, conversation, documents and sign-in links. It cannot be undone. Use it only for an erasure request your hospital has approved, and only where it has no legal duty to keep the record.</p>
    <form className="admin-form erase-form" onSubmit={event => void erase(event)}>
      <label>Visit id <input type="text" spellCheck={false} value={visitId} onChange={event => setVisitId(event.target.value)} required /></label>
      <label className="wide-field">Reason (kept in the audit) <textarea rows={2} minLength={5} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} required /></label>
      <label>Type the visit id again to confirm <input type="text" spellCheck={false} value={confirmId} onChange={event => setConfirmId(event.target.value)} required /></label>
      <button type="submit" className="danger-button" disabled={!ready || busy}>Erase permanently</button>
    </form>
    {message && <p role="status" className="notice">{message}</p>}
  </section>;
}

export default function AdminConsole() {
  const [tab, setTab] = useState<'users' | 'content' | 'audit' | 'erase'>('users');
  return <>
    <div className="tabs" role="tablist" aria-label="Administration">
      <button type="button" role="tab" aria-selected={tab === 'users'} className={tab === 'users' ? 'tab on' : 'tab'} onClick={() => setTab('users')}>Staff accounts</button>
      <button type="button" role="tab" aria-selected={tab === 'content'} className={tab === 'content' ? 'tab on' : 'tab'} onClick={() => setTab('content')}>Hospital content</button>
      <button type="button" role="tab" aria-selected={tab === 'audit'} className={tab === 'audit' ? 'tab on' : 'tab'} onClick={() => setTab('audit')}>Access audit</button>
      <button type="button" role="tab" aria-selected={tab === 'erase'} className={tab === 'erase' ? 'tab on' : 'tab'} onClick={() => setTab('erase')}>Erase a visit</button>
    </div>
    {tab === 'users' ? <Users /> : tab === 'content' ? <ContentAdmin /> : tab === 'audit' ? <Audit /> : <Erase />}
  </>;
}
