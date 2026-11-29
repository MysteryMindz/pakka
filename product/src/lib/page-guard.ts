// Server-side page guard (auth contract A9): runs in server components before any patient data is rendered.
// Not signed in → /login?next=…; password change pending → /account/password; wrong role, or a patient opening
// someone else's visit → a "no access" page. Logins are always enforced.
import { redirect } from 'next/navigation';
import { getSessionUser, requireUser } from '@/server/auth';

export type Role = 'doctor' | 'nurse' | 'desk' | 'admin' | 'patient';
export type PageAccess = { allowed: true } | { allowed: false };

/** Pass `visitId` on visit pages: a patient may open only their own visits (checked by the backend). */
export async function guardPage(roles: readonly Role[], path: string, visitId?: string): Promise<PageAccess> {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (user.mustChangePassword) redirect(`/account/password?next=${encodeURIComponent(path)}`);
  return (await requireUser(roles, visitId)) ? { allowed: true } : { allowed: false };
}
