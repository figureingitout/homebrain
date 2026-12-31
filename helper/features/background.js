// Writes answers on the PC, so they finish even when the app is closed. The phone listens in while it
// can, picks up where it left off when it returns, and deletes the answer here once it has it.
import fs from 'node:fs';
import path from 'node:path';
import { answer } from '../../src/answer.js';
import { readJson, writeJson } from '../core.js';
import { createNotifier } from '../notify.js';

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const KEEP_DAYS = 7;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

export function register({ route, dataDir, log, ollama }, { notifier = createNotifier({ dataDir, log }), graceMs = 8000 } = {}) {
  const dir = path.join(dataDir, 'answers');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) {
    const file = path.join(dir, f);
    if (Date.now() - fs.statSync(file).mtimeMs > KEEP_DAYS * 864e5) fs.rmSync(file, { force: true });
  }
  const jobs = new Map(); // id: { events, done, stop, wake }
  const fileOf = (id) => path.join(dir, id + '.json');

  // A finished answer survives a restart of the helper. One that was cut off by it does not.
  function find(id) {
    if (!ID.test(id)) fail(400, 'Bad answer id.');
    if (!jobs.has(id)) {
      const events = readJson(fileOf(id));
      if (events) jobs.set(id, { events, done: true, stop: new AbortController(), wake: new Set() });
    }
    return jobs.get(id);
  }

  async function write(id, job, request, chatId) {
    const add = (event) => { job.events.push(event); job.wake.forEach((f) => f()); };
    let end;
    try {
      const { model, messages, options, search, memory, memories, capabilities } = request;
      const found = await answer({
        address: ollama, model, messages, options, search: !!search, memory: !!memory, memories: memories || [], capabilities,
        fetchFn: fetch, signal: job.stop.signal,
        onText: (text) => add({ text }), onThinking: (thinking) => add({ thinking }), onActivity: (activity) => add({ activity }),
      });
      end = { done: found };
    } catch (e) {
      if (job.stop.signal.aborted) return;
      end = { failed: e.message, fromOllama: !!e.fromOllama };
    }
    writeJson(fileOf(id), [...job.events, end]);
    job.done = true;
    add(end);
    // A closed app can look connected for a while, so the sign that it has the answer is that it deleted it.
    setTimeout(() => {
      if (jobs.get(id) !== job) return;
      notifier.send({ title: 'HomeBrain', body: end.done ? 'Your answer is ready.' : "Your answer couldn't be finished.", data: { chatId } });
      if (!job.wake.size) jobs.delete(id); // It is on disk now.
    }, graceMs).unref();
  }

  route('POST', '/answers', ({ body }) => {
    const { id, chatId, request } = body;
    if (find(id)) return { ok: true }; // Sent twice because the first reply got lost.
    if (!ID.test(chatId || '') || !request || typeof request.model !== 'string' || !Array.isArray(request.messages)) fail(400, 'Not a question.');
    const job = { events: [], done: false, stop: new AbortController(), wake: new Set() };
    jobs.set(id, job);
    write(id, job, request, chatId);
    return { ok: true };
  }, { maxBytes: 200 * 1024 * 1024 });

  // One event per line, starting at ?from=. Blank lines keep the connection open during a long think.
  route('GET', '/answers/:id', ({ params, query, req, res }) => {
    const job = find(params.id) || fail(404, 'That answer is no longer on the PC.');
    let next = Math.max(0, Number(query.get('from')) || 0);
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' });
    const push = () => {
      while (next < job.events.length) res.write(JSON.stringify(job.events[next++]) + '\n');
      if (job.done) { finish(); res.end(); }
    };
    const beat = setInterval(() => res.write('\n'), 10000);
    const finish = () => { clearInterval(beat); job.wake.delete(push); };
    res.on('close', finish);
    job.wake.add(push);
    push();
  });

  route('DELETE', '/answers/:id', ({ params }) => {
    const job = find(params.id);
    if (job) {
      job.stop.abort();
      jobs.delete(params.id);
      job.done = true;
      job.wake.forEach((f) => f());
      fs.rmSync(fileOf(params.id), { force: true });
    }
    return { ok: true };
  });

  route('GET', '/push', () => notifier.state());
  route('PUT', '/push', ({ body }) => { notifier.setToken(body.token); return notifier.state(); });
}
