import test from 'node:test';
import assert from 'node:assert/strict';
import { citationPieces, searchOn, withoutOldCitations } from '../src/search.js';

test('numbers become links only when they match a source', () => {
  const sources = [{ url: 'https://a.com' }];
  assert.deepEqual(citationPieces('won [1] by [7].', sources), ['won ', { n: 1, url: 'https://a.com' }, ' by [7].'].flatMap((p) => (p === ' by [7].' ? [' by ', '[7]', '.'] : [p])));
  assert.deepEqual(citationPieces('a[1]', undefined), ['a[1]']);
});
test('old source numbers are not sent back to the model', () => {
  assert.deepEqual(withoutOldCitations([{ content: 'won [1].', sources: [{}] }, { content: 'a[1]' }]).map((m) => m.content), ['won.', 'a[1]']);
});
test('chats with files search only when turned on there', () => {
  assert.equal(searchOn({ here: null, always: true, hasFiles: true }), false);
  assert.equal(searchOn({ here: true, always: false, hasFiles: true }), true);
  assert.equal(searchOn({ here: false, always: true }), false);
  assert.equal(searchOn({ here: null, always: true }), true);
});
