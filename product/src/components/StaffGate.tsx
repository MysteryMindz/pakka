'use client';

// Staff pages: checks the session (GET /api/auth/me) before rendering any patient data, shows who is signed in,
// and sends people to /login or /account/password when the server says so. The server's APIs enforce access
// too; this keeps pages from even asking for data before the role is known.
import Link from 'next/link';
import { createContext, useContext, useEffect, useState } from 'react';
import { authRedirect, logout, me, roleLabel, type SessionUser, type StaffRole } from '@/lib/client/auth-api';

const StaffContext = createContext<SessionUser | null>(null);
export const useStaffUser = () => useContext(StaffContext);

const nav: { href: string; label: string; roles: StaffRole[] }[] = [
  { href: '/doctor', label: 'My patients', roles: ['doctor', 'admin'] },
  { href: '/nurse', label: 'Queue and alerts', roles: ['nurse', 'desk', 'admin'] },
  { href: '/admin', label: 'Accounts and audit', roles: ['admin'] },
];

export default function StaffGate({ roles, children }: { roles: StaffRole[]; children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [state, setState] = useState<'checking' | 'ok' | 'forbidden' | 'error'>('checking');

  useEffect(() => {
    let live = true;
    me().then(({ user: current }) => {
      if (!live) return;
      if (current.mustChangePassword) { window.location.assign(`/account/password?next=${encodeURIComponent(window.location.pathname)}`); return; }
      setUser(current);
      setState(roles.includes(current.role) ? 'ok' : 'forbidden');
    }).catch(error => {
      if (!live) return;
      const target = authRedirect(error);
      if (target) window.location.assign(target); else setState('error');
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function signOut() {
    await logout().catch(() => undefined);
    window.location.assign('/login');
  }

  const header = user && <header className="staff-header">
    <nav aria-label="Staff">{nav.filter(item => item.roles.includes(user.role)).map(item => <Link key={item.href} href={item.href}>{item.label}</Link>)}</nav>
    <div className="staff-who"><span>{user.name}</span> <span className="role-tag">{roleLabel[user.role]}</span>
      <button type="button" className="ghost-button" onClick={() => void signOut()}>Log out</button></div>
  </header>;

  if (state === 'checking') return <p className="hint" aria-busy="true">Checking your sign-in…</p>;
  if (state === 'error') return <section className="panel" role="alert"><p>Could not check your sign-in. Refresh the page, or <Link href="/login">sign in again</Link>.</p></section>;
  if (state === 'forbidden') return <>{header}<section className="panel" role="alert"><h2>You don&apos;t have access to this page.</h2><p><Link href="/">Go to the home page</Link></p></section></>;
  return <StaffContext.Provider value={user}>{header}{children}</StaffContext.Provider>;
}
