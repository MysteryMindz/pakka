// Explicit, synthetic-only bootstrap for a disposable judge demo. No default accounts in normal startup.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

/** Existing registrations win even if their seed marker was lost or their date is yesterday. */
export function hasRegistrations(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const table = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'registrations'").get();
    return Boolean(table && db.prepare('SELECT 1 FROM registrations LIMIT 1').get());
  } finally { db.close(); }
}

export function demoSettings(env = process.env) {
  if ((env.PAKKA_DATA_MODE || 'synthetic') !== 'synthetic') throw new Error('Demo seeding is allowed only in synthetic mode.');
  const password = env.PAKKA_DEMO_PASSWORD ?? '';
  if (password.length < 14) throw new Error('Set PAKKA_DEMO_PASSWORD to at least 14 characters in hosting secrets.');
  const url = new URL(env.PAKKA_SEED_ORIGIN || `http://127.0.0.1:${env.PORT || 3000}`);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.protocol !== 'http:') throw new Error('Demo bootstrap accepts only a local HTTP server.');
  return { password, origin: url.origin, db: env.PAKKA_DB_PATH?.trim() || resolve('data', 'pakka.db') };
}

export async function seedDemo(env = process.env) {
  const settings = demoSettings(env);
  // Check the running server before writing any account to a database.
  const configResponse = await fetch(`${settings.origin}/api/config`);
  if (!configResponse.ok || (await configResponse.json()).dataMode !== 'synthetic') throw new Error('The running server must be in synthetic mode.');
  const { AuthStore } = await import('../src/server/auth-store.ts');
  const store = new AuthStore(settings.db);
  try {
    for (const role of ['admin', 'doctor', 'nurse', 'desk']) {
      const username = `demo.${role}`;
      const existing = store.listUsers().find(user => user.username === username);
      if (existing && (existing.role !== role || existing.disabled || existing.mustChangePassword)) throw new Error(`Demo account ${username} has incompatible settings. Use a dedicated demo database.`);
      if (!existing) store.createUser({ username, name: `Demo ${role}`, role, password: settings.password, mustChangePassword: false });
    }
  } finally { store.close(); }

  let cookie = '';
  async function api(path, body) {
    const response = await fetch(`${settings.origin}${path}`, { method: body === undefined ? 'GET' : 'POST',
      headers: { Origin: settings.origin, 'content-type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const result = await response.json();
    if (!response.ok) throw new Error(`${path}: ${result.error || response.status}`);
    if (path === '/api/auth/login') cookie = response.headers.getSetCookie().map(item => item.split(';')[0]).join('; ');
    return result;
  }
  await api('/api/auth/login', { username: 'demo.desk', password: settings.password });
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const marker = `${settings.db}.demo.json`;
  if (hasRegistrations(settings.db)) {
    console.log('Synthetic registrations already exist; keeping existing visits without adding samples.');
    return;
  }
  try {
    const saved = JSON.parse(readFileSync(marker, 'utf8'));
    if (saved.complete === true) { console.log('Synthetic demo was already initialized; no new samples added.'); return; }
  } catch { /* A fresh database needs sample visits. */ }

  const consent = await api('/api/consent?lang=en');
  const visits = [];
  for (const [name, age, sex, mobile, place, problem, duration] of [
    ['Demo Leela Raman', '52', 'female', '9000000001', 'Chennai Tamil Nadu', 'fever', '4 days'],
    ['Demo Ramesh Kumar', '72', 'male', '9000000002', 'Chennai Tamil Nadu', 'knee pain', '2 days'],
  ]) {
    let turn = await api('/api/registration/turn', { language: 'en', exactText: '', actionId: randomUUID(), consent: { version: consent.version, language: 'en', accepted: true } });
    for (const exactText of [`My name is ${name}`, age, sex, mobile, place, problem, duration]) {
      turn = await api('/api/registration/turn', { sessionId: turn.sessionId, language: 'en', exactText, actionId: randomUUID() });
      if (turn.error || turn.warning) throw new Error('Synthetic sample registration was refused; inspect the sample input.');
    }
    if (!turn.readback) throw new Error('Synthetic sample did not reach read-back.');
    const receipt = await api('/api/registration', { sessionId: turn.sessionId, actionId: randomUUID(), syntheticAcknowledged: true });
    // Patient credentials are intentionally not written to the marker or logs.
    visits.push({ encounterId: receipt.encounterId, token: receipt.token });
  }
  mkdirSync(dirname(marker), { recursive: true });
  writeFileSync(marker, JSON.stringify({ complete: true, day, visits }, null, 2), { mode: 0o600 });
  console.log(`Prepared ${visits.length} synthetic visits for ${day}. Staff IDs: demo.doctor, demo.nurse, demo.desk, demo.admin. Password is the configured hosting secret.`);
}

if (process.argv[1] && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  seedDemo().catch(error => { console.error(error.message); process.exitCode = 1; });
}
