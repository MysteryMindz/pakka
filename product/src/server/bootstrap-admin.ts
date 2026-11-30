import { AuthError, AuthStore } from './auth-store';

export type BootstrapResult = 'not_configured' | 'admin_exists' | 'created' | 'refused';

/**
 * First admin for a hosted deployment with no shell (for example a free Render instance). When both
 * PAKKA_BOOTSTRAP_ADMIN_USERNAME and PAKKA_BOOTSTRAP_ADMIN_PASSWORD are set and no active admin exists, it creates that
 * admin; the app reminds them to choose their own password (it is not forced). Once any admin exists the variables are ignored, so they
 * cannot reset or take over an account. The password is never logged.
 */
export function bootstrapAdmin(env: Record<string, string | undefined> = process.env, store?: AuthStore): BootstrapResult {
  const username = env.PAKKA_BOOTSTRAP_ADMIN_USERNAME?.trim();
  const password = env.PAKKA_BOOTSTRAP_ADMIN_PASSWORD;
  if (!username || !password) return 'not_configured';
  const auth = store ?? new AuthStore();
  try {
    if (auth.countActiveAdmins() > 0) {
      console.info('Pakka: an admin account exists; PAKKA_BOOTSTRAP_ADMIN_* is ignored. You can remove those variables.');
      return 'admin_exists';
    }
    const name = env.PAKKA_BOOTSTRAP_ADMIN_NAME?.trim() || 'Admin';
    const user = auth.createUser({ username, name, role: 'admin', password, mustChangePassword: true });
    auth.audit({ user: null, visitId: null, action: 'account.bootstrap_admin', result: 'allowed', detail: `user:${user.id}` });
    console.info(`Pakka: created the first admin "${username}" from PAKKA_BOOTSTRAP_ADMIN_*; the app suggests changing the password after sign-in.`);
    return 'created';
  } catch (error) {
    // A weak password or a taken username must not stop the server; say why, without the password.
    console.error(`Pakka: could not create the first admin from PAKKA_BOOTSTRAP_ADMIN_*: ${error instanceof AuthError ? error.message : 'unexpected error'}`);
    return 'refused';
  } finally {
    if (!store) auth.close();
  }
}

const DEMO_STAFF = [
  { username: 'doctor', name: 'Demo doctor', role: 'doctor' },
  { username: 'nurse', name: 'Demo nurse', role: 'nurse' },
  { username: 'desk', name: 'Demo Ayushman desk', role: 'desk' },
] as const;

/**
 * Demo logins for judges on a hosted synthetic demo whose database resets on every restart (free hosting has no disk).
 * With PAKKA_BOOTSTRAP_DEMO_STAFF=1 and the bootstrap admin password set, it creates the `doctor`, `nurse` and `desk`
 * accounts with that password when they are missing. Synthetic mode only; existing accounts are never changed; the
 * password is never logged. Returns the usernames it created.
 */
export function bootstrapDemoStaff(env: Record<string, string | undefined> = process.env, store?: AuthStore): string[] {
  if (env.PAKKA_BOOTSTRAP_DEMO_STAFF?.trim() !== '1') return [];
  const password = env.PAKKA_BOOTSTRAP_ADMIN_PASSWORD;
  if (!password) return [];
  if ((env.PAKKA_DATA_MODE?.trim() || 'synthetic') !== 'synthetic') {
    console.error('Pakka: PAKKA_BOOTSTRAP_DEMO_STAFF is ignored outside synthetic mode.');
    return [];
  }
  const auth = store ?? new AuthStore();
  const created: string[] = [];
  try {
    const existing = new Set(auth.listUsers().map(user => user.username));
    for (const staff of DEMO_STAFF) {
      if (existing.has(staff.username)) continue;
      try {
        const user = auth.createUser({ ...staff, password, mustChangePassword: false });
        auth.audit({ user: null, visitId: null, action: 'account.bootstrap_demo_staff', result: 'allowed', detail: `user:${user.id}` });
        created.push(staff.username);
      } catch (error) {
        console.error(`Pakka: could not create the demo ${staff.role} login: ${error instanceof AuthError ? error.message : 'unexpected error'}`);
      }
    }
    if (created.length) console.info(`Pakka: created synthetic demo logins: ${created.join(', ')} (password: the bootstrap admin's).`);
    return created;
  } finally {
    if (!store) auth.close();
  }
}
