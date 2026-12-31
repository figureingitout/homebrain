// Copies chats, memories, assistants and projects to the PC, and brings them back on a new phone.
// Changes wait in a list on the phone until the PC can be reached. No React in here.
import { mergeMemories } from './memory.js';

const PENDING = 'backup:pending';
const LAST = 'backup:last';
const STARTED = 'backup:started'; // Set once everything already on the phone has been queued.
const LISTS = ['assistants', 'projects']; // Items in these are matched by id.
const DOCS = ['memories', ...LISTS];

// `store` is AsyncStorage. `chats` is { loadIndex, saveIndex, loadChat, saveChat } from storage.js.
// `helperFetch(path, options)` answers like fetch, and adds the PC's address and the phone's sign-in.
export function createBackup({ store, chats, helperFetch }) {
  let queue = Promise.resolve(); // One change to the pending list at a time.
  let running = null;
  const locked = (fn) => (queue = queue.then(fn, fn));
  const readList = async (key) => JSON.parse((await store.getItem(key)) || '[]');
  const readPending = async () => JSON.parse((await store.getItem(PENDING)) || '{}');
  const chatPath = (id) => '/backup/chats/' + encodeURIComponent(id);

  // kind is 'save', 'delete' or 'doc'. The stamp tells a finished upload apart from a newer change.
  const mark = (id, kind) => locked(async () => {
    const p = await readPending();
    p[id] = { kind, stamp: Date.now().toString(36) + Math.random().toString(36).slice(2) };
    await store.setItem(PENDING, JSON.stringify(p));
  });
  const settle = (id, stamp) => locked(async () => {
    const p = await readPending();
    if (p[id] && p[id].stamp === stamp) { delete p[id]; await store.setItem(PENDING, JSON.stringify(p)); }
  });

  async function call(path, method = 'GET', body) {
    const res = await helperFetch(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw Object.assign(new Error('Backup failed (' + res.status + ').'), { status: res.status });
    return res.json();
  }

  // Adds memories, assistants and projects that are on the PC and missing here.
  async function joinLists() {
    await mergeMemories(store, await call('/backup/docs/memories'));
    for (const name of LISTS) {
      const saved = await call('/backup/docs/' + name);
      const here = await readList(name);
      const extra = saved.filter((a) => !here.some((b) => b.id === a.id));
      if (extra.length) await store.setItem(name, JSON.stringify([...here, ...extra]));
    }
  }

  async function markAll() {
    for (const c of await chats.loadIndex()) await mark(c.id, 'save');
    for (const name of DOCS) if ((await readList(name)).length) await mark(name, 'doc');
  }

  async function upload() {
    let joined = false;
    if (!(await store.getItem(STARTED))) {
      // Lists are copied whole, so take in what the PC already has before replacing its copy.
      await joinLists();
      await markAll();
      await store.setItem(STARTED, '1');
      joined = true;
    }
    const pending = Object.entries(await readPending());
    if (!pending.length) return joined;
    const index = await chats.loadIndex();
    for (const [id, { kind, stamp }] of pending) {
      if (kind === 'doc') await call('/backup/docs/' + id, 'PUT', await readList(id));
      else if (kind === 'delete') await call(chatPath(id), 'DELETE');
      else {
        const entry = index.find((c) => c.id === id);
        if (entry) await call(chatPath(id), 'PUT', { entry, messages: await chats.loadChat(id) });
      }
      await settle(id, stamp);
    }
    await store.setItem(LAST, String(Date.now()));
    return joined;
  }

  return {
    chatSaved: (id) => mark(id, 'save'),
    chatDeleted: (id) => mark(id, 'delete'),
    listChanged: (name) => mark(name, 'doc'), // one of DOCS
    lastBackup: async () => Number(await store.getItem(LAST)) || 0,
    waiting: async () => Object.keys(await readPending()).length,

    // Run when the app opens and after each answer. Throws if the PC can't be reached; the changes keep waiting.
    // Resolves to true if memories, assistants or projects may have come in from the PC.
    sync() {
      if (!running) running = upload().finally(() => { running = null; });
      return running;
    },

    // Run after connecting to a PC. It may have no copy yet, or one from an earlier phone.
    startOver: () => store.removeItem(STARTED),

    // Adds chats that are missing from this phone. Never replaces or removes one that is here.
    async restore() {
      const { chats: saved } = await call('/backup/chats');
      const have = new Set((await chats.loadIndex()).map((c) => c.id));
      const pending = await readPending();
      const added = [];
      for (const { entry } of saved) {
        if (have.has(entry.id) || (pending[entry.id] || {}).kind === 'delete') continue;
        const full = await call(chatPath(entry.id));
        await chats.saveChat(entry.id, full.messages);
        added.push(full.entry);
      }
      // Read the list again: a chat may have been started while the others were coming in.
      if (added.length) await chats.saveIndex([...await chats.loadIndex(), ...added]);
      await joinLists();
      return added.length;
    },
  };
}
