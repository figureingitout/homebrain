// Web search through Ollama on the PC. Ollama passes the search to its own web service using the
// PC's Ollama sign-in, so the phone holds no key. No React in here, so it can be tested on its own.
import { cleanAddress } from './ollama.js';

export const SIGN_IN_HELP = "Web search needs a free Ollama account. On your PC, open Ollama and sign in, then try again.";
const RESULTS = 5;
const SNIPPET = 1200; // Keeps results from crowding the chat out of the model's memory.
const PAGE = 6000;

async function post({ address, path, body, signal, fetchFn }) {
  const res = await fetchFn(cleanAddress(address) + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (res.ok) return res.json();
  if (res.status === 401) throw new Error(SIGN_IN_HELP);
  if (res.status === 403) throw new Error('Web search is turned off in Ollama on your PC.');
  if (res.status === 404) throw new Error('Web search needs a newer Ollama. Update Ollama on your PC, then try again.');
  if (res.status === 429) throw new Error("You've reached Ollama's web search limit for now. Try again later.");
  throw new Error('Web search failed (' + res.status + ').');
}

const isWeb = (url) => /^https?:\/\//i.test(url || '');

export async function webSearch({ address, query, signal, fetchFn }) {
  const data = await post({
    address, path: '/api/experimental/web_search', body: { query, max_results: RESULTS }, signal, fetchFn,
  });
  return (data.results || []).filter((r) => isWeb(r.url)).map((r) => ({
    title: (r.title || r.url).trim(), url: r.url, content: (r.content || '').trim().slice(0, SNIPPET),
  }));
}

export async function openPage({ address, url, signal, fetchFn }) {
  const data = await post({ address, path: '/api/experimental/web_fetch', body: { url }, signal, fetchFn });
  return { title: (data.title || url).trim(), url, content: (data.content || '').trim().slice(0, PAGE) };
}

export function siteName(url) {
  const m = /^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(url || '');
  return m ? m[1] : url;
}

// The sources an answer used. Numbers stay the same if a page turns up twice.
export function sourceList() {
  const items = [];
  return {
    items,
    has: (url) => items.some((s) => s.url === url),
    add({ title, url }) {
      let i = items.findIndex((s) => s.url === url);
      if (i < 0) i = items.push({ title, url }) - 1;
      return i + 1;
    },
  };
}

// Numbers in older answers point at older sources, so the model shouldn't see them again.
export const stripCitations = (text) => text.replace(/ ?\[\d{1,2}\](?!\()/g, '');
export const withoutOldCitations = (messages) => messages.map((m) => (m.sources?.length && m.content ? { ...m, content: stripCitations(m.content) } : m));

// Splits "won [1]." into words and { n, url } pieces, for the numbers that match a source.
export function citationPieces(text, sources) {
  if (!sources?.length) return [text];
  return text.split(/(\[\d{1,2}\])/).filter(Boolean).map((p) => {
    const n = Number((/^\[(\d+)\]$/.exec(p) || [])[1]);
    return sources[n - 1] ? { n, url: sources[n - 1].url } : p;
  });
}

// Whether this chat may search. `here` is the chat's own choice, or null when it has none.
// Chats with files stay off until search is turned on there, because words from a file could end up in a search.
export const searchOn = ({ here, always, hasFiles }) => (here ?? (!!always && !hasFiles));
