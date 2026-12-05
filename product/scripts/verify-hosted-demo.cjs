const { spawn, execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const assert = require('node:assert/strict');
process.chdir(path.resolve(__dirname, '..'));
const env = { ...process.env, PAKKA_DATA_MODE: 'synthetic', PAKKA_DEMO_SEED: '1', PAKKA_DEMO_PASSWORD: randomUUID(),
  PAKKA_DB_PATH: path.resolve('data', `verify-hosted-${randomUUID()}.db`), PORT: '3221' };
const origin = 'http://127.0.0.1:3221';
let output = '';
const child = spawn(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/start-hosted.mjs'], { env });
child.stdout.on('data', chunk => { output += chunk; });
child.stderr.on('data', chunk => { output += chunk; });
(async () => {
  try {
    for (let i = 0; i < 60 && child.exitCode === null && !output.includes('Prepared 2 synthetic visits'); i++) await new Promise(r => setTimeout(r, 500));
    assert.match(output, /Prepared 2 synthetic visits/);
    const unauthenticated = await fetch(origin + '/api/visits/SYN-IPD-001');
    assert.equal(unauthenticated.status, 401);
    const response = await fetch(origin + '/api/auth/login', { method: 'POST', headers: { Origin: origin, 'content-type': 'application/json' }, body: JSON.stringify({ username: 'demo.doctor', password: env.PAKKA_DEMO_PASSWORD }) });
    assert.equal(response.status, 200);
    const cookie = response.headers.getSetCookie().map(s => s.split(';')[0]).join('; ');
    const visits = await (await fetch(origin + '/api/doctor/visits', { headers: { Cookie: cookie } })).json();
    assert.equal(visits.visits.length, 2);
    const replay = execFileSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/seed-demo.mjs'], { env, encoding: 'utf8' });
    assert.match(replay, /already exist/);
    // Simulate a next-day restart with the marker lost. Persisted registrations still prevent reseeding.
    require('node:fs').unlinkSync(`${env.PAKKA_DB_PATH}.demo.json`);
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(env.PAKKA_DB_PATH);
    db.prepare("UPDATE registrations SET day = '2000-01-01'").run();
    db.close();
    const nextDay = execFileSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/seed-demo.mjs'], { env, encoding: 'utf8' });
    assert.match(nextDay, /already exist/);
    const after = await (await fetch(origin + '/api/doctor/visits?day=2000-01-01', { headers: { Cookie: cookie } })).json();
    assert.equal(after.visits.length, 2);
    console.log('Hosted bootstrap verified: real server login, 2 synthetic worklist visits, idempotent rerun, unauthenticated patient access refused.');
  } finally {
    if (process.platform === 'win32') { try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} }
    else child.kill('SIGTERM');
  }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
