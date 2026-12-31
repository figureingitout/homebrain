import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import http2 from 'node:http2';
import os from 'node:os';
import path from 'node:path';
import { createHelper, startPairing } from '../helper/core.js';
import * as background from '../helper/features/background.js';
import * as briefing from '../helper/features/briefing.js';
import { createNotifier, makeJwt, saveKey } from '../helper/notify.js';
import { createBackground } from '../src/background.js';
import { createHelperClient } from '../src/helperClient.js';
import { memoryStore } from './fakes.js';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f) => { for (let i = 0; i < 200; i++) { if (await f()) return; await pause(10); } throw new Error('Waited too long'); };

// A small Ollama that sends words slowly, and a search that finds one page.
async function ollama(t) {
  const state = { words: ['One ', 'two ', 'three.'], gap: 15, chats: 0 };
  const server = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const say = (m) => res.write(JSON.stringify({ message: m }) + '\n');
    if (req.url === '/api/show') return res.end('{"capabilities":["tools"]}');
    if (req.url.endsWith('web_search')) return res.end(JSON.stringify({ results: [{ title: 'P' + state.chats, url: 'https://a.com/' + state.chats, content: 'x' }] }));
    state.chats++;
    const { tools, messages } = JSON.parse(body);
    if (tools?.some((x) => x.function.name === 'web_search') && messages.at(-1).role !== 'tool') say({ content: '', tool_calls: [{ function: { name: 'web_search', arguments: { query: 'q' } } }] });
    else for (const w of state.words) { say({ content: w }); await pause(state.gap); }
    res.end('{"done":true}\n');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  return { state, url: 'http://127.0.0.1:' + server.address().port };
}

async function setup(t, { clock } = {}) {
  const pc = await ollama(t);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hba-'));
  const sent = [];
  const notifier = { state: () => ({}), setToken() {}, send: async (n) => { sent.push(n); } };
  const features = [
    { register: (c) => background.register(c, { notifier, graceMs: 60 }) },
    { register: (c) => briefing.register(c, { notifier, now: () => clock?.now || new Date(), everyMs: 10 }) },
  ];
  const { server } = createHelper({ dataDir, features, ollama: pc.url, allowIp: () => true });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); server.closeAllConnections(); });
  let token = null;
  const net = { cut: 0 };
  const client = createHelperClient({
    getAddress: async () => 'http://pc:11434', store: { get: async () => token, set: async (v) => { token = v; }, remove: async () => {} },
    fetchFn: (url, o) => fetch(url.replace('http://pc:11435', 'http://127.0.0.1:' + server.address().port), o),
  });
  await client.pair(startPairing(dataDir));
  const store = memoryStore();
  const phone = createBackground({ store, helperFetch: client.helperFetch, waitForScreen: async () => {}, wait: async () => {} });
  const request = { model: 'm', messages: [{ role: 'user', content: 'Count' }] };
  const listen = (id, signal = new AbortController().signal) => {
    const got = { text: '' };
    return phone.follow(id, { signal, onText: (x) => { got.text += x; }, onThinking() {}, onActivity() {} }).then((found) => ({ ...got, found }));
  };
  return { pc, dataDir, sent, client, phone, request, listen, server, net };
}

test('an answer comes through the PC, and nothing is left or announced after the phone has it', async (t) => {
  const s = await setup(t);
  assert.equal(await s.phone.start({ id: 'r1', chatId: 'c1', request: s.request, reply: {} }), true);
  const got = await s.listen('r1');
  assert.equal(got.text, 'One two three.');
  await s.phone.finish('r1');
  await pause(120);
  assert.deepEqual(s.sent, []);
  assert.deepEqual(fs.readdirSync(path.join(s.dataDir, 'answers')), []);
  assert.deepEqual(await s.phone.waiting(), []);
});

test('with the app closed it finishes, tells the phone, and is there on return', async (t) => {
  const s = await setup(t);
  await s.phone.start({ id: 'r2', chatId: 'c2', request: s.request, reply: { id: 'r2' } });
  await until(() => s.sent.length);
  assert.deepEqual(s.sent[0], { title: 'HomeBrain', body: 'Your answer is ready.', data: { chatId: 'c2' } });
  assert.deepEqual(await s.phone.waiting(), [{ id: 'r2', chatId: 'c2', reply: { id: 'r2' } }]);
  assert.equal((await s.listen('r2')).text, 'One two three.');
});

test('a cut connection picks up without repeating words', async (t) => {
  const s = await setup(t);
  s.pc.state.gap = 40;
  await s.phone.start({ id: 'r3', chatId: 'c3', request: s.request, reply: {} });
  const got = s.listen('r3');
  await pause(60);
  s.server.closeAllConnections();
  assert.equal((await got).text, 'One two three.');
});

test('stop ends it on the PC', async (t) => {
  const s = await setup(t);
  s.pc.state.gap = 50;
  await s.phone.start({ id: 'r4', chatId: 'c4', request: s.request, reply: {} });
  const stop = new AbortController();
  const got = s.listen('r4', stop.signal);
  await pause(30); stop.abort();
  await assert.rejects(got);
  await pause(250);
  assert.deepEqual(s.sent, []);
  assert.equal((await s.client.helperFetch('/answers/r4')).status, 404);
});

test('without the helper the phone is told to ask Ollama itself', async () => {
  const phone = createBackground({ store: memoryStore(), helperFetch: async () => { throw new Error('down'); }, waitForScreen: async () => {} });
  assert.equal(await phone.start({ id: 'r5', chatId: 'c', request: {}, reply: {} }), false);
  assert.deepEqual(await phone.waiting(), []);
});

test('the briefing is written once at its time, with one numbered list of sources', async (t) => {
  const clock = { now: new Date(2026, 11, 31, 7, 0) };
  const s = await setup(t, { clock });
  s.pc.state.words = ['- News [1]']; s.pc.state.gap = 1;
  await s.client.helperJson('/briefing', { on: true, time: '07:30', topics: ['Bears', ' AI '], model: 'm' }, { method: 'PUT' });
  await pause(50);
  assert.equal(s.sent.length, 0);
  clock.now = new Date(2026, 11, 31, 7, 31);
  await until(() => s.sent.length);
  await pause(60);
  const { items } = await s.client.helperJson('/briefing/items');
  assert.equal(items.length, 1);
  assert.equal(items[0].content, '## Bears\n\n- News [1]\n\n## AI\n\n- News [2]');
  assert.equal(items[0].sources.length, 2);
  assert.equal((await s.client.helperJson('/briefing/items?after=' + items[0].at)).items.length, 0);
});

test('a late PC still writes it, but not in the evening', () => {
  const plan = { on: true, time: '07:30', topics: ['a'], model: 'm' };
  const at = (h) => new Date(2026, 11, 31, h, 0);
  assert.equal(briefing.due(plan, '2026-12-30', at(7)), false);
  assert.equal(briefing.due(plan, '2026-12-30', at(10)), true);
  assert.equal(briefing.due(plan, '2026-12-31', at(10)), false);
  assert.equal(briefing.due(plan, '2026-12-30', at(19)), false);
  assert.throws(() => briefing.checkPlan({ on: true, time: '07:30', topics: [' '] }));
});

test('notifications are signed for Apple, and a dead phone token is forgotten', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hbn-'));
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const file = path.join(dataDir, 'AuthKey_ABCDE12345.p8');
  fs.writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }));
  saveKey(dataDir, file, 'TEAM123456');
  const [h, p, sig] = makeJwt(JSON.parse(fs.readFileSync(path.join(dataDir, 'apple-push-key.json')))).split('.');
  assert.ok(crypto.verify('sha256', Buffer.from(h + '.' + p), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
  const seen = []; let status = 200;
  const apple = http2.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { seen.push([req.url, req.headers['apns-topic'], JSON.parse(b)]); res.statusCode = status; res.end(status === 200 ? '' : '{"reason":"Unregistered"}'); }); });
  await new Promise((r) => apple.listen(0, r));
  t.after(() => apple.close());
  const n = createNotifier({ dataDir, log() {}, host: 'http://localhost:' + apple.address().port });
  assert.equal(await n.send({ title: 'a', body: 'b' }), false);
  n.setToken('ab'.repeat(32));
  assert.equal(await n.send({ title: 'a', body: 'b', data: { chatId: 'c' } }), true);
  assert.equal(seen[0][0], '/3/device/' + 'ab'.repeat(32));
  assert.equal(seen[0][2].body.chatId, 'c');
  status = 410;
  await n.send({ title: 'a', body: 'b' });
  assert.deepEqual(n.state(), { key: true, phone: false });
});
