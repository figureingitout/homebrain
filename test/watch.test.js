import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { register } from '../helper/features/watch.js';

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hbw-'));
  const dl = path.join(dir, 'dl'); fs.mkdirSync(dl);
  const w = { sent: [], now: 1e12, disks: { drive: 'C:', freeGB: 50, totalGB: 100 }, page: 'Price: $10\nIn stock', dl, tick: 0 };
  const routes = {};
  Object.assign(w, register({ dataDir: dir, log() {}, route: (m, p, h) => { routes[m + ' ' + p] = h; } }, {
    timers: false, downloadsDir: dl, now: () => w.now, notifier: { send: async (n) => { w.sent.push(n); } },
    run: async () => ({ disks: w.disks }), read: async () => { if (w.down) throw new Error('No answer'); return { title: 'Shop', text: w.page + '\nVisitors: ' + w.tick++ }; },
  }));
  w.call = (k, x = {}) => routes[k]({ params: {}, body: {}, ...x });
  w.put = (n, body) => fs.writeFileSync(path.join(dl, n), body);
  return w;
}

test('a long download is announced once, short and canceled ones are not', async () => {
  const w = setup();
  w.put('old.zip', 'x');
  await w.call('PUT /watch', { body: { downloads: true } });
  const step = async (ms) => { w.now += ms; await w.lookDownloads(); };
  await step(0);
  w.put('Unconfirmed 1.crdownload', 'x'); await step(1000);
  fs.renameSync(path.join(w.dl, 'Unconfirmed 1.crdownload'), path.join(w.dl, 'small.zip')); await step(15000);
  assert.equal(w.sent.length, 0);
  w.put('b.crdownload', 'x'); w.put('fox.iso', ''); w.put('fox.iso.part', 'x'); await step(1000);
  await step(70000);
  fs.rmSync(path.join(w.dl, 'b.crdownload')); await step(1000);
  assert.equal(w.sent.length, 0);
  fs.renameSync(path.join(w.dl, 'fox.iso.part'), path.join(w.dl, 'fox.iso')); await step(1000); await step(1000);
  assert.deepEqual((await w.call('GET /watch')).alerts.map((a) => a.title), ['fox.iso finished downloading']);
  assert.equal(w.sent.length, 1);
  assert.ok(!JSON.stringify(w.sent).includes('fox'));
});

test('a nearly full drive is announced once until it has room again', async () => {
  const w = setup();
  await w.call('PUT /watch', { body: { drives: true } });
  for (const free of [50, 9, 8, 11, 9, 13, 9]) { w.disks.freeGB = free; await w.lookDrives(); }
  assert.equal(w.sent.length, 2);
});

test('a page alert ignores parts that change every time', async () => {
  const w = setup();
  const s = await w.call('POST /watch/pages', { body: { url: 'shop.example/item' } });
  assert.equal(s.pages[0].url, 'https://shop.example/item');
  assert.equal(s.pages[0].lines, undefined);
  await w.lookPages(); await w.lookPages();
  w.down = true; await w.lookPages(); w.down = false;
  assert.equal(w.sent.length, 0);
  w.page = 'Price: $8\nIn stock'; await w.lookPages(); await w.lookPages();
  assert.equal(w.sent.length, 1);
  const { alerts, pages } = await w.call('GET /watch');
  assert.deepEqual(alerts[0].added, ['Price: $8']);
  await assert.rejects(w.call('POST /watch/pages', { body: { url: 'https://shop.example/item' } }), /already/);
  assert.equal((await w.call('DELETE /watch/pages/:id', { params: { id: pages[0].id } })).pages.length, 0);
});

test('nothing is looked at while everything is off', async () => {
  const w = setup();
  w.disks.freeGB = 1; await w.lookDrives(); await w.lookDownloads(); await w.lookPages();
  assert.equal(w.sent.length, 0);
});
