import test from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { bytesToText, kindOf, makeFile, MAX_TEXT } from '../src/filetext.js';
import { countTokens, fileContext, NUM_CTX, splitText } from '../src/filecontext.js';
import { buildPrompt } from '../src/prompt.js';
import { htmlToText, readPage } from '../src/webpage.js';

const zip = (files) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));

test('kinds come from the name first, then the type', () => {
  assert.equal(kindOf('Lease.PDF'), 'pdf');
  assert.equal(kindOf('IMG_1.HEIC'), 'image');
  assert.equal(kindOf('scan', 'application/pdf'), 'pdf');
  assert.equal(kindOf('old.doc'), 'unsupported');
  assert.equal(kindOf('main.py'), 'text');
});

test('Word: paragraphs, tabs, entities, and no deleted text', () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>Rent &amp; bills</w:t></w:r></w:p><w:p><w:r><w:t>A</w:t><w:tab/><w:t>B</w:t></w:r><w:del><w:r><w:delText>gone</w:delText></w:r></w:del></w:p></w:body></w:document>';
  assert.equal(bytesToText('docx', zip({ 'word/document.xml': xml })).trim(), 'Rent & bills\nA\tB');
});

test('Excel: shared strings, numbers, inline text and empty cells', () => {
  const text = bytesToText('xlsx', zip({
    'xl/sharedStrings.xml': '<sst><si><t>Item</t></si><si/><si><r><t>Co</t></r><r><t>st</t></r></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Rent</t></is></c><c r="B2" s="1"/><c r="C2"><v>950.5</v></c></row></sheetData></worksheet>',
  }));
  assert.equal(text, 'Sheet 1\nItem\tCost\nRent\t\t950.5');
});

test('PowerPoint: slides in number order', () => {
  const slide = (t) => `<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`;
  const text = bytesToText('pptx', zip({ 'ppt/slides/slide10.xml': slide('ten'), 'ppt/slides/slide2.xml': slide('two'), 'ppt/slides/slide1.xml': slide('one') }));
  assert.deepEqual(text.match(/one|two|ten/g), ['one', 'two', 'ten']);
});

test('files that cannot be read say so', () => {
  assert.throws(() => bytesToText('text', new Uint8Array([1, 0, 2, 0])), /can't read/);
  assert.throws(() => bytesToText('docx', strToU8('not a zip')), /can't be opened/);
  assert.throws(() => bytesToText('unsupported', new Uint8Array()), /PDF, Word/);
  assert.throws(() => makeFile({ id: '1', name: 'a.txt', kind: 'text', text: '  \n' }), /No text/);
  assert.match(makeFile({ id: '1', name: 'a.txt', kind: 'text', text: 'x'.repeat(MAX_TEXT + 1) }).note, /first part/);
});

test('splitting loses nothing', () => {
  const text = Array.from({ length: 300 }, (_, i) => `Sentence number ${i} here.`).join(' ');
  assert.equal(splitText(text).join(' ').replace(/\s+/g, ' '), text);
  assert.ok(splitText('x'.repeat(5000)).length > 1);
});

const filler = (n) => Array.from({ length: n }, (_, i) => `Paragraph ${i} covers ordinary matters of no interest at all to anybody reading.`).join('\n\n');

test('short files go whole', () => {
  const { text, partial } = fileContext([{ name: 'a.txt', text: 'hello there' }], 'what?');
  assert.match(text, /hello there/);
  assert.deepEqual(partial, []);
});

test('a long file is cut to the parts that answer the question, and fits', () => {
  const long = filler(2000) + '\n\nThe security deposit is 1,450 dollars.\n\n' + filler(2000);
  const { text, partial } = fileContext([{ name: 'lease.pdf', text: long }, { name: 'note.txt', text: 'short note' }], 'How much is the security deposit?');
  assert.match(text, /1,450/);
  assert.match(text, /short note/);
  assert.deepEqual(partial, ['lease.pdf']);
  assert.ok(countTokens(text) < NUM_CTX - 1500, String(countTokens(text)));
});

test('a summary of a long file sees the whole length of it', () => {
  const long = Array.from({ length: 3000 }, (_, i) => `Line ${i} of the report with some more words in it.`).join('\n\n');
  const { text } = fileContext([{ name: 'r.pdf', text: long }], 'Summarize this');
  const seen = [...text.matchAll(/Line (\d+)/g)].map((m) => Number(m[1]));
  for (let third = 0; third < 3; third++) assert.ok(seen.some((n) => n >= third * 1000 && n < (third + 1) * 1000), 'third ' + third);
  assert.deepEqual(seen, [...seen].sort((a, b) => a - b));
});

test('the prompt joins rules, project, assistant and files, and only then sets the context size', () => {
  const plain = buildPrompt({ rules: 'Rules.', messages: [{ role: 'user', content: 'hi', image: 'abc' }, { role: 'assistant', content: '' }] });
  assert.deepEqual(plain.messages, [{ role: 'system', content: 'Rules.' }, { role: 'user', content: 'hi', images: ['abc'] }]);
  assert.equal(plain.options, undefined);
  const full = buildPrompt({
    rules: 'Rules.', assistant: { instructions: 'Be a writer.' },
    project: { name: 'House', instructions: 'We rent.', files: [{ name: 'p.txt', text: 'project file' }] },
    messages: [{ role: 'user', content: 'read it', files: [{ name: 'm.txt', text: 'message file' }] }],
  });
  const system = full.messages[0].content;
  const order = ['Rules.', 'We rent.', 'Be a writer.', 'project file', 'message file'].map((s) => system.indexOf(s));
  assert.ok(order.every((n) => n >= 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.equal(full.messages[1].content, '[Attached: m.txt]\nread it');
  assert.equal(full.options.num_ctx, NUM_CTX);
});

test('web pages: article text without menus or scripts', async () => {
  const html = `<html><head><title>Big &amp; News</title></head><body><nav>Menu</nav><script>var x="<p>no</p>"</script><article><h1>Head</h1><p>${'Words here. '.repeat(120)}</p><ul><li>One</li><li>Two</li></ul></article><footer>Foot</footer></body></html>`;
  const page = htmlToText(html);
  assert.equal(page.title, 'Big & News');
  assert.match(page.text, /^Head\n\nWords/);
  assert.match(page.text, /• One\n• Two/);
  assert.doesNotMatch(page.text, /Menu|Foot|var x/);
  const reply = (body, type, status = 200) => async () => new Response(body, { status, headers: { 'content-type': type } });
  assert.equal((await readPage('https://a.b', reply(html, 'text/html'))).title, 'Big & News');
  await assert.rejects(readPage('https://a.b', reply('<html><body>Sign in</body></html>', 'text/html')), /sign-in/);
  await assert.rejects(readPage('https://a.b', reply('x', 'video/mp4')), /readable/);
  await assert.rejects(readPage('file:///etc/passwd', reply('x', 'text/html')), /web addresses/);
});
