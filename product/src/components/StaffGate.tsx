'use client';

// Signed-in pages for every role (doctor, nurse, desk, admin, patient): checks the session (GET /api/auth/me),
// and renders the page only for the roles allowed on it. The server
// page guard and the APIs enforce the same rules; this is the visible half. The menu with the
// person's name, role and log-out lives in AppShell, once for every page.
import Link from 'next/link';
import { createContext, useContext, useEffect, useState } from 'react';
import { authRedirect, homeFor, me, type Role, type SessionUser } from '@/lib/client/auth-api';
import { usePatientText } from '@/lib/client/patient-text';

const UserContext = createContext<SessionUser | null>(null);
/** The signed-in person on this page. */
export const useStaffUser = () => useContext(UserContext);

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

  if (state === 'checking') return <p className="hint" aria-busy="true">{t('checkingSignIn')}</p>;
  if (state === 'error') return <section className="panel" role="alert"><p>Could not check your sign-in. Refresh the page, or <Link href="/login">sign in again</Link>.</p></section>;
  if (state === 'forbidden') return <><section className="panel" role="alert"><h2>{t('noAccess')}</h2>
    <p>It belongs to a different role{user?.role === 'patient' ? ' or to a different patient' : ''}. {user && <Link href={homeFor(user)}>{t('goToYourPage')}</Link>}</p></section></>;
  return <UserContext.Provider value={user}>{children}</UserContext.Provider>;
}
