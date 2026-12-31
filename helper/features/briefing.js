// A morning summary on the topics picked in the app. It is written on the PC from a web search.
import path from 'node:path';
import { answer } from '../../src/answer.js';
import { readJson, writeJson } from '../core.js';
import { createNotifier } from '../notify.js';

const LATE_HOURS = 6; // If the PC was off at the set time, it still writes one when it's back within this long.
const KEEP = 14;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const OFF = { on: false, time: '07:30', topics: [], model: '' };
const dayOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

export function due(plan, lastDay, now) {
  if (!plan.on || !plan.topics.length || !plan.model || lastDay === dayOf(now)) return false;
  const [h, m] = plan.time.split(':').map(Number);
  const late = (now - new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m)) / 36e5;
  return late >= 0 && late < LATE_HOURS;
}

export function checkPlan(p) {
  const topics = Array.isArray(p.topics) ? p.topics.map((t) => String(t).replace(/\s+/g, ' ').trim().slice(0, 100)).filter(Boolean).slice(0, 8) : [];
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time || '')) fail(400, 'Pick a time.');
  if (p.on && !topics.length) fail(400, 'Add a topic first.');
  return { on: !!p.on, time: p.time, topics, model: String(p.model || '') };
}

export function register({ route, dataDir, log, ollama }, { notifier = createNotifier({ dataDir, log }), now = () => new Date(), everyMs = 30000 } = {}) {
  const planFile = path.join(dataDir, 'briefing.json');
  const listFile = path.join(dataDir, 'briefings.json');
  const plan = () => ({ ...OFF, ...readJson(planFile) });
  const list = () => readJson(listFile) || { lastDay: '', items: [] };
  let writing = null;

  async function write() {
    const p = plan();
    const at = now();
    // Each topic gets its own search, so one busy topic can't crowd out the rest.
    const parts = [];
    const sources = [];
    let trouble = '';
    for (const topic of p.topics) {
      let text = '';
      try {
        const found = await answer({
          address: ollama, model: p.model, search: true, memory: false, fetchFn: fetch, now: at, signal: AbortSignal.timeout(10 * 60000),
          messages: [{ role: 'user', content: `Search the web for the latest on "${topic}" and tell me what is new since yesterday in two or three short bullet points. Say so if there is nothing new. No heading, no introduction.` }],
          onText: (x) => { text += x; },
        });
        trouble = found.searchError || trouble;
        // Each answer counts its sources from 1, so move its numbers along to fit one list.
        const base = sources.length;
        sources.push(...found.sources);
        text = text.replace(/^\s*<think>[\s\S]*?<\/think>/, '').trim().replace(/\[(\d{1,2})\](?!\()/g, (all, n) => (found.sources[n - 1] ? '[' + (base + Number(n)) + ']' : ''));
      } catch (e) { trouble = e.message; }
      parts.push('## ' + topic + '\n\n' + (text || "I couldn't get this one today."));
    }
    const item = { id: 'brief-' + at.getTime().toString(36), at: at.getTime(), model: p.model, content: parts.join('\n\n'), sources, searchError: trouble || undefined };
    const saved = list();
    writeJson(listFile, { ...saved, items: [item, ...saved.items].slice(0, KEEP) });
    await notifier.send({ title: 'HomeBrain', body: 'Your briefing is ready.', data: { briefing: item.id } });
    return item;
  }
  const start = () => (writing ||= write().catch((e) => log({ type: 'error', message: 'Briefing: ' + e.message })).finally(() => { writing = null; }));

  function check() {
    const saved = list();
    if (writing || !due(plan(), saved.lastDay, now())) return;
    // Marked before it starts, so a crash can't make it try all morning.
    writeJson(listFile, { ...saved, lastDay: dayOf(now()) });
    start();
  }
  setInterval(check, everyMs).unref();

  route('GET', '/briefing', () => ({ ...plan(), writing: !!writing }));
  route('PUT', '/briefing', ({ body }) => { const p = checkPlan(body); writeJson(planFile, p); return p; });
  route('POST', '/briefing/now', () => {
    const p = plan();
    if (!p.topics.length || !p.model) fail(400, 'Add a topic first.');
    start();
    return { ok: true };
  });
  // Briefings newer than ?after= (a time in milliseconds), oldest first.
  route('GET', '/briefing/items', ({ query }) => ({ items: list().items.filter((b) => b.at > (Number(query.get('after')) || 0)).reverse() }));
}
