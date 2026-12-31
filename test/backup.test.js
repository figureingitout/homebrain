import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, readdir } from 'node:fs/promises';
import { register } from '../helper/features/backup.js';
import { createBackup } from '../src/backup.js';
import { addMemory, loadMemories } from '../src/memory.js';
import { chatStore, memoryStore } from './fakes.js';

// Stands in for the helper's core: matches the path and hands over { params, body }.
async function pc() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'hb-'));
  const routes = [];
  register({ dataDir: dir, log() {}, route: (method, p, handler) => routes.push({ method, parts: p.split('/'), handler }) });
  const net = { up: true };
  const helperFetch = async (url, { method = 'GET', body } = {}) => {
    if (!net.up) throw new Error('offline');
    const parts = url.split('/');
    const r = routes.find((x) => x.method === method && x.parts.length === parts.length
      && x.parts.every((q, i) => q[0] === ':' || q === parts[i]));
    if (!r) return new Response('{}', { status: 404 });
    const params = {};
    r.parts.forEach((q, i) => { if (q[0] === ':') params[q.slice(1)] = decodeURIComponent(parts[i]); });
    try { return Response.json(await r.handler({ params, body: body && JSON.parse(body) })); }
    catch (e) { return new Response('{}', { status: e.status || 500 }); }
  };
  return { chatDir: path.join(dir, 'backup', 'chats'), net, helperFetch };
}
function phone(helperFetch) {
  const store = memoryStore();
  const chats = chatStore(store);
  return { store, chats, backup: createBackup({ store, chats, helperFetch }) };
}
const messages = [{ id: 'a', role: 'user', content: 'héllo', image: 'abc' }, { id: 'b', role: 'assistant', content: 'hi', sources: [{ title: 't', url: 'https://a.com' }] }];

test('a new phone gets everything back', async () => {
  const p = await pc();
  const old = phone(p.helperFetch);
  await old.chats.saveIndex([{ id: 'c1', title: 'One' }]);
  await old.chats.saveChat('c1', messages);
  await addMemory(old.store, 'Likes tea');
  await old.store.setItem('assistants', JSON.stringify([{ id: 'x', name: 'Coder' }]));
  await old.store.setItem('projects', JSON.stringify([{ id: 'p', name: 'House', files: [{ text: 'plan' }] }]));
  await old.backup.sync();
  assert.equal(await old.backup.waiting(), 0);

  const fresh = phone(p.helperFetch);
  assert.equal(await fresh.backup.restore(), 1);
  assert.deepEqual(await fresh.chats.loadChat('c1'), messages);
  assert.equal((await loadMemories(fresh.store))[0].text, 'Likes tea');
  assert.match(await fresh.store.getItem('assistants'), /Coder/);
  assert.match(await fresh.store.getItem('projects'), /plan/);
  assert.equal(await fresh.backup.restore(), 0);
});

test('changes wait while the PC is off, and an empty new phone deletes nothing', async () => {
  const p = await pc();
  const a = phone(p.helperFetch);
  await a.chats.saveIndex([{ id: 'c1', title: 'One' }]);
  await a.chats.saveChat('c1', messages);
  p.net.up = false;
  await a.backup.chatSaved('c1');
  await assert.rejects(a.backup.sync());
  assert.equal(await a.backup.waiting(), 1);
  p.net.up = true;
  await a.backup.sync();
  await phone(p.helperFetch).backup.sync();
  assert.deepEqual(await readdir(p.chatDir), ['c1.json']);
  await a.backup.chatDeleted('c1');
  await a.backup.sync();
  assert.deepEqual(await readdir(p.chatDir), []);
});

test('restore keeps the phone copy, and skips a chat that is waiting to be deleted', async () => {
  const p = await pc();
  const a = phone(p.helperFetch);
  await a.chats.saveIndex([{ id: 'c1', title: 'One' }, { id: 'c2', title: 'Two' }]);
  await a.backup.sync();
  await a.chats.saveChat('c1', messages);
  await a.chats.saveIndex([{ id: 'c1', title: 'Renamed' }]);
  await a.backup.chatDeleted('c2');
  assert.equal(await a.backup.restore(), 0);
  assert.deepEqual(await a.chats.loadIndex(), [{ id: 'c1', title: 'Renamed' }]);
  assert.equal((await a.chats.loadChat('c1')).length, 2);
});

test('refuses odd names and things that are not chats', async () => {
  const { helperFetch } = await pc();
  const status = async (...a) => (await helperFetch(...a)).status;
  assert.equal(await status('/backup/chats/..%2Fmemories'), 400);
  assert.equal(await status('/backup/docs/settings'), 404);
  assert.equal(await status('/backup/chats/c1', { method: 'PUT', body: '{"entry":{"id":"c2"},"messages":[]}' }), 400);
});

test('a new phone adding a memory before restoring does not wipe the ones on the PC', async () => {
  const p = await pc();
  const old = phone(p.helperFetch);
  await addMemory(old.store, 'Likes tea');
  await old.backup.sync();
  const fresh = phone(p.helperFetch);
  await addMemory(fresh.store, 'Has a dog');
  await fresh.backup.listChanged('memories');
  assert.equal(await fresh.backup.sync(), true);
  const again = phone(p.helperFetch);
  await again.backup.restore();
  assert.deepEqual((await loadMemories(again.store)).map((m) => m.text).sort(), ['Has a dog', 'Likes tea']);
});
