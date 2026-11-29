'use client';

import { useEffect, useState } from 'react';
import { AuthError, login, me, roleHome, safeNext } from '@/lib/client/auth-api';

export default function LoginForm() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = () => new URLSearchParams(window.location.search).get('next');

  // Already signed in: go straight on.
  useEffect(() => {
    me().then(({ user }) => {
      window.location.replace(user.mustChangePassword ? '/account/password' : safeNext(next(), roleHome[user.role]));
    }).catch(() => undefined);
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !username.trim() || !password) return;
    setBusy(true); setError(null);
    try {
      const { user } = await login(username.trim(), password);
      setPassword('');
      const target = safeNext(next(), roleHome[user.role]);
      window.location.assign(user.mustChangePassword ? `/account/password?next=${encodeURIComponent(target)}` : target);
    } catch (caught) {
      setPassword('');
      if (caught instanceof AuthError && caught.status === 429) {
        const minutes = Math.max(1, Math.ceil((caught.retryAfterSeconds ?? 900) / 60));
        setError(`Too many attempts. Try again in about ${minutes} minute${minutes === 1 ? '' : 's'}, or ask your administrator.`);
      } else if (caught instanceof AuthError && caught.status === 401) setError('Wrong username or password.');
      else setError('Could not reach the server. Check the connection and try again.');
      setBusy(false);
    }
  }

  return <form className="panel auth-form" onSubmit={event => void submit(event)} aria-label="Staff sign-in">
    <label htmlFor="username" className="field-label">Username</label>
    <input id="username" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username}
      onChange={event => setUsername(event.target.value)} required />
    <label htmlFor="password" className="field-label">Password</label>
    <input id="password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required />
    {error && <p className="turn-error" role="alert">{error}</p>}
    <button type="submit" disabled={busy || !username.trim() || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
  </form>;
}
