import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanAddress, listModels, modelName, splitThinking, streamChat, toApiMessages } from '../src/ollama.js';
import { chatTime, groupChats, searchChats } from '../src/chats.js';
import { parseBlocks, parseInline, toSpeech } from '../src/markdown.js';

const json = (body, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body, text: async () => JSON.stringify(body) });
const stream = (...chunks) => ({ ok: true, body: new Blob(chunks).stream() });

test('addresses get http and lose the trailing slash', () => {
  assert.equal(cleanAddress(' my-pc:11434/ '), 'http://my-pc:11434');
  assert.equal(cleanAddress(''), '');
});

test('models are listed with what they can do, without cloud or embedding models', async () => {
  const show = { 'gemma3:12b': ['completion', 'vision'], 'qwen3:30b': ['completion', 'thinking'], 'nomic:latest': ['embedding'] };
  const models = await listModels('pc', async (url, o) => {
    if (url.endsWith('/api/tags')) return json({ models: [...Object.keys(show).map((name) => ({ name })), { name: 'big:cloud' }] });
    if (url.endsWith('/api/ps')) return json({ models: [{ name: 'gemma3:12b' }] });
    return json({ capabilities: show[JSON.parse(o.body).model] });
  });
  assert.deepEqual(models.map((m) => [m.id, m.vision, m.thinking, m.ready]), [['gemma3:12b', true, false, true], ['qwen3:30b', false, true, false]]);
});

test('an older Ollama without the extra details still lists models', async () => {
  const models = await listModels('pc', async (url) => (url.endsWith('/api/tags') ? json({ models: [{ name: 'a' }] }) : json({}, false)));
  assert.deepEqual(models.map((m) => [m.id, m.vision]), [['a', null]]);
});

test('a PC that never answers times out', async () => {
  const hang = (url, { signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('aborted'))));
  await assert.rejects(listModels('pc', hang, 20));
});

test('model names are readable and can be your own', () => {
  assert.equal(modelName('hf.co/x/gemma3:latest'), 'gemma3');
  assert.equal(modelName('qwen3:30b'), 'qwen3 30b');
  assert.equal(modelName('qwen3:30b', { 'qwen3:30b': 'Deep thinker' }), 'Deep thinker');
});

test('thinking tags are split from the answer, finished or not', () => {
  assert.deepEqual(splitThinking('<think>hm</think>\n\nYes'), { thinking: 'hm', content: 'Yes' });
  assert.deepEqual(splitThinking('<think>hm'), { thinking: 'hm', content: '' });
  assert.deepEqual(splitThinking('Yes'), { thinking: '', content: 'Yes' });
});

test('streaming joins split lines and keeps thinking apart', async () => {
  let text = '', thinking = '';
  await streamChat({ address: 'pc', model: 'm', messages: [], onText: (t) => { text += t; }, onThinking: (t) => { thinking += t; },
    fetchFn: async () => stream('{"message":{"thinking":"hm"}}\n{"message":{"con', 'tent":"Hé"}}\n{"message":{"content":"llo"},"done":true}') });
  assert.equal(text, 'Héllo');
  assert.equal(thinking, 'hm');
});

test('a dropped connection and an Ollama error are both reported', async () => {
  const run = (res) => streamChat({ address: 'pc', model: 'm', messages: [], onText: () => {}, fetchFn: async () => res });
  await assert.rejects(run(stream('{"message":{"content":"Hi"}}\n')), /dropped/);
  await assert.rejects(run(json({ error: 'model not found' }, false)), (e) => e.fromOllama && e.message === 'model not found');
});

test('empty answers are not sent back to the model', () => {
  assert.deepEqual(toApiMessages(' ', [{ role: 'user', content: 'a', image: 'x' }, { role: 'assistant', content: '' }]), [{ role: 'user', content: 'a', images: ['x'] }]);
});

test('chats are grouped by day, pinned first', () => {
  const now = new Date(2026, 11, 30, 20);
  const at = (d, h) => new Date(2026, 11, d, h).getTime();
  const chats = [{ id: 'a', at: at(1, 9) }, { id: 'b', at: at(30, 1) }, { id: 'c', at: at(29, 23) }, { id: 'd', at: at(2, 1), pinned: true }, { id: 'e', at: at(25, 1) }];
  assert.deepEqual(groupChats(chats, now).map((g) => g.label + ':' + g.items.map((c) => c.id)), ['Pinned:d', 'Today:b', 'Yesterday:c', 'This week:e', 'Earlier:a']);
  const t = at(3, 3);
  assert.equal(chatTime({ id: t.toString(36) + 'abcd' }), t);
});

test('search looks inside chats', () => {
  const chats = [{ id: '1', title: 'Shelf' }, { id: '2', title: 'Dinner' }];
  assert.deepEqual(searchChats(chats, { 2: 'Use basil and garlic' }, 'garlic BASIL').map((c) => c.id), ['2']);
});

test('markdown blocks', () => {
  const types = (t) => parseBlocks(t).map((b) => b.type);
  assert.deepEqual(types('# Hi\n\ntext\n- a\n  more\n1. b\n> q\n\n---\n| a | b |\n|---|---|\n| 1 | 2 |\n```js\nx\n\ny'), ['heading', 'text', 'item', 'item', 'quote', 'rule', 'table', 'code']);
  assert.deepEqual(parseBlocks('| a | b |\n|---|:-:|\n| 1 | 2 |')[0].rows, [['a', 'b'], ['1', '2']]);
  assert.equal(parseBlocks('- a\n  more')[0].text, 'a more');
  assert.equal(parseBlocks('```\na\n\nb')[0].text, 'a\n\nb');
});

test('markdown inside a line', () => {
  assert.deepEqual(parseInline('a **b** *c* `d*e*` [f](https://x.y)').map((p) => p.type + ':' + p.text), ['plain:a ', 'bold:b', 'plain: ', 'italic:c', 'plain: ', 'code:d*e*', 'plain: ', 'link:f']);
  assert.deepEqual(parseInline('2 * 3 * 4 and snake_case_name').map((p) => p.type), ['plain']);
  assert.deepEqual(parseInline('[x](javascript:1)').map((p) => p.type), ['plain']);
});

test('reading aloud leaves out symbols and code', () => {
  assert.equal(toSpeech('## **Yes**\n```\nrm\n```'), 'Yes\nThere is some code here.');
});
