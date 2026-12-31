export function memoryStore() {
  const data = new Map();
  return {
    getItem: async (k) => (data.has(k) ? data.get(k) : null),
    setItem: async (k, v) => { data.set(k, v); },
    removeItem: async (k) => { data.delete(k); },
  };
}
export function chatStore(store) {
  return {
    loadIndex: async () => JSON.parse((await store.getItem('chats')) || '[]'),
    saveIndex: (l) => store.setItem('chats', JSON.stringify(l)),
    loadChat: async (id) => JSON.parse((await store.getItem('chat:' + id)) || '[]'),
    saveChat: (id, m) => store.setItem('chat:' + id, JSON.stringify(m)),
  };
}
// Stands in for Ollama. `rounds` lists what each /api/chat call streams back.
export function fakeOllama({ rounds = [], capabilities = ['tools'], search, page }) {
  const calls = { chat: [], search: [], open: [] };
  const json = (v, status = 200) => new Response(JSON.stringify(v), { status });
  const fetchFn = async (url, init) => {
    const body = JSON.parse(init.body);
    if (url.endsWith('/api/show')) return json({ capabilities });
    if (url.endsWith('/web_search')) { calls.search.push(body); return search ? search(body) : json({ results: [] }); }
    if (url.endsWith('/web_fetch')) { calls.open.push(body); return json(page || { title: 'P', content: 'full page' }); }
    calls.chat.push(structuredClone(body));
    const parts = rounds[calls.chat.length - 1] || [{ content: 'ok' }];
    return new Response(parts.map((message) => JSON.stringify({ message }) + '\n').join('') + '{"done":true}');
  };
  return { fetchFn, calls, json };
}
export const toolCall = (name, args) => ({ content: '', tool_calls: [{ function: { name, arguments: args } }] });
