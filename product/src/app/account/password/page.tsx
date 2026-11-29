'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AuthError, changePassword, homeFor, me, safeNext, type SessionUser } from '@/lib/client/auth-api';

export default function ChangePasswordPage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    me().then(result => setUser(result.user)).catch(() => window.location.assign('/login?next=/account/password'));
  }, []);

  // Patients: at least 8 characters (digits are fine); staff: at least 10 (auth contract A4, A6).
  const minimum = user?.role === 'patient' ? 8 : 10;
  const problem = next && next.length < minimum ? `Use at least ${minimum} characters.`
    : repeat && next !== repeat ? 'The two new passwords are different.'
    : next && next === current ? 'Choose a password different from the current one.' : null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!user || busy || problem || !current || !next || next !== repeat) return;
    setBusy(true); setError(null);
    try {
      await changePassword(current, next);
      const target = safeNext(new URLSearchParams(window.location.search).get('next'), homeFor(user));
      window.location.assign(target);
    } catch (caught) {
      setError(caught instanceof AuthError && caught.status === 401 ? 'The current password is wrong.'
        : caught instanceof Error ? caught.message : 'Could not change the password.');
      setBusy(false);
    }
  }

  return <main className="shell narrow">
    <div className="eyebrow">Pakka</div>
    <h1 className="page-title">Change password</h1>
    {user?.mustChangePassword && <p className="lead">You were given a temporary password. Choose your own before you continue.</p>}
    <form className="panel auth-form" onSubmit={event => void submit(event)} aria-label="Change password">
      <label htmlFor="current" className="field-label">Current password</label>
      <input id="current" type="password" autoComplete="current-password" value={current} onChange={event => setCurrent(event.target.value)} required />
      <label htmlFor="new" className="field-label">New password (at least {minimum} characters)</label>
      <input id="new" type="password" autoComplete="new-password" minLength={minimum} value={next} onChange={event => setNext(event.target.value)} required />
      <label htmlFor="repeat" className="field-label">New password again</label>
      <input id="repeat" type="password" autoComplete="new-password" value={repeat} onChange={event => setRepeat(event.target.value)} required />
      {(problem || error) && <p className="turn-error" role="alert">{error ?? problem}</p>}
      <button type="submit" disabled={busy || !user || Boolean(problem) || !current || !next || next !== repeat}>Change password</button>
    </form>
    {user && !user.mustChangePassword && <p className="note"><Link href={homeFor(user)}>Back</Link></p>}
  </main>;
}
