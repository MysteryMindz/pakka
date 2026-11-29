// Encrypted backup of the Pakka database (docs/api-contract-auth.md A10).
//   npm run backup                      writes to PAKKA_BACKUP_DIR (or product/data/backups)
//   npm run backup -- --out <folder>
// Takes a consistent snapshot of the live database (SQLite VACUUM INTO), seals the whole file with
// PAKKA_DATA_KEY (AES-256-GCM) and never leaves an unencrypted copy behind. Keep copies off this machine.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dataKey, sealBytes } from '../src/server/data-crypto.ts';

const arg = name => { const i = process.argv.indexOf(`--${name}`); return i === -1 ? undefined : process.argv[i + 1]; };
const dbPath = process.env.PAKKA_DB_PATH?.trim() || resolve(process.cwd(), 'data', 'pakka.db');
const outDir = arg('out') ?? (process.env.PAKKA_BACKUP_DIR?.trim() || resolve(process.cwd(), 'data', 'backups'));

let key;
try { key = dataKey(); } catch (error) { console.error(error.message); process.exit(2); }
if (!key) {
  console.error('Set PAKKA_DATA_KEY first: backups are always encrypted.');
  process.exit(2);
}

mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const snapshot = join(outDir, `.snapshot-${stamp}.db`);
const target = join(outDir, `pakka-backup-${stamp}.pkb`);
try {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try { db.exec(`VACUUM INTO '${snapshot.replace(/'/g, "''")}'`); } finally { db.close(); }
  writeFileSync(target, sealBytes(readFileSync(snapshot), 'backup', key));
  console.log(`Encrypted backup written: ${target}`);
} catch (error) {
  console.error(`Backup failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  rmSync(snapshot, { force: true });
}
