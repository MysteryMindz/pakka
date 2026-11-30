'use client';

// One sign-in for everyone: doctors, nurses, desk staff, administrators and patients (auth contract A1, A6).
// The server decides the role from the account; the app then shows who is signed in and only their screens.
import { useEffect, useState } from 'react';
import LanguagePicker from '@/components/LanguagePicker';
import { AuthError, homeFor, login, me, safeNext } from '@/lib/client/auth-api';
import { usePatientText } from '@/lib/client/patient-text';

export default function LoginForm() {
  const language = usePatientText();
  const { t } = language;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = () => new URLSearchParams(window.location.search).get('next');

  async function goOn() {
    const { user } = await me();
    const target = safeNext(next(), homeFor(user));
    // A temporary password is only a reminder (PasswordReminder), never a forced detour.
    window.location.replace(target);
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
        setError(t('loginLocked', { minutes }));
      } else if (caught instanceof AuthError && (caught.status === 401 || /wrong username or password/i.test(caught.message))) {
        setError(t('loginWrong'));
      } else if (caught instanceof AuthError && caught.status >= 400 && caught.status < 500) {
        setError(caught.message); // the server's own plain message, never a misleading "could not reach"
      } else setError(language.pack?.ui.connectionError ?? 'Could not reach the hospital system. Check the connection and try again.');
      setBusy(false);
    }
  }

  return <div lang={language.info?.bcp47}>
    {language.pack && <LanguagePicker languages={language.languages} value={language.code} onChange={language.setCode}
      label={language.pack.ui.chooseLanguage} draftLabel={language.pack.ui.draftBadge} />}
    <h1 className="page-title">{t('loginTitle')}</h1>
    <form className="panel auth-form" onSubmit={event => void submit(event)} aria-label={t('loginTitle')}>
    <label htmlFor="username" className="field-label">{t('loginId')}</label>
    <input id="username" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username}
      onChange={event => setUsername(event.target.value)} placeholder="For example P-4821937" required />
    <label htmlFor="password" className="field-label">{t('loginPassword')}</label>
    <div className="password-row">
      <input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password}
        onChange={event => setPassword(event.target.value)} required />
      <button type="button" className="ghost-button" aria-pressed={show} onClick={() => setShow(!show)}>{show ? t('loginHide') : t('loginShow')}</button>
    </div>
    <p className="hint">{t('loginPatientHint')}</p>
    {error && <p className="turn-error" role="alert">{error}</p>}
    <button type="submit" className="accent-button" disabled={busy || !username.trim() || !password}>{busy ? t('loginSigningIn') : t('loginButton')}</button>
    </form>
    <p className="note">{t('loginNote')}</p>
  </div>;
}
