// Turns the Markdown that models write into simple blocks. No React in here, so it can be tested on its own.
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
const isRule = (l) => /^\s*([-*_])(\s*\1){2,}\s*$/.test(l);
const isDivider = (l) => l !== undefined && l.includes('-') && l.includes('|') && /^[\s|:-]+$/.test(l);
const listItem = (l) => l.match(/^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/);

export function parseBlocks(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^\s*(```+|~~~+)\s*(\S*)/);
    if (fence) {
      const code = [];
      i++;
      // While the answer is still arriving the closing fence may be missing, so run to the end.
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) code.push(lines[i++]);
      i++;
      out.push({ type: 'code', lang: fence[2], text: code.join('\n') });
      continue;
    }
    if (!line.trim()) { i++; continue; }
    const head = line.match(/^#{1,6}\s+(.*?)\s*#*$/);
    if (head) { out.push({ type: 'heading', text: head[1] }); i++; continue; }
    if (isRule(line)) { out.push({ type: 'rule' }); i++; continue; }
    if (line.includes('|') && isDivider(lines[i + 1])) {
      const rows = [cells(line)];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]));
      out.push({ type: 'table', rows });
      continue;
    }
    if (/^\s*>/.test(line)) {
      const quote = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push({ type: 'quote', text: quote.join('\n').trim() });
      continue;
    }
    const item = listItem(line);
    if (item) {
      let body = item[3];
      i++;
      while (i < lines.length && lines[i].trim() && /^\s{2,}/.test(lines[i]) && !listItem(lines[i]) && !/^\s*(```|~~~)/.test(lines[i])) body += ' ' + lines[i++].trim();
      const mark = /\d/.test(item[2]) ? item[2].replace(')', '.') : '•';
      out.push({ type: 'item', mark, depth: Math.min(3, Math.floor(item[1].replace(/\t/g, '  ').length / 2)), text: body });
      continue;
    }
    const para = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !/^\s*(```|~~~|>|#{1,6}\s)/.test(lines[i]) && !listItem(lines[i]) && !isRule(lines[i]) && !(lines[i].includes('|') && isDivider(lines[i + 1]))) para.push(lines[i++]);
    out.push({ type: 'text', text: para.map((p) => p.trimEnd()).join('\n') });
  }
  return out;
}

// Splits a line into plain, bold, italic, code and link pieces.
export function parseInline(text) {
  const out = [];
  const re = /(`+)([\s\S]*?[^`])\1(?!`)|\*\*(?=\S)([\s\S]*?\S)\*\*|(?<![\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w*])|(?<!\w)_(?=\S)([^_\n]*?\S)_(?!\w)|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let last = 0;
  for (let m; (m = re.exec(text)); ) {
    if (m.index > last) out.push({ type: 'plain', text: text.slice(last, m.index) });
    if (m[1]) out.push({ type: 'code', text: m[2].trim() });
    else if (m[3]) out.push({ type: 'bold', text: m[3] });
    else if (m[4] || m[5]) out.push({ type: 'italic', text: m[4] || m[5] });
    else out.push({ type: 'link', text: m[6], url: m[7] });
    last = re.lastIndex;
  }
  if (last < text.length) out.push({ type: 'plain', text: text.slice(last) });
  return out;
}

// What the phone should say out loud: the words without the symbols, and no code.
export function toSpeech(text) {
  return parseBlocks(text).map((b) => {
    if (b.type === 'code') return 'There is some code here.';
    if (b.type === 'rule') return '';
    const plain = (t) => parseInline(t).map((p) => p.text).join('');
    if (b.type === 'table') return b.rows.map((r) => r.map(plain).join(', ')).join('. ');
    return plain(b.text);
  }).filter(Boolean).join('\n');
}
