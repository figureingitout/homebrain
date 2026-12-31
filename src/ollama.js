// Everything that talks to Ollama. No React in here, so it can be tested on its own.
export function cleanAddress(a) {
  let s = (a || '').trim().replace(/\/+$/, '');
  if (s && !/^https?:\/\//i.test(s)) s = 'http://' + s;
  return s;
}

async function getJson(fetchFn, url, options) {
  const res = await fetchFn(url, options);
  if (!res.ok) throw new Error('Server answered ' + res.status);
  return res.json();
}

// Finds the chat models on the PC. Each one is { id, vision, thinking, ready }.
// ready means it is already in memory, so it answers without a wait.
export async function listModels(address, fetchFn, timeoutMs = 8000) {
  const base = cleanAddress(address);
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeoutMs);
  const signal = stop.signal;
  try {
    const tags = await getJson(fetchFn, base + '/api/tags', { signal });
    // Skip cloud models: they do not run on your PC.
    const ids = (tags.models || []).filter((m) => !m.remote_host && !/cloud$/i.test(m.name)).map((m) => m.name);
    // The details are extras. An older Ollama without them still works.
    const running = await getJson(fetchFn, base + '/api/ps', { signal }).catch(() => ({}));
    const loaded = new Set((running.models || []).map((m) => m.name));
    const models = await Promise.all(ids.map(async (id) => {
      const show = await getJson(fetchFn, base + '/api/show', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: id }), signal,
      }).catch(() => ({}));
      const can = show.capabilities;
      return {
        id, ready: loaded.has(id),
        chat: !can || can.includes('completion'),
        // null means unknown, so the app lets you try.
        vision: can ? can.includes('vision') : null,
        thinking: !!can && can.includes('thinking'),
        can,
        tools: can ? can.includes('tools') : null,
      };
    }));
    return models.filter((m) => m.chat);
  } finally {
    clearTimeout(timer);
  }
}

// "hf.co/someone/gemma3:latest" becomes "gemma3", unless you gave it a name of your own.
export function modelName(id, names = {}) {
  if (!id) return 'No model';
  return names[id] || id.split('/').pop().replace(/:latest$/, '').replace(':', ' ');
}

// Some models put their thinking inside the answer, between <think> tags.
export function splitThinking(raw) {
  const m = raw.match(/^\s*<think>([\s\S]*?)(?:<\/think>([\s\S]*))?$/);
  if (!m) return { thinking: '', content: raw };
  return { thinking: m[1].trim(), content: (m[2] || '').trimStart() };
}

export function toApiMessages(rules, messages) {
  const out = rules.trim() ? [{ role: 'system', content: rules.trim() }] : [];
  for (const m of messages) {
    if (m.role === 'assistant' && !m.content) continue;
    const item = { role: m.role, content: m.content };
    if (m.image) item.images = [m.image];
    out.push(item);
  }
  return out;
}

export async function streamChat({ address, model, messages, signal, tools, options, onText = () => {}, onThinking = () => {}, onToolCalls = () => {}, fetchFn }) {
  const res = await fetchFn(cleanAddress(address) + '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, stream: true, tools: tools?.length ? tools : undefined, options }),
    signal,
  });
  if (!res.ok) {
    const body = await res.text();
    let reason = body;
    try { reason = JSON.parse(body).error || body; } catch {}
    throw Object.assign(new Error(reason || 'Server answered ' + res.status), { fromOllama: true });
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;
  const handle = (line) => {
    if (!line.trim()) return;
    const part = JSON.parse(line);
    if (part.error) throw Object.assign(new Error(part.error), { fromOllama: true });
    if (part.message && part.message.thinking) onThinking(part.message.thinking);
    if (part.message && part.message.content) onText(part.message.content);
    if (part.message && part.message.tool_calls) onToolCalls(part.message.tool_calls);
    if (part.done) finished = true;
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    lines.forEach(handle);
  }
  handle(buffer + decoder.decode());
  if (!finished) throw new Error('The connection dropped before the answer was finished.');
}
