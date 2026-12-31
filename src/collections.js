// Saved assistants and projects. Each is a short list under its own storage key.
// An assistant is { id, name, icon, model, instructions }. An empty model means "whatever is selected".
// A project is { id, name, instructions, files }, with files in the shape made by filetext.js.
// A chat in the chat list may carry assistantId and projectId.
export const STARTERS = [
  { name: 'Writer', icon: '✍️', instructions: 'You help me write. Keep my voice, prefer short plain sentences, and give me finished text first. Put any comments after it.' },
  { name: 'Coder', icon: '💻', instructions: 'You help me with code. Give working code first, then a short explanation. Say which language and version you assume, and point out anything risky before I run it.' },
  { name: 'Explainer', icon: '💡', instructions: 'You explain things simply. Start with the answer in one or two sentences, then give an everyday example. Avoid jargon, or explain it when you need it.' },
];

export function createCollection(store, key, onChange = () => {}) {
  let queue = Promise.resolve(); // One change at a time, so two quick saves can't undo each other.
  const load = async () => JSON.parse((await store.getItem(key)) || '[]');
  const change = (fn) => {
    const run = queue.then(async () => {
      const next = fn(await load());
      await store.setItem(key, JSON.stringify(next));
      onChange(key);
      return next;
    });
    queue = run.catch(() => {});
    return run;
  };
  return {
    load,
    // Adds the item, or replaces the one with the same id. Resolves to the new list.
    save: (item) => change((list) => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item])),
    remove: (id) => change((list) => list.filter((x) => x.id !== id)),
  };
}

export const checkName = (item) => (item.name.trim() ? '' : 'Give it a name first.');
// Which model answers: the assistant's own if this PC still has it, otherwise the selected one.
export const modelFor = (assistant, selected, installed) => (assistant && assistant.model && installed.includes(assistant.model) ? assistant.model : selected);
