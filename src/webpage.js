// Reads a web page straight from the phone and keeps only its text.
const MAX_BYTES = 5_000_000;

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', deg: '°', times: '×' };
export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) => {
    if (e[0] !== '#') return NAMED[e] ?? NAMED[e.toLowerCase()] ?? all;
    const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

const tidy = (s) => s.replace(/[ \t\r\f\v\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

export function htmlToText(html) {
  const title = tidy(decodeEntities(((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '').replace(/<[^>]+>/g, '')));
  let body = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|svg|template|iframe|head|nav|footer|form)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  // Prefer the article itself when the page marks it.
  for (const tag of ['article', 'main']) {
    const from = body.search(new RegExp(`<${tag}\\b`, 'i'));
    const to = body.toLowerCase().lastIndexOf(`</${tag}>`);
    if (from >= 0 && to - from > 1000) { body = body.slice(from, to); break; }
  }
  const text = tidy(decodeEntities(body
    .replace(/\s+/g, ' ')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<(br|hr|tr)\b[^>]*>/gi, '\n')
    .replace(/<\/?(p|div|section|article|main|h[1-6]|ul|ol|table|blockquote|pre|figure|header|aside)\b[^>]*>/gi, '\n\n')
    .replace(/<\/t[dh]>/gi, '\t')
    .replace(/<[^>]+>/g, '')));
  return { title, text };
}

export async function readPage(url, fetchFn) {
  if (!/^https?:\/\//i.test(url)) throw new Error('Only web addresses can be opened.');
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 20_000);
  try {
    const res = await fetchFn(url, { signal: stop.signal, headers: { Accept: 'text/html,text/plain;q=0.9' } });
    if (!res.ok) throw new Error('The page answered with error ' + res.status + '.');
    const type = res.headers.get('content-type') || '';
    if (type && !/text\/|xhtml|json/i.test(type)) throw new Error("That link isn't a readable page.");
    if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new Error('That page is too big to read.');
    const raw = (await res.text()).slice(0, MAX_BYTES);
    const page = /html/i.test(type) || /^\s*<(!doctype|html)/i.test(raw) ? htmlToText(raw) : { title: '', text: raw.trim() };
    // Pages that need a sign-in or build themselves with scripts come back almost empty.
    if (page.text.length < 200) throw new Error("That page didn't show its text. It may need a sign-in.");
    return { title: page.title || url, text: page.text };
  } catch (e) {
    if (stop.signal.aborted) throw new Error('The page took too long to answer.');
    throw e;
  } finally { clearTimeout(timer); }
}
