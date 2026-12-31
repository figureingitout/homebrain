// Talks to the PC helper. No React in here. src/helper.js connects it to the iPhone's Keychain.
import { cleanAddress } from './ollama.js';

export function helperAddress(ollamaAddress) {
  const u = new URL(cleanAddress(ollamaAddress));
  return 'http://' + u.hostname + ':11435';
}

// getAddress: async () => the Ollama address from Settings. store: { get, set, remove } for the token.
export function createHelperClient({ getAddress, store, fetchFn }) {
  async function reach(path, options) {
    const address = await getAddress();
    if (!cleanAddress(address)) throw new Error("Add your PC's address in Settings first.");
    try { return await fetchFn(helperAddress(address) + path, options); } catch (e) {
      if (options.signal?.aborted) throw e;
      throw Object.assign(new Error("The HomeBrain helper on your PC isn't answering."), { helperDown: true });
    }
  }
  async function helperFetch(path, options = {}) {
    const token = await store.get();
    if (!token) throw Object.assign(new Error('Connect HomeBrain to your PC in Settings first.'), { notPaired: true });
    return reach(path, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers, Authorization: 'Bearer ' + token } });
  }
  // For uploads and downloads that iOS does itself.
  async function helperRequest(path) {
    const token = await store.get();
    if (!token) throw Object.assign(new Error('Connect HomeBrain to your PC in Settings first.'), { notPaired: true });
    return { url: helperAddress(await getAddress()) + path, headers: { Authorization: 'Bearer ' + token } };
  }
  // Same, but gives back the parsed answer or throws the PC's own message.
  async function helperJson(path, body, options = {}) {
    const res = await helperFetch(path, body === undefined ? options : { method: 'POST', body: JSON.stringify(body), ...options });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'The PC helper answered ' + res.status), { status: res.status });
    return data;
  }
  async function pair(code) {
    const res = await reach('/pair', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: String(code) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.token) throw new Error(data.error || 'The PC did not accept the code.');
    await store.set(data.token);
  }
  async function unpair() {
    await helperJson('/unpair', {}).catch(() => {});
    await store.remove();
  }
  // 'none' (never paired) | 'ready' | 'refused' (pair again) | 'unreachable'
  async function helperStatus() {
    try { return (await helperFetch('/status')).ok ? 'ready' : 'refused'; }
    catch (e) { return e.notPaired ? 'none' : 'unreachable'; }
  }
  return { helperFetch, helperJson, helperRequest, pair, unpair, helperStatus };
}
