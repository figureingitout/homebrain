// Asks through the PC helper, so the answer finishes even if the app is closed. No React in here.
const PENDING = 'answers:pending';

// waitForScreen resolves once the app is in front, because iOS cuts the connection when it isn't.
export function createBackground({ store, helperFetch, waitForScreen, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const read = async () => JSON.parse((await store.getItem(PENDING)) || '{}');
  let queue = Promise.resolve();
  const change = (fn) => (queue = queue.then(async () => { const p = await read(); fn(p); await store.setItem(PENDING, JSON.stringify(p)); }));

  // Listens until the answer is complete, reconnecting as often as it takes while the PC can be reached.
  async function follow(id, { signal, onText, onThinking, onActivity }) {
    let from = 0;
    let misses = 0;
    for (;;) {
      if (signal.aborted) throw new Error('Stopped.');
      try {
        const res = await helperFetch('/answers/' + id + '?from=' + from, { signal });
        if (res.status === 404) throw Object.assign(new Error('Your PC restarted before this answer was finished.'), { gone: true, status: 404 });
        if (!res.ok) throw Object.assign(new Error('The PC helper answered ' + res.status), { status: res.status });
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop();
          for (const line of lines) {
            if (!line.trim()) continue;
            const e = JSON.parse(line);
            from++;
            misses = 0;
            if (e.text) onText(e.text);
            if (e.thinking) onThinking(e.thinking);
            if (e.activity) onActivity(e.activity);
            if (e.failed) throw Object.assign(new Error(e.failed), { finished: true, fromOllama: e.fromOllama });
            if (e.done) return e.done;
          }
        }
      } catch (e) {
        if (signal.aborted || e.finished || e.status || e.notPaired) throw e;
      }
      if (++misses > 5) throw new Error('The connection dropped before the answer was finished.');
      await waitForScreen();
      await wait(Math.min(400 * misses, 2000));
    }
  }

  async function finish(id) {
    await change((p) => { delete p[id]; });
    helperFetch('/answers/' + id, { method: 'DELETE' }).catch(() => {});
  }

  async function reachable() {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 3000);
    try { return (await helperFetch('/push', { signal: stop.signal })).ok; } catch { return false; } finally { clearTimeout(timer); }
  }

  return {
    reachable,
    // Resolves to false if the helper isn't there, and then the phone asks Ollama itself.
    async start({ id, chatId, request, reply }) {
      if (!(await reachable())) return false;
      await change((p) => { p[id] = { chatId, reply }; });
      try {
        const res = await helperFetch('/answers', { method: 'POST', body: JSON.stringify({ id, chatId, request }) });
        if (res.ok) return true;
      } catch {}
      await finish(id); // In case it arrived and only the reply was lost.
      return false;
    },
    // Keeps the answer waiting on the PC if the connection failed or left() is true, for the next time its chat is open.
    async follow(id, handlers) {
      try {
        const found = await follow(id, handlers);
        return found;
      } catch (e) {
        if ((handlers.signal.aborted && !handlers.left?.()) || e.finished || e.gone) await finish(id);
        throw e;
      }
    },
    finish, // Call once the answer is saved on the phone.
    // The answers the app never got to finish: [{ id, chatId, reply }].
    waiting: async () => Object.entries(await read()).map(([id, v]) => ({ id, ...v })),
  };
}
