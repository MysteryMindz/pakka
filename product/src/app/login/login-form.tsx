'use client';

// One sign-in for everyone: doctors, nurses, desk staff, administrators and patients (auth contract A1, A6).
// The server decides the role from the account; the app then shows who is signed in and only their screens.
import { useEffect, useState } from 'react';
import { AuthError, homeFor, login, me, safeNext } from '@/lib/client/auth-api';

export default function LoginForm() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = () => new URLSearchParams(window.location.search).get('next');

  async function goOn() {
    const { user } = await me();
    const target = safeNext(next(), homeFor(user));
    window.location.replace(user.mustChangePassword ? `/account/password?next=${encodeURIComponent(target)}` : target);
  }

  // Already signed in: go straight on.
  useEffect(() => { goOn().catch(() => undefined); }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !username.trim() || !password) return;
    setBusy(true); setError(null);
    try {
      await login(username.trim(), password);
      setPassword('');
      await goOn();
    } catch (caught) {
      setPassword('');
      if (caught instanceof AuthError && caught.status === 429) {
        const minutes = Math.max(1, Math.ceil((caught.retryAfterSeconds ?? 900) / 60));
        setError(`Too many attempts. Try again in about ${minutes} minute${minutes === 1 ? '' : 's'}, or ask the registration desk or your administrator.`);
      } else if (caught instanceof AuthError && (caught.status === 401 || /wrong username or password/i.test(caught.message))) {
        setError('That ID and password do not match. Please check and try again.');
      } else if (caught instanceof AuthError && caught.status >= 400 && caught.status < 500) {
        setError(caught.message); // the server's own plain message, never a misleading "could not reach"
      } else setError('Could not reach the hospital system. Check the connection and try again.');
      setBusy(false);
    }
  }

  return <form className="panel auth-form" onSubmit={event => void submit(event)} aria-label="Sign in">
    <label htmlFor="username" className="field-label">Your ID</label>
    <input id="username" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username}
      onChange={event => setUsername(event.target.value)} placeholder="For example P-4821937" required />
    <label htmlFor="password" className="field-label">Password</label>
    <div className="password-row">
      <input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password}
        onChange={event => setPassword(event.target.value)} required />
      <button type="button" className="ghost-button" aria-pressed={show} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
    </div>
    <p className="hint">Patients: use the ID and password from your registration slip. You can change the password after signing in.</p>
    {error && <p className="turn-error" role="alert">{error}</p>}
    <button type="submit" disabled={busy || !username.trim() || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
  </form>;
}
