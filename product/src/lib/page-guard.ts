// Server-side page guard (auth contract A9): runs in server components before any patient data is rendered.
// Not signed in → /login?next=…; password change pending → /account/password; wrong role, or a patient opening
// someone else's visit → a "no access" page. While the backend's temporary PAKKA_AUTH_ENFORCE=off switch is on
// (synthetic mode only), pages open as the APIs do.
import { redirect } from 'next/navigation';
import { getSessionUser, requireUser } from '@/server/auth';
import { authEnforced } from '@/server/config';

export type Role = 'doctor' | 'nurse' | 'desk' | 'admin' | 'patient';
export type PageAccess = { allowed: true } | { allowed: false };

/** Pass `visitId` on visit pages: a patient may open only their own visits (checked by the backend). */
export async function guardPage(roles: readonly Role[], path: string, visitId?: string): Promise<PageAccess> {
  if (!authEnforced()) return { allowed: true };
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (user.mustChangePassword) redirect(`/account/password?next=${encodeURIComponent(path)}`);
  return (await requireUser(roles, visitId)) ? { allowed: true } : { allowed: false };
}
