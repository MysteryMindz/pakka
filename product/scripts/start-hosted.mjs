// Optional demo bootstrap is opt-in; ordinary keyless startup remains unchanged.
import { spawn } from 'node:child_process';
import { demoSettings, seedDemo } from './seed-demo.mjs';

const demo = process.env.PAKKA_DEMO_SEED === '1';
if (demo) demoSettings(); // Fail before serving if a demo configuration is unsafe/incomplete.
const port = process.env.PORT || '3000';
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', port, '-H', '0.0.0.0'], { stdio: 'inherit', env: process.env });
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { stopping = true; server.kill(signal); });
server.on('error', error => { console.error(error.message); process.exitCode = 1; });
server.on('exit', code => { process.exit(code ?? (stopping ? 0 : 1)); });
if (demo) {
  try {
    let ready = false;
    for (let attempt = 0; attempt < 60 && server.exitCode === null; attempt++) {
      try { ready = (await fetch(`http://127.0.0.1:${port}/api/config`)).ok; } catch { /* Wait for startup. */ }
      if (ready) break;
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    if (!ready) throw new Error('Server did not become ready for synthetic demo bootstrap.');
    await seedDemo();
  } catch (error) {
    console.error(`Demo bootstrap failed: ${error.message}`);
    process.exitCode = 1;
    server.kill('SIGTERM');
  }
}
