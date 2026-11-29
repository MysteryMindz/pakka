// One-time server command to create a staff account (the first admin, or test accounts).
// Never exposed to the browser. The password is read from PAKKA_NEW_PASSWORD or the first line of
// standard input, never from a command-line argument (which would land in shell history).
//
//   $env:PAKKA_NEW_PASSWORD = '...'; npm run create-user -- --username admin --name "Asha Admin" --role admin
//   echo <password> | npm run create-user -- --username dr.meera --name "Dr Meera" --role doctor --must-change
//   npm run create-user -- --role patient --name "Ramesh Nayak" --visit SYN-OPD-...   (test patients; ID is generated)
import { resolve } from 'node:path';
import { AuthStore, staffRoles } from '../src/server/auth-store.ts';

function argument(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function readPassword() {
  if (process.env.PAKKA_NEW_PASSWORD) return process.env.PAKKA_NEW_PASSWORD;
  if (process.stdin.isTTY) return undefined;
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  return input.split(/\r?\n/)[0];
}

const username = argument('username');
const name = argument('name');
const role = argument('role');
const visit = argument('visit');
const db = argument('db') ?? (process.env.PAKKA_DB_PATH?.trim() || resolve(process.cwd(), 'data', 'pakka.db'));
const patient = role === 'patient';
if (!name || (patient ? !visit : !username || !staffRoles.includes(role))) {
  console.error(`Usage: npm run create-user -- --username <name> --name "<full name>" --role <${staffRoles.join('|')}> [--must-change] [--db <path>]`);
  console.error('   or: npm run create-user -- --role patient --name "<full name>" --visit <encounterId> [--db <path>]');
  console.error('Password: set PAKKA_NEW_PASSWORD, or pipe it on standard input.');
  process.exit(2);
}
const password = await readPassword();
if (!password) {
  console.error('No password given. Set PAKKA_NEW_PASSWORD or pipe it on standard input.');
  process.exit(2);
}

const store = new AuthStore(db);
try {
  const user = patient
    ? store.createPatientWithPassword(visit, name, password)
    : store.createUser({ username, name, role, password, mustChangePassword: process.argv.includes('--must-change') });
  console.log(`Created ${user.role} "${user.username}" (${user.id})${patient ? ` for visit ${visit}` : ''}${user.mustChangePassword ? '; must change password at first login' : ''}.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  store.close();
}
