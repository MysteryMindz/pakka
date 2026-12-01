'use client';

// The frame around every page. Signed-in screens get one fixed menu (a sidebar on wide screens, a top bar with a
// Menu button on phones) that shows where you are and everywhere your role can go. Public pages keep the plain header.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import Icon, { type IconName } from '@/components/Icon';
import AssistantPanel from '@/components/assistant/AssistantPanel';
import VoiceWatch from '@/components/assistant/VoiceWatch';
import { logout, roleLabel, type Role } from '@/lib/client/auth-api';
import { usePatientText } from '@/lib/client/patient-text';

export interface ShellUser { name: string; role: Role; latestVisit: string | null }

interface NavItem { href: string; label: string; icon: IconName; match: string[]; group?: 'public' }

const appPaths = ['/doctor', '/nurse', '/admin', '/tasks', '/patient', '/token', '/account', '/desk', '/case', '/voice', '/dashboard', '/history'];
const DEMO_CASE = '/desk/SYN-IPD-001';

function navFor(user: ShellUser, synthetic: boolean, t: (key: string) => string): NavItem[] {
  const tasks: NavItem = { href: '/tasks', label: 'Tasks', icon: 'inbox', match: ['/tasks'] };
  const voice: NavItem = { href: '/voice', label: 'Voice log', icon: 'mic', match: ['/voice'] };
  const today: NavItem = { href: '/dashboard', label: 'Today', icon: 'clipboard', match: ['/dashboard'] };
  const rounds: NavItem = { href: '/doctor/rounds', label: 'Voice rounds', icon: 'mic', match: ['/doctor/rounds'] };
  const claimDesk: NavItem[] = synthetic ? [{ href: DEMO_CASE, label: 'Claim desk', icon: 'clipboard', match: ['/desk', '/case'] }] : [];
  const kiosk: NavItem[] = [
    { href: '/h/demo-ggh/register', label: 'Voice registration', icon: 'mic', match: [], group: 'public' },
    { href: '/board', label: 'Token board', icon: 'hash', match: [], group: 'public' },
  ];
  switch (user.role) {
    case 'doctor': return [today, { href: '/doctor', label: 'My patients', icon: 'users', match: ['/doctor'] }, rounds, tasks, voice];
    case 'nurse': return [today, { href: '/nurse', label: 'Queue and alerts', icon: 'queue', match: ['/nurse'] }, tasks, voice, ...kiosk];
    case 'desk': return [today, { href: '/nurse', label: 'Queue and registration', icon: 'queue', match: ['/nurse'] }, ...claimDesk, tasks, voice, ...kiosk];
    case 'admin': return [
      today,
      { href: '/admin', label: 'Accounts and audit', icon: 'shield', match: ['/admin'] },
      { href: '/admin/poster', label: 'Entrance QR poster', icon: 'qr', match: ['/admin/poster'] },
      { href: '/doctor', label: 'Doctor worklist', icon: 'users', match: ['/doctor'] },
      { href: '/nurse', label: 'Queue and alerts', icon: 'queue', match: ['/nurse'] },
      ...claimDesk, tasks, voice, ...kiosk];
    case 'patient': {
      const visit = user.latestVisit ? encodeURIComponent(user.latestVisit) : null;
      return [
        { href: visit ? `/patient/${visit}` : '/patient', label: t('navMyVisit'), icon: 'heart', match: ['/patient'] },
        ...(visit ? [{ href: `/token/${visit}`, label: 'My token', icon: 'ticket' as const, match: ['/token'] }] : []),
        { href: '/h/demo-ggh/ask', label: t('askPageTitle'), icon: 'question', match: [] },
      ];
    }
  }
}

/** The menu item for this page: the longest matching path prefix wins (so /admin/poster beats /admin). */
function activeHref(items: NavItem[], pathname: string): string | null {
  let best: { href: string; length: number } | null = null;
  for (const item of items) for (const prefix of item.match) {
    if ((pathname === prefix || pathname.startsWith(`${prefix}/`)) && (!best || prefix.length > best.length)) best = { href: item.href, length: prefix.length };
  }
  return best?.href ?? null;
}

export default function AppShell({ user, synthetic, children }: { user: ShellUser | null; synthetic: boolean; children: React.ReactNode }) {
  const pathname = usePathname() ?? '/';
  const inApp = Boolean(user) && appPaths.some(path => pathname === path || pathname.startsWith(`${path}/`));
  const deskArea = pathname.startsWith('/desk') || pathname.startsWith('/case');
  // The redesigned look applies everywhere except the landing page (its own styles) and the claim desk screens.
  const frameClass = [inApp ? 'app-frame' : 'public-frame', pathname !== '/' && !deskArea ? 'ui' : ''].filter(Boolean).join(' ');

  if (!inApp || !user) return <div className={frameClass}>
    <header className="site-header"><Link href="/" className="site-home" aria-label="Pakka home">Pakka</Link></header>
    <div id="content" tabIndex={-1}>{children}</div>
  </div>;

  return <div className={frameClass}>
    <AppBar user={user} synthetic={synthetic} pathname={pathname} />
    <div id="content" tabIndex={-1} className="app-content">{children}</div>
    {user.role !== 'patient' && <AssistantPanel />}
    {user.role !== 'patient' && <VoiceWatch role={user.role} />}
  </div>;
}

function AppBar({ user, synthetic, pathname }: { user: ShellUser; synthetic: boolean; pathname: string }) {
  const { t } = usePatientText();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [pathname]);

  const items = navFor(user, synthetic, t);
  const active = activeHref(items, pathname);
  const current = items.find(item => item.href === active);
  const main = items.filter(item => !item.group);
  const publicScreens = items.filter(item => item.group === 'public');
  const roleText = user.role === 'patient' ? t('rolePatient') : roleLabel[user.role];

  async function signOut() {
    await logout().catch(() => undefined);
    window.location.assign('/login');
  }

  const link = (item: NavItem) => <Link key={item.href + item.label} href={item.href} className={`app-nav-link${item.href === active ? ' on' : ''}`}
    aria-current={item.href === active ? 'page' : undefined}>
    <Icon name={item.icon} /><span>{item.label}</span>{item.group === 'public' && <Icon name="arrow" className="ui-icon app-nav-out" />}
  </Link>;

  return <header className={`staff-header app-bar${open ? ' open' : ''}`} aria-label="Signed in">
    <div className="app-bar-top">
      <Link href={items[0]?.href ?? '/'} className="app-brand"><span className="ui-brand-mark" aria-hidden="true">P</span><span>Pakka{synthetic && <small>Synthetic demo</small>}</span></Link>
      {current && <span className="app-bar-where">{current.label}</span>}
      <button type="button" className="app-menu-button" aria-expanded={open} aria-controls="app-menu" onClick={() => setOpen(value => !value)}>
        <Icon name={open ? 'close' : 'menu'} /><span>Menu</span>
      </button>
    </div>
    <div className="app-menu" id="app-menu">
      <nav aria-label="Main">
        <div className="app-nav-group">{main.map(link)}</div>
        {publicScreens.length > 0 && <div className="app-nav-group"><p className="app-nav-heading">Public screens</p>{publicScreens.map(link)}</div>}
      </nav>
      <div className="staff-who">
        <div className="app-who-line">
          <span className="app-avatar" aria-hidden="true">{user.name.trim().charAt(0).toUpperCase() || '?'}</span>
          <span><span className="who-name">{user.name}</span><span className={`role-tag ${user.role}`}>{roleText}</span></span>
        </div>
        <Link href="/account/password" className="who-link app-nav-link"><Icon name="key" /><span>{t('navChangePassword')}</span></Link>
        <button type="button" className="app-logout" onClick={() => void signOut()}><Icon name="logout" /><span>{t('navLogOut')}</span></button>
      </div>
    </div>
  </header>;
}
