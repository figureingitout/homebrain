// Moves files between the phone and the PC. Both directions start with a tap in the app:
// the model can only offer a file (send_to_phone), and the phone fetches it when Justin taps Save.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';

const OFFER_MINUTES = 30;
const INBOX = 'From my phone';
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

export function safeName(name) {
  const base = String(name || '').split(/[\\/]/).pop().replace(/[<>:"|?*\x00-\x1f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '_').replace(/^\.+|[. ]+$/g, '');
  const ext = path.extname(base).slice(0, 20);
  const stem = base.slice(0, base.length - path.extname(base).length).slice(0, 120) || 'File';
  return (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem) ? '_' + stem : stem) + ext;
}

export function addTransfer({ route, log, needOn, getFiles, downloads, now }) {
  const offers = new Map();

  route('POST', '/files/in', async ({ req, query }) => {
    needOn();
    const dir = path.join(await downloads(), INBOX);
    await fs.promises.mkdir(dir, { recursive: true });
    const name = safeName(query.get('name'));
    const part = path.join(dir, '.' + crypto.randomBytes(6).toString('hex') + '.part');
    try {
      await pipeline(req, fs.createWriteStream(part, { flags: 'wx' }));
      const ext = path.extname(name); const stem = name.slice(0, name.length - ext.length);
      let to = path.join(dir, name);
      for (let i = 2; fs.existsSync(to); i++) to = path.join(dir, stem + ' (' + i + ')' + ext);
      await fs.promises.rename(part, to);
      log({ type: 'received', title: path.basename(to), details: [to] });
      return { name: path.basename(to), folder: 'Downloads\\' + INBOX };
    } catch (e) {
      await fs.promises.rm(part, { force: true });
      if (e.code === 'ENOSPC') fail(409, 'Your PC is out of disk space.');
      throw e;
    }
  }, { raw: true });

  route('GET', '/files/out/:id', async ({ params, res }) => {
    needOn();
    const o = offers.get(params.id);
    if (!o || now() > o.expires) { offers.delete(params.id); fail(410, 'This offer ran out. Ask for the file again.'); }
    const f = await (await getFiles()).existing(o.path).catch(() => null);
    if (!f || f.full !== o.path || f.dir) fail(410, 'The file is no longer there.');
    log({ type: 'sent', title: path.basename(f.full), details: [f.full] });
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': f.size, 'Cache-Control': 'no-store' });
    // Never more than the promised size, in case the file is growing.
    if (!f.size) return void res.end();
    await pipeline(fs.createReadStream(f.full, { end: f.size - 1 }), res).catch(() => res.destroy());
  });

  return function offer(f) {
    for (const [k, v] of offers) if (now() > v.expires) offers.delete(k);
    const id = crypto.randomBytes(16).toString('hex');
    offers.set(id, { path: f.full, expires: now() + OFFER_MINUTES * 60000 });
    return { id, name: path.basename(f.full), size: f.size };
  };
}
