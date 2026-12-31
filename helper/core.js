// The shared part of the PC helper: sign-in, routing and the log.
// Features (helper/features/*.js) add routes; every route except /pair needs the paired phone.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const PORT = 11435;
const PAIR_MINUTES = 10;
const PAIR_TRIES = 5;
const LOG_LIMIT = 2 * 1024 * 1024;

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const same = (a, b) => {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}
// Write beside the file, then swap, so a crash never leaves half a file.
export function writeJson(file, value) {
  const tmp = file + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

// Run on the PC. The code is shown there and typed on the phone.
export function startPairing(dataDir, now = Date.now()) {
  fs.mkdirSync(dataDir, { recursive: true });
  const code = String(crypto.randomInt(0, 1e8)).padStart(8, '0');
  writeJson(path.join(dataDir, 'pairing.json'), { hash: sha(code), expires: now + PAIR_MINUTES * 60000, tries: 0 });
  return code;
}

// Tailscale gives every device an address in 100.64.0.0/10, and only that device can send from it.
export function isTailscale(ip) {
  const p = plainIp(ip).split('.').map(Number);
  return p.length === 4 && p[0] === 100 && p[1] >= 64 && p[1] <= 127;
}
export const plainIp = (ip) => String(ip || '').replace(/^::ffff:/, '');

export function makeLog(dataDir) {
  const file = path.join(dataDir, 'log.jsonl');
  const log = (entry) => {
    if (typeof entry === 'string') entry = { type: 'note', message: entry };
    try {
      if (fs.existsSync(file) && fs.statSync(file).size > LOG_LIMIT) fs.renameSync(file, file + '.old');
      fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n', { mode: 0o600 });
      return true;
    } catch { return false; }
  };
  log.read = (limit = 100) => {
    const lines = [file + '.old', file].flatMap((f) => { try { return fs.readFileSync(f, 'utf8').split('\n'); } catch { return []; } });
    return lines.filter(Boolean).slice(-limit).reverse().flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  };
  return log;
}

async function readBody(req, maxBytes) {
  const chunks = []; let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > maxBytes) throw new HttpError(413, 'That is too large to send.');
    chunks.push(c);
  }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError(400, 'Not valid JSON.'); }
}

/**
 * features: [{ register({ route, dataDir, log, ollama }) }]
 * route(method, '/things/:id', handler, { maxBytes }) - handler gets { params, body, query, req, res }, may
 * throw an error with a .status, and returns
 * an object to send as JSON. A handler that writes to res itself returns undefined.
 */
export function createHelper({ dataDir, features = [], ollama = 'http://127.0.0.1:11434', allowIp = isTailscale }) {
  fs.mkdirSync(dataDir, { recursive: true });
  const log = makeLog(dataDir);
  const routes = [];
  const phoneFile = path.join(dataDir, 'phone.json');
  const pairingFile = path.join(dataDir, 'pairing.json');
  const add = (open) => (method, p, handler, opts = {}) => {
    const key = method + ' ' + p;
    if (routes.some((r) => r.key === key)) throw new Error('Route added twice: ' + key);
    routes.push({
      key, method, parts: p.split('/'), handler, open, raw: !!opts.raw, // raw: the handler reads the request itself
      // Backed-up chats hold photos, so they need far more room than anything else.
      maxBytes: opts.maxBytes || (p.startsWith('/backup') ? 200 * 1024 * 1024 : 256 * 1024),
    });
  };
  const match = (method, pathname) => {
    const parts = pathname.split('/');
    for (const r of routes) {
      if (r.method !== method || r.parts.length !== parts.length) continue;
      const params = {};
      const fits = r.parts.every((want, i) => {
        if (!want.startsWith(':')) return want === parts[i];
        try { params[want.slice(1)] = decodeURIComponent(parts[i]); } catch { return false; }
        return !!parts[i];
      });
      if (fits) return { r, params };
    }
    return {};
  };

  add(true)('POST', '/pair', ({ body, ip }) => {
    const p = readJson(pairingFile);
    if (!p || Date.now() > p.expires || p.tries >= PAIR_TRIES) {
      throw new HttpError(403, 'No code is waiting. Get a new one on your PC.');
    }
    // Count the try before checking it.
    writeJson(pairingFile, { ...p, tries: p.tries + 1 });
    if (!same(sha(String(body.code || '').replace(/\D/g, '')), p.hash)) {
      log({ type: 'pair', ok: false });
      throw new HttpError(403, 'That code is not right.');
    }
    fs.rmSync(pairingFile, { force: true });
    const token = crypto.randomBytes(32).toString('base64url');
    writeJson(phoneFile, { hash: sha(token), ip, since: new Date().toISOString() });
    log({ type: 'pair', ok: true });
    return { token };
  });
  const route = add(false);
  route('GET', '/status', () => ({ ok: true, version: 1 }));
  route('GET', '/log', ({ query }) => ({ entries: log.read(Math.min(500, Number(query.get('limit')) || 100)) }));
  route('POST', '/unpair', () => { fs.rmSync(phoneFile, { force: true }); log({ type: 'unpair' }); return { ok: true }; });
  for (const f of features) f.register({ route, dataDir, log, ollama });

  const signedIn = (req, ip) => {
    const phone = readJson(phoneFile);
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization || '')?.[1];
    return !!phone && !!token && same(sha(token), phone.hash) && ip === phone.ip;
  };

  const server = http.createServer(async (req, res) => {
    const send = (status, value) => {
      if (res.headersSent) return res.end();
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(value));
    };
    try {
      const ip = plainIp(req.socket.remoteAddress);
      if (!allowIp(ip)) return req.destroy();
      const url = new URL(req.url, 'http://helper');
      const { r, params } = match(req.method, url.pathname);
      if (!r?.open && !signedIn(req, ip)) throw new HttpError(401, 'This phone is not connected to the helper.');
      if (!r) throw new HttpError(404, 'Not found.');
      const body = req.method === 'GET' || r.raw ? {} : await readBody(req, r.maxBytes);
      if (!body || typeof body !== 'object') throw new HttpError(400, 'Not valid JSON.');
      const out = await r.handler({ params, body, query: url.searchParams, req, res, ip });
      if (out !== undefined) send(200, out);
    } catch (e) {
      const known = e.status >= 400 && e.status < 500;
      if (!known) log({ type: 'error', path: String(req.url).split('?')[0], message: e.message });
      send(known ? e.status : 500, { error: known ? e.message : 'Something went wrong on the PC.' });
    }
  });
  return { server, log };
}
