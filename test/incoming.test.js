import test from 'node:test';
import assert from 'node:assert/strict';
import { createCollection, modelFor } from '../src/collections.js';
import { readIntent, sortShared } from '../src/incoming.js';

test('shared things are sorted into text, links and files', () => {
  assert.deepEqual(sortShared([
    { shareType: 'url', value: 'https://example.com/a' },
    { shareType: 'text', value: 'https://example.com/a' },
    { shareType: 'text', value: 'look at this' },
    { shareType: 'file', value: 'file:///x/My%20Lease.pdf', mimeType: 'application/pdf' },
    { shareType: 'url', value: 'tel:123' },
  ]), {
    text: 'look at this', links: ['https://example.com/a'],
    items: [{ uri: 'file:///x/My%20Lease.pdf', name: 'My Lease.pdf', mime: 'application/pdf' }],
  });
});

test('Siri requests are checked before use', () => {
  assert.deepEqual(readIntent({ name: 'ask', params: { question: ' hi ' } }), { type: 'ask', question: 'hi', assistantId: '' });
  assert.deepEqual(readIntent({ name: 'talk' }), { type: 'talk' });
  assert.equal(readIntent({ name: 'ask', params: {} }), null);
  assert.equal(readIntent({ name: 'other', params: { question: 'x' } }), null);
});

test('assistants save, replace and delete, even at the same time', async () => {
  const data = {};
  const store = { getItem: async (k) => data[k] ?? null, setItem: async (k, v) => { data[k] = v; } };
  const changed = [];
  const list = createCollection(store, 'assistants', (k) => changed.push(k));
  await Promise.all([list.save({ id: '1', name: 'A' }), list.save({ id: '2', name: 'B' })]);
  await list.save({ id: '1', name: 'A2' });
  assert.deepEqual((await list.load()).map((x) => x.name), ['A2', 'B']);
  assert.deepEqual(await list.remove('1'), [{ id: '2', name: 'B' }]);
  assert.equal(changed.length, 4);
});

test("an assistant's model is used only while the PC has it", () => {
  assert.equal(modelFor({ model: 'coder' }, 'main', ['main', 'coder']), 'coder');
  assert.equal(modelFor({ model: 'gone' }, 'main', ['main']), 'main');
  assert.equal(modelFor(null, 'main', ['main']), 'main');
});
