'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { me } from '@/lib/client/auth-api';
import { usePatientText } from '@/lib/client/patient-text';

const dismissedKey = (userId: string) => `pakka.passwordReminder.dismissed.${userId}`;

/**
 * A temporary password is never a forced detour: signed-in people with one see this small reminder in the top-right
 * corner, with a link to change it. "Not now" hides it for the rest of this browser session.
 */
export default function PasswordReminder() {
  const { t } = usePatientText();
  const pathname = usePathname();
  const [userId, setUserId] = useState<string | null>(null);
  const hiddenHere = pathname === '/login' || pathname.startsWith('/account/password');

  useEffect(() => {
    let live = true;
    if (hiddenHere) { setUserId(null); return; }
    me().then(({ user }) => {
      if (!live) return;
      const dismissed = window.sessionStorage.getItem(dismissedKey(user.id)) === '1';
      setUserId(user.mustChangePassword && !dismissed ? user.id : null);
    }).catch(() => { if (live) setUserId(null); });
    return () => { live = false; };
  }, [pathname, hiddenHere]);

  if (!userId || hiddenHere) return null;
  return <aside className="password-reminder" aria-live="polite" aria-label="Password reminder">
    <p>{t('pwReminder')}</p>
    <div className="password-reminder-actions">
      <Link className="home-action primary" href={`/account/password?next=${encodeURIComponent(pathname)}`}>{t('navChangePassword')}</Link>
      <button type="button" className="secondary-button" onClick={() => { window.sessionStorage.setItem(dismissedKey(userId), '1'); setUserId(null); }}>{t('pwReminderLater')}</button>
    </div>
  </aside>;
}
