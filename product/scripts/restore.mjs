// Restore an encrypted Pakka backup (docs/api-contract-auth.md A10). STOP THE SERVER FIRST.
//   npm run restore -- <backup.pkb> [--to <database path>] [--force]
// Decrypts with PAKKA_DATA_KEY, checks the database is intact, then puts it in place. An existing
// database is kept unless --force is given (and is then moved aside, not deleted).
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dataKey, openBytes } from '../src/server/data-crypto.ts';

const arg = name => { const i = process.argv.indexOf(`--${name}`); return i === -1 ? undefined : process.argv[i + 1]; };
const file = process.argv.slice(2).find((value, index, all) => !value.startsWith('--') && all[index - 1] !== '--to');
const target = arg('to') ?? (process.env.PAKKA_DB_PATH?.trim() || resolve(process.cwd(), 'data', 'pakka.db'));
const force = process.argv.includes('--force');

if (!file || !existsSync(file)) { console.error('Usage: npm run restore -- <backup.pkb> [--to <database path>] [--force]'); process.exit(2); }
let key;
try { key = dataKey(); } catch (error) { console.error(error.message); process.exit(2); }
if (!key) { console.error('Set PAKKA_DATA_KEY (the key the backup was made with).'); process.exit(2); }
if (existsSync(target) && !force) { console.error(`${target} already exists. Stop the server, then re-run with --force to replace it (it is kept as a .before-restore copy).`); process.exit(2); }

const staging = `${target}.restoring`;
try {
  const bytes = openBytes(readFileSync(file), 'backup', key);
  writeFileSync(staging, bytes);
  const db = new DatabaseSync(staging);
  try {
    const result = db.prepare('PRAGMA integrity_check').get();
    if (Object.values(result)[0] !== 'ok') throw new Error('The restored database failed its integrity check.');
  } finally { db.close(); }
  if (existsSync(target)) renameSync(target, `${target}.before-restore-${Date.now()}`);
  renameSync(staging, target);
  console.log(`Restored ${file} to ${target}. Start the server again.`);
} catch (error) {
  rmSync(staging, { force: true });
  console.error(`Restore failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
