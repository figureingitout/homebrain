// Everything that talks to Ollama. No React in here, so it can be tested on its own.
export function cleanAddress(a) {
  let s = (a || '').trim().replace(/\/+$/, '');
  if (s && !/^https?:\/\//i.test(s)) s = 'http://' + s;
  return s;
}

export async function listModels(address, fetchFn) {
  const res = await fetchFn(cleanAddress(address) + '/api/tags');
  if (!res.ok) throw new Error('Server answered ' + res.status);
  const data = await res.json();
  // Skip cloud models: they do not run on your PC.
  return (data.models || [])
    .filter((m) => !m.remote_host && !/cloud$/i.test(m.name))
    .map((m) => m.name);
}

export function toApiMessages(rules, messages) {
  const out = rules.trim() ? [{ role: 'system', content: rules.trim() }] : [];
  for (const m of messages) {
    if (m.error || (m.role === 'assistant' && !m.content)) continue;
    const item = { role: m.role, content: m.content };
    if (m.image) item.images = [m.image];
    out.push(item);
  }
  return out;
}

export async function streamChat({ address, model, messages, signal, onText, fetchFn }) {
  const res = await fetchFn(cleanAddress(address) + '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, stream: true }),
    signal,
  });
  if (!res.ok) throw new Error((await res.text()) || 'Server answered ' + res.status);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const handle = (line) => {
    if (!line.trim()) return;
    const part = JSON.parse(line);
    if (part.error) throw new Error(part.error);
    if (part.message && part.message.content) onText(part.message.content);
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
}
