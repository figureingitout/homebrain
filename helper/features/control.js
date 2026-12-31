// Doing things on the PC for the AI.
//
// A "lookup" only reads, and runs at once. A "change" never runs from the model's request: the
// helper works out exactly what would happen, hands that to the phone, and runs it only when the
// phone sends back the one-time id, which the app does only when Justin taps Approve.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { runWindows } from '../windows.js';
import { addTransfer } from '../transfer.js';
import { makeFiles, OPENABLE, KINDS } from '../files.js';

const ACTION_MINUTES = 5;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const say = (message) => { throw Object.assign(new Error(message), { friendly: true }); };
const text = (description) => ({ type: 'string', description });

const MEDIA = {
  play_pause: [179, 'Play or pause'], next: [176, 'Skip to the next track'], previous: [177, 'Go to the previous track'],
  mute: [173, 'Mute or unmute'], volume_up: [175, 'Turn the volume up'], volume_down: [174, 'Turn the volume down'],
};
const POWER = ['lock', 'sleep', 'shut_down', 'restart', 'cancel_shut_down'];

function matchApp(apps, wanted) {
  const w = String(wanted).trim().toLowerCase();
  if (!w) say('No app was named.');
  const tests = [(n) => n === w, (n) => n.startsWith(w), (n) => n.includes(w)];
  for (const t of tests) {
    const hits = apps.filter((a) => t(String(a.name).toLowerCase()));
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) say('Several apps match: ' + hits.slice(0, 8).map((a) => a.name).join(', ') + '. Use the exact name.');
  }
  return say('No installed app is called "' + wanted + '".');
}

export function makeTools({ files, run, offer }) {
  const unchanged = async (before) => {
    const now = await files.existing(before.full).catch(() => null);
    if (!now || now.full !== before.full || now.dir !== before.dir || (!now.dir && (now.size !== before.size || now.mtimeMs !== before.mtimeMs))) {
      say('That file changed or moved after you were asked, so nothing was done.');
    }
  };
  const list = (x) => (Array.isArray(x) ? x : x ? [x] : []);

  return {
    find_files: {
      description: 'Find files on the PC by words in the file name. Returns full paths, newest first.',
      params: { query: text('Words from the file name, such as "tax 2025"'), kind: { type: 'string', enum: Object.keys(KINDS), description: 'Only this kind of file' }, folder: text('Only look inside this folder, such as "Downloads"') },
      lookup: (a) => files.find(a),
    },
    list_folder: {
      description: 'List what is in a folder on the PC. Leave path out to see which folders are available.',
      params: { path: text('Such as "Downloads" or a full path') },
      lookup: (a) => files.list(a.path),
    },
    pc_status: {
      description: 'Check the PC: free disk space, memory, battery and how long it has been on.',
      params: {}, lookup: () => run('status'),
    },
    list_open_apps: {
      description: 'List the apps that have a window open on the PC.',
      params: {}, lookup: async () => ({ apps: list(await run('openApps')).map(({ name, title }) => ({ name, title })) }),
    },
    send_to_phone: {
      description: 'Offer a file on the PC to the user\'s phone, when they want the file itself. Needs the full path from find_files.',
      params: { path: text('Full path') }, required: ['path'],
      lookup: async (a) => {
        const f = await files.existing(a.path);
        if (f.dir) say('That is a folder. Only single files can be sent.');
        return { file: offer(f), note: 'The phone now shows a Save button for this file.' };
      },
    },
    open_app: {
      description: 'Open an installed app on the PC.',
      params: { name: text('The app\'s name, such as "Spotify"') }, required: ['name'],
      change: async (a) => {
        const app = matchApp(list(await run('installedApps')), a.name);
        return { title: 'Open ' + app.name, done: app.name + ' was opened.', act: () => run('openApp', { id: app.id }) };
      },
    },
    close_app: {
      description: 'Ask an open app to close, as if its X was clicked. It may ask about unsaved work.',
      params: { name: text('The app\'s name from list_open_apps') }, required: ['name'],
      change: async (a) => {
        const open = list(await run('openApps'));
        const names = [...new Set(open.map((x) => x.name))].map((name) => ({ name }));
        let hit;
        try { hit = matchApp(names, a.name); } catch {
          const titled = open.filter((x) => String(x.title).toLowerCase().includes(String(a.name).toLowerCase()));
          if (new Set(titled.map((x) => x.name)).size !== 1) say('No single open app matches "' + a.name + '". Open now: ' + (names.map((n) => n.name).join(', ') || 'none') + '.');
          hit = titled[0];
        }
        const windows = open.filter((x) => x.name === hit.name);
        return {
          title: 'Close ' + hit.name, details: windows.map((x) => x.title),
          done: hit.name + ' was asked to close.',
          act: async () => { if (!(await run('closeApp', { name: hit.name, pids: windows.map((x) => x.pid) })).asked) say(hit.name + ' was no longer open.'); },
        };
      },
    },
    open_file: {
      description: 'Open a document, picture, song, video or folder on the PC screen. Needs the full path from find_files.',
      params: { path: text('Full path') }, required: ['path'],
      change: async (a) => {
        const f = await files.existing(a.path);
        if (!f.dir && !OPENABLE.has(path.extname(f.full).toLowerCase())) say('The helper does not open this type of file, because it could run a program.');
        return { title: 'Open ' + path.basename(f.full), details: [f.full], done: path.basename(f.full) + ' was opened on the PC.', act: async () => { await unchanged(f); await run('openPath', { path: f.full }); } };
      },
    },
    open_website: {
      description: 'Open a web page in the browser on the PC screen.',
      params: { url: text('Full address starting with https://') }, required: ['url'],
      change: (a) => {
        let u;
        try { u = new URL(/^[a-z][a-z\d+.-]*:/i.test(a.url) ? a.url : 'https://' + a.url); } catch { say('That is not a web address.'); }
        if (!/^https?:$/.test(u.protocol) || u.username || u.password) say('Only ordinary web addresses can be opened.');
        return { title: 'Open ' + u.hostname, details: [u.href], done: u.hostname + ' was opened on the PC.', act: () => run('openUrl', { url: u.href }) };
      },
    },
    create_folder: {
      description: 'Make a new folder on the PC.',
      params: { path: text('Such as "Documents\\Taxes"') }, required: ['path'],
      change: async (a) => {
        const p = await files.fresh(a.path);
        return { title: 'Make the folder ' + path.basename(p), details: [p], done: 'The folder was made.', act: async () => { await files.fresh(p); await fs.promises.mkdir(p); } };
      },
    },
    move_file: {
      description: 'Move or rename a file or folder on the PC. Never replaces something that exists.',
      params: { from: text('Full path now'), to: text('Full path after, including the file name') }, required: ['from', 'to'],
      change: async (a) => {
        const f = await files.existing(a.from);
        if (f.isRoot) say('That main folder can\'t be moved.');
        const into = await files.existing(a.to).catch(() => null);
        const to = await files.fresh(into?.dir ? path.join(into.full, path.basename(f.full)) : a.to);
        if (to.startsWith(f.full + path.sep)) say('A folder can\'t be moved inside itself.');
        if (!f.dir && path.extname(to).toLowerCase() !== path.extname(f.full).toLowerCase()) say('The new name must keep the ending ' + (path.extname(f.full) || '(none)') + '.');
        const rename = path.dirname(to) === path.dirname(f.full);
        return {
          title: (rename ? 'Rename ' : 'Move ') + path.basename(f.full), details: ['From: ' + f.full, 'To: ' + to],
          done: rename ? 'Renamed to ' + path.basename(to) + '.' : 'Moved to ' + path.dirname(to) + '.',
          act: async () => {
            await unchanged(f); await files.fresh(to);
            try { await fs.promises.rename(f.full, to); } catch (e) {
              say(e.code === 'EXDEV' ? 'Moving between drives isn\'t supported yet.' : 'Windows would not move it. It may be open in an app.');
            }
          },
        };
      },
    },
    delete_file: {
      description: 'Put a file or folder in the Recycle Bin on the PC.',
      params: { path: text('Full path') }, required: ['path'],
      change: async (a) => {
        const f = await files.existing(a.path);
        if (f.isRoot) say('That main folder can\'t be deleted.');
        return {
          title: 'Move ' + path.basename(f.full) + ' to the Recycle Bin', details: [f.full],
          warning: f.dir ? 'This is a folder. Everything inside it goes too.' : undefined,
          done: path.basename(f.full) + ' is in the Recycle Bin.', act: async () => { await unchanged(f); await run('recycle', { path: f.full }); },
        };
      },
    },
    media: {
      description: 'Control music, video and volume on the PC.',
      params: { action: { type: 'string', enum: Object.keys(MEDIA) }, steps: { type: 'integer', description: 'For volume: how many steps, each about 2%. Default 5.' } }, required: ['action'],
      change: (a) => {
        const [key, label] = MEDIA[a.action];
        const volume = a.action.startsWith('volume');
        const times = volume ? Math.min(50, Math.max(1, a.steps ?? 5)) : 1;
        return { title: label + (volume ? ' by about ' + times * 2 + '%' : ''), done: 'Done.', act: () => run('mediaKey', { key, times }) };
      },
    },
    power: {
      description: 'Lock, sleep, shut down or restart the PC, now or later, or cancel a planned shutdown.',
      params: { action: { type: 'string', enum: POWER }, minutes: { type: 'integer', description: 'For shut_down and restart: wait this many minutes. Default 1.' } }, required: ['action'],
      change: (a) => {
        if (a.action === 'lock') return { title: 'Lock the PC', done: 'The PC is locked.', act: () => run('lock') };
        if (a.action === 'cancel_shut_down') return { title: 'Cancel the planned shutdown', done: 'The shutdown was cancelled.', act: () => run('cancelShutdown') };
        if (a.action === 'sleep') return { title: 'Put the PC to sleep', warning: 'HomeBrain can\'t reach the PC until someone wakes it.', done: 'The PC is going to sleep.', act: () => run('sleep') };
        const minutes = Math.min(1440, Math.max(1, a.minutes ?? 1));
        const restart = a.action === 'restart';
        const when = minutes === 1 ? 'in 1 minute' : 'in ' + minutes + ' minutes';
        return {
          title: (restart ? 'Restart' : 'Shut down') + ' the PC ' + when,
          warning: 'Apps are forced to close, so unsaved work is lost.' + (restart ? ' HomeBrain comes back after someone signs in to Windows.' : ' HomeBrain can\'t reach the PC until someone turns it on.'),
          done: 'The PC will ' + (restart ? 'restart ' : 'shut down ') + when + '.', act: () => run('shutdown', { restart, seconds: minutes * 60 }),
        };
      },
    },
  };
}

// Keeps only the values the tool knows, with the right types. Models often send numbers as text.
function cleanArgs(tool, raw) {
  const out = {};
  for (const [k, spec] of Object.entries(tool.params)) {
    let v = raw?.[k];
    if (v === undefined || v === null || v === '') continue;
    if (spec.type === 'integer') { v = Math.round(Number(v)); if (!Number.isFinite(v)) say(k + ' must be a number.'); }
    if (spec.type === 'string') {
      if (typeof v !== 'string' || v.length > 1000 || /[\x00-\x1f]/.test(v)) say(k + ' must be short, plain text.');
    }
    if (spec.enum && !spec.enum.includes(v)) say(k + ' must be one of: ' + spec.enum.join(', ') + '.');
    out[k] = v;
  }
  for (const k of tool.required || []) if (out[k] === undefined) say(k + ' is missing.');
  return out;
}

export const describeTools = (tools) => Object.entries(tools).map(([name, t]) => ({
  type: 'function',
  function: { name, description: t.description, parameters: { type: 'object', properties: t.params, required: t.required || [] } },
}));

export function register({ route, dataDir, log }, { run = runWindows, folders, now = Date.now } = {}) {
  const waiting = new Map();
  const pcOff = path.join(dataDir, 'control-off-at-pc'); // Made by the off switch on the PC. Only the PC removes it.
  const phoneOff = path.join(dataDir, 'control-off');
  const state = () => ({ on: !fs.existsSync(pcOff) && !fs.existsSync(phoneOff), offAtPc: fs.existsSync(pcOff) });
  const needOn = () => { if (!state().on) { waiting.clear(); fail(409, 'PC control is turned off' + (state().offAtPc ? ' on the PC.' : '.')); } };
  // No log, no action.
  const record = (entry) => { if (!log(entry)) fail(409, 'The PC could not write its log, so nothing was done.'); };

  let tools; let files; let found;
  const getFolders = async () => (found ||= folders || await run('folders'));
  const getFiles = async () => (files ||= makeFiles(await getFolders()));
  const offer = addTransfer({ route, log, needOn, getFiles, downloads: async () => (await getFolders()).Downloads, now });
  const getTools = async () => {
    if (!tools) tools = makeTools({ files: await getFiles(), run, offer });
    return tools;
  };
  const reason = (e) => {
    if (e.friendly || e.constructor.name === 'FileError') return e.message;
    log({ type: 'error', message: e.message });
    return 'The PC could not do that: ' + e.message;
  };

  route('GET', '/pc/state', state);
  route('POST', '/pc/state', ({ body }) => {
    if (typeof body.on !== 'boolean') fail(400, 'Say on or off.');
    if (body.on) fs.rmSync(phoneOff, { force: true });
    else { fs.writeFileSync(phoneOff, ''); waiting.clear(); }
    log({ type: 'switch', on: body.on });
    return state();
  });
  route('GET', '/pc/tools', async () => { needOn(); return { tools: describeTools(await getTools()) }; });

  route('POST', '/pc/call', async ({ body }) => {
    needOn();
    const all = await getTools();
    if (typeof body.tool !== 'string' || !Object.hasOwn(all, body.tool)) return { status: 'failed', error: 'There is no tool called ' + String(body.tool).slice(0, 60) + '.' };
    const tool = all[body.tool];
    let args;
    try {
      args = cleanArgs(tool, body.args);
      if (tool.lookup) {
        record({ type: 'lookup', tool: body.tool, args });
        return { status: 'done', result: await tool.lookup(args) };
      }
      const plan = await tool.change(args);
      const id = crypto.randomBytes(16).toString('hex');
      record({ type: 'asked', id, tool: body.tool, title: plan.title, details: plan.details });
      for (const [k, v] of waiting) if (now() > v.expires) waiting.delete(k);
      while (waiting.size >= 20) waiting.delete(waiting.keys().next().value);
      const expires = now() + ACTION_MINUTES * 60000;
      waiting.set(id, { ...plan, expires });
      return { status: 'approval', action: { id, title: plan.title, details: plan.details || [], warning: plan.warning, expires } };
    } catch (e) {
      if (e.status) throw e;
      return { status: 'failed', error: reason(e) };
    }
  });

  // Taken off the list before it runs, so two taps can't run it twice.
  const take = (id) => {
    const a = waiting.get(id);
    waiting.delete(id);
    if (!a || now() > a.expires) fail(410, 'This request ran out. Ask again.');
    return a;
  };
  route('POST', '/pc/actions/:id/approve', async ({ params }) => {
    needOn();
    const a = take(params.id);
    record({ type: 'approved', id: params.id, title: a.title });
    try {
      await a.act();
      log({ type: 'done', id: params.id, title: a.title });
      return { status: 'done', result: a.done };
    } catch (e) {
      const error = reason(e);
      log({ type: 'failed', id: params.id, title: a.title, error });
      return { status: 'failed', error };
    }
  });
  route('POST', '/pc/actions/:id/decline', ({ params }) => {
    const a = take(params.id);
    log({ type: 'declined', id: params.id, title: a.title });
    return { status: 'declined' };
  });
}
