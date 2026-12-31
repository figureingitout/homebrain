// Finding files, and making sure a path stays inside Justin's own folders.
import fs from 'node:fs/promises';
import path from 'node:path';

const SKIP = new Set(['node_modules', '$recycle.bin', 'appdata', '__pycache__']);
const hidden = (name) => name.startsWith('.') || SKIP.has(name.toLowerCase());

export const KINDS = {
  pdf: ['.pdf'],
  document: ['.pdf', '.doc', '.docx', '.txt', '.md', '.rtf', '.odt'],
  spreadsheet: ['.xls', '.xlsx', '.csv', '.ods'],
  presentation: ['.ppt', '.pptx', '.odp'],
  picture: ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.heic', '.bmp', '.tif', '.tiff'],
  video: ['.mp4', '.mov', '.mkv', '.avi', '.webm', '.m4v'],
  music: ['.mp3', '.m4a', '.wav', '.flac', '.ogg', '.aac'],
};
// Only these open. Programs, scripts, shortcuts and web pages are left out because opening one runs it.
export const OPENABLE = new Set(Object.values(KINDS).flat().concat(['.epub']));

const within = (root, p) => {
  const r = path.relative(root, p);
  return r === '' || (r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r));
};

export class FileError extends Error {}

export function makeFiles(folders) {
  // folders: { Desktop: 'C:\\...', ... }
  const names = Object.keys(folders).filter((k) => folders[k]);
  let roots;
  const getRoots = async () => {
    if (!roots) {
      const found = await Promise.all(names.map(async (n) => {
        try { return [n, await fs.realpath(folders[n])]; } catch { return null; }
      }));
      roots = found.filter(Boolean);
    }
    return roots;
  };

  async function check(full) {
    const root = (await getRoots()).find(([, r]) => within(r, full));
    if (!root || path.relative(root[1], full).split(path.sep).some(hidden)) {
      throw new FileError('That is outside the folders the helper may use: ' + names.join(', ') + '.');
    }
    return { full, isRoot: root[1] === full || path.relative(root[1], full) === '' };
  }

  // "Downloads\\x.pdf" and full paths both work.
  async function absolute(p) {
    const text = String(p || '').trim().replace(/^"|"$/g, '');
    if (!text) throw new FileError('No file was named.');
    // A colon after the drive names a hidden stream, and direction marks can disguise a file's real ending.
    if (/:/.test(text.replace(/^[a-z]:/i, '')) || /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(text)) throw new FileError('That file name has characters the helper does not accept.');
    if (path.isAbsolute(text)) return path.normalize(text);
    const [first, ...rest] = text.split(/[\\/]/);
    const root = (await getRoots()).find(([n]) => n.toLowerCase() === first.toLowerCase());
    if (!root) throw new FileError('Use a full path, or start with one of: ' + names.join(', ') + '.');
    return path.join(root[1], ...rest);
  }

  async function existing(p) {
    let full;
    try { full = await fs.realpath(await absolute(p)); } catch (e) {
      if (e instanceof FileError) throw e;
      throw new FileError('Nothing exists at ' + p);
    }
    const c = await check(full);
    const st = await fs.stat(full);
    return { ...c, dir: st.isDirectory(), size: st.size, mtimeMs: st.mtimeMs };
  }

  async function fresh(p) {
    const full = await absolute(p);
    const name = path.basename(full);
    if (/[<>:"/\\|?*\x00-\x1f]/.test(name) || /[. ]$/.test(name) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) {
      throw new FileError('Windows does not allow the name "' + name + '".');
    }
    const parent = await existing(path.dirname(full));
    if (!parent.dir) throw new FileError('Not a folder: ' + parent.full);
    const target = path.join(parent.full, name);
    await check(target);
    try { await fs.lstat(target); } catch { return target; }
    throw new FileError('Something is already there: ' + target);
  }

  async function list(p) {
    if (!p) return { folders: names };
    const f = await existing(p);
    if (!f.dir) throw new FileError('Not a folder: ' + f.full);
    const all = (await fs.readdir(f.full, { withFileTypes: true })).filter((e) => !hidden(e.name));
    return {
      folder: f.full, total: all.length,
      items: all.slice(0, 60).map((e) => (e.isDirectory() ? e.name + path.sep : e.name)),
    };
  }

  async function find({ query, kind, folder }, { ms = 10000 } = {}) {
    const words = String(query || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (!words.length && !kind) throw new FileError('Say what to look for.');
    const exts = kind && KINDS[kind];
    const start = folder ? [(await existing(folder)).full] : (await getRoots()).map(([, r]) => r);
    const stop = Date.now() + ms;
    const queue = [...start]; const seen = new Set(); let hits = []; let best = 1; let complete = true;
    while (queue.length) {
      if (Date.now() > stop) { complete = false; break; }
      const dir = queue.shift();
      if (seen.has(dir)) continue;
      seen.add(dir);
      let entries;
      try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        if (hidden(e.name) || e.isSymbolicLink()) continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) queue.push(full);
        const name = e.name.toLowerCase();
        if (exts && (e.isDirectory() || !exts.includes(path.extname(name)))) continue;
        const score = words.length ? words.filter((w) => name.includes(w)).length : 1;
        if (score < best) continue;
        if (score > best) { best = score; hits = []; }
        hits.push(full);
      }
    }
    const found = [];
    for (const h of hits.slice(0, 2000)) {
      try { const st = await fs.stat(h); found.push({ path: h, modified: st.mtime.toISOString().slice(0, 10), sizeKB: Math.ceil(st.size / 1024), t: st.mtimeMs }); } catch { /* gone */ }
    }
    found.sort((a, b) => b.t - a.t);
    return { total: hits.length, complete, files: found.slice(0, 15).map(({ t, ...f }) => f) };
  }

  return { existing, fresh, list, find };
}
