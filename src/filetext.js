// Turns a document's bytes into text. PDFs are the exception: iOS reads those (native/DocumentReader.swift).
import { strFromU8, unzipSync } from 'fflate';
import { decodeEntities, htmlToText } from './webpage.js';

export const MAX_FILE_BYTES = 50_000_000;
export const MAX_TEXT = 1_000_000; // About 400 pages. Kept with the chat, so it can't grow forever.
const MAX_UNZIPPED = 100_000_000;

export const extensionOf = (name) => (/\.([a-z0-9]+)$/i.exec(name || '') || [, ''])[1].toLowerCase();
export function kindOf(name, mime = '') {
  const ext = extensionOf(name);
  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (/^(jpe?g|png|heic|heif|webp|gif|tiff?|bmp)$/.test(ext) || /^image\//.test(mime)) return 'image';
  if (/^(docx|xlsx|pptx)$/.test(ext)) return ext;
  if (/^html?$/.test(ext)) return 'html';
  if (/^(doc|xls|ppt|pages|numbers|key|rtf|zip|mp3|m4a|wav|mp4|mov|epub)$/.test(ext) || /^(audio|video)\//.test(mime)) return 'unsupported';
  return 'text';
}

function openZip(bytes, wanted) {
  let total = 0;
  try {
    return unzipSync(bytes, { filter: (f) => {
      if (!wanted.test(f.name)) return false;
      total += f.originalSize;
      if (total > MAX_UNZIPPED) throw new Error('too big');
      return true;
    } });
  } catch (e) {
    throw new Error(e.message === 'too big' ? 'This file is too big to read.' : "This file can't be opened. It may be damaged or locked with a password.");
  }
}
const xmlText = (xml) => decodeEntities(xml.replace(/<[^>]+>/g, ''));
const byNumber = (a, b) => Number(/(\d+)\.xml$/.exec(a)[1]) - Number(/(\d+)\.xml$/.exec(b)[1]);

function docxText(bytes) {
  const part = openZip(bytes, /^word\/document\.xml$/)['word/document.xml'];
  if (!part) throw new Error("This doesn't look like a Word document.");
  return xmlText(strFromU8(part)
    .replace(/<w:(instrText|delText)\b[\s\S]*?<\/w:\1>/g, '')
    .replace(/<w:tab\/>/g, '\t').replace(/<w:(br|cr)\b[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n'));
}
function pptxText(bytes) {
  const parts = openZip(bytes, /^ppt\/slides\/slide\d+\.xml$/);
  return Object.keys(parts).sort(byNumber).map((name, i) =>
    `Slide ${i + 1}\n` + xmlText(strFromU8(parts[name]).replace(/<\/a:p>|<a:br\/>/g, '\n'))).join('\n\n');
}
function xlsxText(bytes) {
  const parts = openZip(bytes, /^xl\/(sharedStrings|workbook|worksheets\/sheet\d+)\.xml$/);
  const get = (n) => (parts[n] ? strFromU8(parts[n]) : '');
  // <rPh> holds pronunciation hints, not cell text.
  const shared = (get('xl/sharedStrings.xml').match(/<si\b[^>]*?(?:\/>|>[\s\S]*?<\/si>)/g) || []).map((si) => xmlText(si.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '')));
  return Object.keys(parts).filter((n) => n.includes('/worksheets/')).sort(byNumber).map((name, i) => {
    const rows = (get(name).match(/<row\b[^>]*>[\s\S]*?<\/row>/g) || []).map((row) =>
      (row.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []).map((c) => {
        const value = (/<v\b[^>]*>([\s\S]*?)<\/v>/.exec(c) || [, ''])[1];
        if (/^<c\b[^>]*\bt="s"/.test(c)) return shared[Number(value)] ?? '';
        if (/^<c\b[^>]*\bt="inlineStr"/.test(c)) return xmlText(c);
        return decodeEntities(value);
      }).join('\t').trimEnd());
    return `Sheet ${i + 1}\n` + rows.filter(Boolean).join('\n');
  }).join('\n\n');
}
function plainText(bytes) {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    const little = bytes[0] === 0xff;
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) out += String.fromCharCode(little ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1]);
    return out;
  }
  if (bytes.subarray(0, 8000).includes(0)) throw new Error("HomeBrain can't read this kind of file.");
  return strFromU8(bytes).replace(/^\ufeff/, '');
}

export function bytesToText(kind, bytes) {
  const read = { docx: docxText, pptx: pptxText, xlsx: xlsxText, html: (b) => htmlToText(plainText(b)).text, text: plainText }[kind];
  if (!read) throw new Error("HomeBrain can't read this kind of file. PDF, Word, Excel, PowerPoint and text files work.");
  return read(bytes);
}

// The shape kept on a message or in a project. `note` tells the person about anything left out.
export function makeFile({ id, name, kind, text, pages, note = '' }) {
  const clean = text.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean) throw new Error(`No text was found in ${name}.`);
  const notes = [note, clean.length > MAX_TEXT ? 'Only the first part was kept, because the file is very long.' : ''].filter(Boolean);
  return { id, name, kind, ...(pages ? { pages } : {}), ...(notes.length ? { note: notes.join(' ') } : {}), text: clean.slice(0, MAX_TEXT) };
}
