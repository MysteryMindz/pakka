'use client';

// Signed-in pages for every role (doctor, nurse, desk, admin, patient): checks the session (GET /api/auth/me),
// shows who is signed in and in which role, and renders the page only for the roles allowed on it. The server
// page guard and the APIs enforce the same rules; this is the visible half.
import Link from 'next/link';
import { createContext, useContext, useEffect, useState } from 'react';
import { authRedirect, homeFor, logout, me, roleLabel, type Role, type SessionUser } from '@/lib/client/auth-api';
import { usePatientText } from '@/lib/client/patient-text';

const UserContext = createContext<SessionUser | null>(null);
/** The signed-in person on this page. */
export const useStaffUser = () => useContext(UserContext);

const nav: { href: (user: SessionUser) => string; label: string; roles: Role[] }[] = [
  { href: () => '/doctor', label: 'My patients', roles: ['doctor', 'admin'] },
  { href: () => '/nurse', label: 'Queue and alerts', roles: ['nurse', 'desk', 'admin'] },
  { href: () => '/admin', label: 'Accounts and audit', roles: ['admin'] },
  { href: () => '/tasks', label: 'Tasks', roles: ['doctor', 'nurse', 'desk', 'admin'] },
  { href: user => homeFor(user), label: 'navMyVisit', roles: ['patient'] },
];

export default function StaffGate({ roles, children }: { roles: Role[]; children: React.ReactNode }) {
  const { t } = usePatientText();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [state, setState] = useState<'checking' | 'ok' | 'forbidden' | 'error'>('checking');

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { user: current } = await me();
        if (!live) return;
        if (current.mustChangePassword) { window.location.assign(`/account/password?next=${encodeURIComponent(window.location.pathname)}`); return; }
        setUser(current);
        setState(roles.includes(current.role) ? 'ok' : 'forbidden');
      } catch (error) {
        if (!live) return;
        const target = authRedirect(error);
        if (target) window.location.assign(target); else setState('error');
      }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function signOut() {
    await logout().catch(() => undefined);
    window.location.assign('/login');
  }

  const header = user && <header className="staff-header" aria-label="Signed in">
    <nav aria-label="Main">{nav.filter(item => item.roles.includes(user.role)).map(item => <Link key={item.label} href={item.href(user)}>{item.label.startsWith('nav') ? t(item.label) : item.label}</Link>)}</nav>
    <div className="staff-who">
      <span className="who-name">{user.name}</span> <span className={`role-tag ${user.role}`}>{user.role === 'patient' ? t('rolePatient') : roleLabel[user.role]}</span>
      <Link href="/account/password" className="who-link">{t('navChangePassword')}</Link>
      <button type="button" className="ghost-button" onClick={() => void signOut()}>{t('navLogOut')}</button>
    </div>
  </header>;

  if (state === 'checking') return <p className="hint" aria-busy="true">{t('checkingSignIn')}</p>;
  if (state === 'error') return <section className="panel" role="alert"><p>Could not check your sign-in. Refresh the page, or <Link href="/login">sign in again</Link>.</p></section>;
  if (state === 'forbidden') return <>{header}<section className="panel" role="alert"><h2>{t('noAccess')}</h2>
    <p>It belongs to a different role{user?.role === 'patient' ? ' or to a different patient' : ''}. {user && <Link href={homeFor(user)}>{t('goToYourPage')}</Link>}</p></section></>;
  return <UserContext.Provider value={user}>{header}{children}</UserContext.Provider>;
}
