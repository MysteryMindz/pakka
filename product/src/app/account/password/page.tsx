'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AuthError, changePassword, me, roleHome, safeNext, type SessionUser } from '@/lib/client/auth-api';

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

  const problem = next && next.length < 10 ? 'Use at least 10 characters.'
    : repeat && next !== repeat ? 'The two new passwords are different.'
    : next && next === current ? 'Choose a password different from the current one.' : null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!user || busy || problem || !current || !next || next !== repeat) return;
    setBusy(true); setError(null);
    try {
      await changePassword(current, next);
      const target = safeNext(new URLSearchParams(window.location.search).get('next'), roleHome[user.role]);
      window.location.assign(target);
    } catch (caught) {
      setError(caught instanceof AuthError && caught.status === 401 ? 'The current password is wrong.'
        : caught instanceof Error ? caught.message : 'Could not change the password.');
      setBusy(false);
    }
  }

  return <main className="shell narrow">
    <div className="eyebrow">Pakka · Staff</div>
    <h1 className="page-title">Change password</h1>
    {user?.mustChangePassword && <p className="lead">Your administrator set a temporary password. Choose your own before you continue.</p>}
    <form className="panel auth-form" onSubmit={event => void submit(event)} aria-label="Change password">
      <label htmlFor="current" className="field-label">Current password</label>
      <input id="current" type="password" autoComplete="current-password" value={current} onChange={event => setCurrent(event.target.value)} required />
      <label htmlFor="new" className="field-label">New password (at least 10 characters)</label>
      <input id="new" type="password" autoComplete="new-password" minLength={10} value={next} onChange={event => setNext(event.target.value)} required />
      <label htmlFor="repeat" className="field-label">New password again</label>
      <input id="repeat" type="password" autoComplete="new-password" value={repeat} onChange={event => setRepeat(event.target.value)} required />
      {(problem || error) && <p className="turn-error" role="alert">{error ?? problem}</p>}
      <button type="submit" disabled={busy || !user || Boolean(problem) || !current || !next || next !== repeat}>Change password</button>
    </form>
    {user && !user.mustChangePassword && <p className="note"><Link href={roleHome[user.role]}>Back</Link></p>}
  </main>;
}
