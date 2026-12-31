// The phone side of files: the picker, PDFs, pictures and shared items.
import { requireNativeModule } from 'expo';
import { fetch as expoFetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import { MAX_FILE_BYTES, bytesToText, kindOf, makeFile } from './filetext.js';
import { readPage } from './webpage.js';

const MAX_SCANNED = 30; // Text recognition takes about a second a page.
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const reader = () => requireNativeModule('DocumentReader');

// Returns { file } for a document or { image } (base64 JPEG) for a picture. Throws a message fit to show.
export async function readItem({ uri, name, mime }) {
  const kind = kindOf(name, mime);
  if (kind === 'image') return { image: await reader().readImage(uri, 1600) };
  const source = new File(uri);
  if (source.size > MAX_FILE_BYTES) throw new Error(`${name} is too big. The limit is 50 MB.`);
  if (kind !== 'pdf') return { file: makeFile({ id: newId(), name, kind, text: bytesToText(kind, await source.bytes()) }) };
  const { pages, skipped } = await reader().readPdf(uri, MAX_SCANNED);
  const text = pages.map((p, i) => (p ? `[Page ${i + 1}]\n${p}` : '')).filter(Boolean).join('\n\n');
  const note = skipped ? `${skipped} scanned pages were not read.` : '';
  return { file: makeFile({ id: newId(), name, kind, text, pages: pages.length, note }) };
}

export async function readLink(url) {
  const page = await readPage(url, expoFetch);
  return { file: { ...makeFile({ id: newId(), name: page.title.slice(0, 80), kind: 'web', text: page.text }), url } };
}

// Opens the iOS file picker. Returns a list of { uri, name, mime }, empty when canceled.
export async function pickFiles() {
  const picked = await File.pickFileAsync({ multipleFiles: true });
  if (picked.canceled) return [];
  return picked.result.map((f) => ({ uri: f.uri, name: f.name, mime: f.type || '' }));
}

// Reads several things and keeps going when one fails. Returns { files, images, problems }.
export async function readAll(items, links = []) {
  const out = { files: [], images: [], problems: [] };
  for (const job of [...items.map((i) => () => readItem(i)), ...links.map((l) => () => readLink(l))]) {
    try {
      const { file, image } = await job();
      if (file) out.files.push(file); else out.images.push(image);
    } catch (e) { out.problems.push(e.message || "One of the items couldn't be read."); }
  }
  return out;
}
