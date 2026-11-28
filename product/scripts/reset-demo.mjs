const origin = process.argv[2] ?? 'http://127.0.0.1:3000';
const url = new URL(origin);

if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
  throw new Error('The reset helper only accepts a local server. Use the synthetic case reset button otherwise.');
}

const response = await fetch(new URL('/api/demo/reset', url), { method: 'POST' });
if (!response.ok) throw new Error(`Synthetic reset failed: HTTP ${response.status}`);
const snapshot = await response.json();
console.log(`Reset ${snapshot.encounter.id} to revision ${snapshot.encounter.revision}.`);
