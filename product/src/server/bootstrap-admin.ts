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
