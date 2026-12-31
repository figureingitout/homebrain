import test from 'node:test';
import assert from 'node:assert/strict';
import { addMemory, askedToRemember, loadMemories, removeMemory } from '../src/memory.js';
import { memoryStore } from './fakes.js';

test('adds once, and deletes', async () => {
  const s = memoryStore();
  await addMemory(s, ' I like  tea ');
  await addMemory(s, 'i like tea.');
  const [m, ...rest] = await loadMemories(s);
  assert.equal(m.text, 'I like tea');
  assert.equal(rest.length, 0);
  assert.deepEqual(await removeMemory(s, m.id), []);
});

test('spots a request to remember', () => {
  assert.equal(askedToRemember('Remember that I park on level 3'), 'I park on level 3');
  assert.equal(askedToRemember('Can you remember that my car is blue?'), 'my car is blue');
  assert.equal(askedToRemember('Remember that movie with the boat?'), '');
  assert.equal(askedToRemember('Do you remember that I like tea'), '');
  assert.equal(askedToRemember('How do I remember names?'), '');
});
