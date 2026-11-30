'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AuthError, changePassword, homeFor, me, safeNext, type SessionUser } from '@/lib/client/auth-api';
import { usePatientText } from '@/lib/client/patient-text';

export default function ChangePasswordPage() {
  const { t, info } = usePatientText();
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
  const problem = next && next.length < minimum ? t('pwTooShort', { minimum })
    : repeat && next !== repeat ? t('pwDifferent')
    : next && next === current ? t('pwSame') : null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!user || busy || problem || !current || !next || next !== repeat) return;
    setBusy(true); setError(null);
    try {
      await changePassword(current, next);
      const target = safeNext(new URLSearchParams(window.location.search).get('next'), homeFor(user));
      window.location.assign(target);
    } catch (caught) {
      setError(caught instanceof AuthError && caught.status === 401 ? t('pwWrongCurrent')
        : caught instanceof Error ? caught.message : 'Could not change the password.');
      setBusy(false);
    }
  }

  return <main className="shell narrow">
    <div className="eyebrow">Pakka</div>
    <h1 className="page-title" lang={info?.bcp47}>{t('pwTitle')}</h1>
    {user?.mustChangePassword && <p className="lead">{t('pwTemporary')}</p>}
    <form className="panel auth-form" onSubmit={event => void submit(event)} aria-label="Change password">
      <label htmlFor="current" className="field-label">{t('pwCurrent')}</label>
      <input id="current" type="password" autoComplete="current-password" value={current} onChange={event => setCurrent(event.target.value)} required />
      <label htmlFor="new" className="field-label">{t('pwNew', { minimum })}</label>
      <input id="new" type="password" autoComplete="new-password" minLength={minimum} value={next} onChange={event => setNext(event.target.value)} required />
      <label htmlFor="repeat" className="field-label">{t('pwRepeat')}</label>
      <input id="repeat" type="password" autoComplete="new-password" value={repeat} onChange={event => setRepeat(event.target.value)} required />
      {(problem || error) && <p className="turn-error" role="alert">{error ?? problem}</p>}
      <button type="submit" disabled={busy || !user || Boolean(problem) || !current || !next || next !== repeat}>{t('pwSubmit')}</button>
    </form>
    {user && !user.mustChangePassword && <p className="note"><Link href={homeFor(user)}>Back</Link></p>}
  </main>;
}
