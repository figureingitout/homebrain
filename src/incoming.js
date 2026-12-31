// Sorts what other apps, Siri and the Action button send in. No React Native in here, so it can be tested.
const WEB = /^https?:\/\/\S+$/i;

// Takes expo-sharing's payloads, returns { text, links, items } where items are { uri, name, mime }.
export function sortShared(payloads) {
  const out = { text: '', links: [], items: [] };
  const texts = [];
  for (const p of payloads) {
    const value = (p.value || '').trim();
    if (!value) continue;
    if (p.shareType === 'url' || (p.shareType === 'text' && WEB.test(value))) {
      if (WEB.test(value) && !out.links.includes(value)) out.links.push(value);
    } else if (p.shareType === 'text') texts.push(value);
    else out.items.push({ uri: value, name: nameFromUri(value), mime: p.mimeType || '' });
  }
  out.text = texts.join('\n\n');
  return out;
}

export function nameFromUri(uri) {
  const last = uri.split(/[?#]/)[0].split('/').pop() || 'File';
  try { return decodeURIComponent(last); } catch { return last; }
}

// Turns a Siri request into { type: 'ask', question, assistantId } or { type: 'talk' }, or null to throw away.
export function readIntent({ name, params = {} }) {
  if (name === 'talk') return { type: 'talk' };
  const question = typeof params.question === 'string' ? params.question.trim() : '';
  if (name !== 'ask' || !question) return null;
  return { type: 'ask', question, assistantId: typeof params.assistantId === 'string' ? params.assistantId : '' };
}
