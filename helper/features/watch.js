// "Watch and tell me": alerts when a long download finishes, a drive is nearly full or a web page changes.
// Alerts use general words, because they pass through Apple. The details stay here for the app to fetch.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { readPage } from '../../src/webpage.js';
import { readJson, writeJson } from '../core.js';
import { createNotifier } from '../notify.js';
import { runWindows } from '../windows.js';

const LONG_MS = 60000; // Shorter downloads finish while you're still looking at them.
const FULL = 0.1; // Alert below 10% free, and not again until 12% is free.
const CLEAR = 0.12;
const MAX_PAGES = 20;
const KEEP = 50;
const PARTIAL = /\.(crdownload|part|partial|download|opdownload)$/i;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const linesOf = (text) => [...new Set(text.split('\n').map((l) => l.trim()).filter(Boolean))];

// Compares two looks at a folder. seen holds when each unfinished download first showed up.
export function finished(before, now, seen, at) {
  const long = Object.entries(seen).some(([name, since]) => !(name in now) && at - since >= LONG_MS);
  const next = {};
  for (const name of Object.keys(now)) if (PARTIAL.test(name)) next[name] = seen[name] ?? at;
  // Firefox puts an empty file there first and fills it at the end.
  const files = long ? Object.keys(now).filter((n) => !PARTIAL.test(n) && now[n] > 0 && !before[n]) : [];
  return { files, seen: next };
}

// Parts that differ between two looks a moment apart, such as ads and clocks, don't count as a change.
export function pageChange(saved, a, b) {
  const second = new Set(b);
  const stable = a.filter((l) => second.has(l));
  const either = new Set([...a, ...b]);
  const old = new Set(saved);
  return { stable, added: stable.filter((l) => !old.has(l)), removed: saved.filter((l) => !either.has(l)) };
}

export function register({ route, dataDir, log }, {
  notifier = createNotifier({ dataDir, log }), run = runWindows, read = (url) => readPage(url, fetch), now = Date.now,
  timers = true, downloadsDir,
} = {}) {
  const file = path.join(dataDir, 'watch.json');
  const load = () => ({ downloads: false, drives: false, pages: [], full: [], alerts: [], ...readJson(file) });
  const change = (fn) => { const s = load(); fn(s); writeJson(file, s); return s; };
  const view = (s = load()) => ({ downloads: s.downloads, drives: s.drives, pages: s.pages.map(({ lines, ...p }) => p), alerts: s.alerts });

  async function alert(kind, title, body, extra = {}) {
    const id = crypto.randomBytes(6).toString('hex');
    change((s) => { s.alerts = [{ id, at: now(), kind, title, ...extra }, ...s.alerts].slice(0, KEEP); });
    await notifier.send({ title: 'HomeBrain', body, data: { alert: id } });
  }

  let before = null; let seen = {};
  async function lookDownloads() {
    if (!load().downloads) { before = null; seen = {}; return; }
    downloadsDir ||= (await run('folders')).Downloads;
    const here = {};
    for (const e of await fs.promises.readdir(downloadsDir, { withFileTypes: true })) {
      // A download can vanish between the two calls.
      if (e.isFile() || PARTIAL.test(e.name)) here[e.name] = await fs.promises.stat(path.join(downloadsDir, e.name)).then((x) => x.size, () => 0);
    }
    const r = finished(before || here, here, seen, now());
    before = here; seen = r.seen;
    for (const name of r.files) await alert('download', name + ' finished downloading', 'A download finished on your PC.');
  }

  async function lookDrives() {
    if (!load().drives) return;
    for (const d of [].concat((await run('status')).disks || [])) {
      const free = d.totalGB ? d.freeGB / d.totalGB : 1;
      const told = load().full.includes(d.drive);
      if (free < FULL && !told) {
        change((s) => { s.full.push(d.drive); });
        await alert('drive', `Drive ${d.drive} has ${d.freeGB} GB left of ${d.totalGB} GB`, 'A drive on your PC is nearly full.');
      } else if (free >= CLEAR && told) change((s) => { s.full = s.full.filter((x) => x !== d.drive); });
    }
  }

  async function lookPage(id) {
    const p = load().pages.find((x) => x.id === id);
    if (!p) return;
    const save = (fields) => change((s) => { const x = s.pages.find((y) => y.id === id); if (x) Object.assign(x, fields); });
    try {
      const a = linesOf((await read(p.url)).text);
      const same = a.length === p.lines.length && a.every((l) => p.lines.includes(l));
      if (same) return void save({ checked: now(), problem: undefined });
      const r = pageChange(p.lines, a, linesOf((await read(p.url)).text));
      save({ checked: now(), problem: undefined, lines: r.stable });
      // Removed while it was being read: say nothing.
      if ((r.added.length || r.removed.length) && load().pages.some((x) => x.id === id)) {
        await alert('page', p.name + ' changed', 'A web page you watch has changed.', { url: p.url, added: r.added.slice(0, 5).map((l) => l.slice(0, 200)) });
      }
    } catch (e) { save({ checked: now(), problem: e.message }); }
  }
  async function lookPages() { for (const p of load().pages) await lookPage(p.id); }

  // One at a time, and trouble in one look never stops the next.
  const every = (ms, look, name) => {
    let busy = false;
    const go = async () => {
      if (busy) return;
      busy = true;
      try { await look(); } catch (e) { log({ type: 'error', message: name + ': ' + e.message }); } finally { busy = false; }
    };
    setInterval(go, ms).unref();
  };
  if (timers) {
    every(15000, lookDownloads, 'Watching downloads');
    every(30 * 60000, lookDrives, 'Watching drives');
    every(30 * 60000, lookPages, 'Watching pages');
  }

  route('GET', '/watch', () => view());
  route('PUT', '/watch', ({ body }) => {
    const s = change((x) => { for (const k of ['downloads', 'drives']) if (typeof body[k] === 'boolean') x[k] = body[k]; });
    if (body.drives === true) lookDrives().catch((e) => log({ type: 'error', message: 'Watching drives: ' + e.message }));
    return view(s);
  });
  route('POST', '/watch/pages', async ({ body }) => {
    let url;
    try { url = new URL(/^https?:\/\//i.test(body.url) ? body.url : 'https://' + body.url).href; } catch { fail(400, 'That is not a web address.'); }
    const s = load();
    if (s.pages.some((p) => p.url === url)) fail(409, "You're already watching that page.");
    if (s.pages.length >= MAX_PAGES) fail(409, 'That is the most pages it can watch. Remove one first.');
    let a; let b;
    try { a = await read(url); b = await read(url); } catch (e) { fail(422, e.message); }
    const { stable } = pageChange([], linesOf(a.text), linesOf(b.text));
    if (!stable.length) fail(422, 'That page is different every time, so changes would not mean anything.');
    return view(change((x) => { x.pages.push({ id: crypto.randomBytes(6).toString('hex'), url, name: a.title.slice(0, 100), lines: stable, checked: now() }); }));
  });
  route('DELETE', '/watch/pages/:id', ({ params }) => view(change((s) => { s.pages = s.pages.filter((p) => p.id !== params.id); })));

  return { lookDownloads, lookDrives, lookPages };
}
