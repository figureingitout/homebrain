// Keeps a copy of the phone's chats, memories, assistants and projects on the PC.
// The helper's core checks who is asking before any of these handlers run.
import path from 'node:path';
import { promises as fs } from 'node:fs';

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const DOCS = ['memories', 'assistants', 'projects']; // Whole lists that are saved as one file each.
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

// Written beside the old file, then swapped in, so a power cut can't leave half a chat.
async function writeJson(file, value) {
  const temp = file + '.' + process.pid + '.' + Math.random().toString(36).slice(2) + '.tmp';
  await fs.writeFile(temp, JSON.stringify(value));
  await fs.rename(temp, file);
}
async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}

// Each handler gets { params, body } and returns the value to send back as JSON.
export function register({ route, dataDir, log }) {
  const root = path.join(dataDir, 'backup');
  const chatDir = path.join(root, 'chats');
  const ready = () => fs.mkdir(chatDir, { recursive: true });
  const chatFile = (id) => (ID.test(id) ? path.join(chatDir, id + '.json') : fail(400, 'Bad chat id'));
  const docFile = (name) => (DOCS.includes(name) ? path.join(root, name + '.json') : fail(404, 'Not found'));

  route('GET', '/backup/chats', async () => {
    await ready();
    const chats = [];
    for (const name of await fs.readdir(chatDir)) {
      if (!name.endsWith('.json')) continue;
      try {
        const chat = await readJson(path.join(chatDir, name));
        if (chat && chat.entry) chats.push({ entry: chat.entry, savedAt: chat.savedAt });
      } catch { log('Skipping a saved chat that cannot be read: ' + name); }
    }
    return { chats: chats.sort((a, b) => b.savedAt - a.savedAt) };
  });
  route('GET', '/backup/chats/:id', async ({ params }) => await readJson(chatFile(params.id), null) || fail(404, 'Not found'));
  route('PUT', '/backup/chats/:id', async ({ params, body }) => {
    const file = chatFile(params.id);
    if (!body || !body.entry || body.entry.id !== params.id || !Array.isArray(body.messages)) fail(400, 'Not a chat');
    await ready();
    await writeJson(file, { entry: body.entry, messages: body.messages, savedAt: Date.now() });
    return { ok: true };
  });
  route('DELETE', '/backup/chats/:id', async ({ params }) => {
    await fs.rm(chatFile(params.id), { force: true });
    return { ok: true };
  });

  route('GET', '/backup/docs/:name', ({ params }) => readJson(docFile(params.name), []));
  route('PUT', '/backup/docs/:name', async ({ params, body }) => {
    const file = docFile(params.name);
    if (!Array.isArray(body)) fail(400, 'Expected a list');
    await ready();
    await writeJson(file, body);
    return { ok: true };
  });
}
