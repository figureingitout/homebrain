// Facts HomeBrain remembers across chats. Nothing is saved until the person approves it.
const KEY = 'memories';
const MAX_LENGTH = 300;
const newId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const same = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export const tidyFact = (text) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_LENGTH);

export async function loadMemories(store) {
  const raw = await store.getItem(KEY);
  return raw ? JSON.parse(raw) : [];
}
const save = (store, list) => store.setItem(KEY, JSON.stringify(list));

export const isKnown = (list, text) => list.some((m) => same(m.text) === same(text));

// Call this only from a tap on "Remember", or from the add box in Settings.
export async function addMemory(store, text) {
  const list = await loadMemories(store);
  const fact = tidyFact(text);
  if (!fact || isKnown(list, fact)) return list;
  const next = [{ id: newId(), text: fact, at: Date.now() }, ...list];
  await save(store, next);
  return next;
}

export async function removeMemory(store, id) {
  const next = (await loadMemories(store)).filter((m) => m.id !== id);
  await save(store, next);
  return next;
}

export async function clearMemories(store) { await save(store, []); return []; }

// Used by restore: adds what is missing and never removes anything.
export async function mergeMemories(store, incoming) {
  const list = await loadMemories(store);
  const extra = (incoming || []).filter((m) => m && m.id && m.text && !isKnown(list, m.text));
  const next = [...list, ...extra];
  await save(store, next);
  return next;
}

export function memoryPrompt(list) {
  if (!list.length) return '';
  return 'Facts the user asked you to remember. Use them only when they help:\n'
    + list.map((m) => '- ' + m.text).join('\n');
}

// "Remember that I park on level 3" becomes a suggestion even with a model that can't use tools.
export function askedToRemember(text) {
  const m = /^\s*(?:hey[,\s]+)?(?:please\s+|can you\s+|could you\s+)?remember\s*(?:that\s+|this\s*:?\s*|:\s*)(.{3,})/is.exec(text || '');
  if (!m || /\?\s*$/.test(m[1]) && !/^\s*(can|could)/i.test(text)) return '';
  return tidyFact(m[1].replace(/[?\s]+$/, ''));
}
