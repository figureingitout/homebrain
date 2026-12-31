// Checks this PC for HomeBrain without changing anything, and prints a report that is safe to share:
// no file names, app names or addresses. Started by check-pc.ps1.
import fs from 'node:fs';
import { makeFiles } from './files.js';
import { runWindows } from './windows.js';

const OLLAMA = process.env.OLLAMA || 'http://127.0.0.1:11434';
const say = (name, value) => console.log(name + ': ' + (typeof value === 'string' ? value : JSON.stringify(value)));
async function step(name, work) {
  const start = Date.now();
  try { say(name, await work()); } catch (e) { say(name, 'FAILED, ' + String(e.message).replace(/https?:\/\/\S+/g, '(link)').split('\n')[0]); }
  return Date.now() - start;
}
const post = (url, body) => fetch(OLLAMA + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });

let folders = {};
await step('Folders', async () => {
  folders = await runWindows('folders');
  return Object.entries(folders).map(([n, p]) => n + (p && fs.existsSync(p) ? ' found' : ' MISSING') + (/onedrive/i.test(p) ? ' (OneDrive)' : '')).join(', ');
});
await step('PC status', () => runWindows('status'));
for (const [label, name, key] of [['Open apps', 'openApps', 'pid'], ['Installed apps', 'installedApps', 'id']]) {
  await step(label, async () => { const l = [].concat(await runWindows(name)); return l.length + ' listed, ' + l.filter((x) => x.name && x[key]).length + ' complete'; });
}
const took = await step('Finding PDFs', async () => { const r = await makeFiles(folders).find({ kind: 'pdf' }); return { total: r.total, finished: r.complete }; });
say('Finding PDFs took', (took / 1000).toFixed(1) + ' s');
await step('Ollama version', async () => (await (await fetch(OLLAMA + '/api/version', { signal: AbortSignal.timeout(10000) })).json()).version);
await step('Models', async () => {
  const { models } = await (await fetch(OLLAMA + '/api/tags', { signal: AbortSignal.timeout(10000) })).json();
  const out = [];
  for (const m of models) out.push(m.name + ' [' + ((await (await post('/api/show', { model: m.name })).json()).capabilities || []).join(', ') + ']');
  return out.join('; ');
});
await step('Web search', async () => {
  const r = await post('/api/experimental/web_search', { query: 'Ollama', max_results: 1 });
  return r.status + (r.ok ? ' ready' : r.status === 401 ? ' Ollama is not signed in' : r.status === 404 ? ' Ollama needs an update' : '');
});
console.log('\nHow well each model picks the right action (this can take a while):');
try { await import('./check-models.js'); } catch (e) { say('Model test', 'FAILED, ' + e.message); }
