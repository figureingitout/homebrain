import test from 'node:test';
import assert from 'node:assert/strict';
import { briefingChat, parseTime, showTime } from '../src/briefings.js';

test('times are read the way people type them', () => {
  for (const [x, y] of [['7:30 am', '07:30'], ['7', '07:00'], ['7pm', '19:00'], ['12 am', '00:00'], ['12:15 PM', '12:15'], ['18:45', '18:45'], ['25', ''], ['13 pm', ''], ['soon', '']]) assert.equal(parseTime(x), y, x);
  assert.equal(showTime('00:05'), '12:05 AM');
  assert.equal(showTime('19:00'), '7:00 PM');
});
test('a briefing becomes a chat', () => {
  const c = briefingChat({ id: 'brief-1', at: new Date(2026, 11, 31, 7).getTime(), model: 'm', content: 'x', sources: [] });
  assert.equal(c.entry.title, 'Briefing, Thu, Dec 31');
  assert.deepEqual(c.messages.map((m) => m.role), ['user', 'assistant']);
});
