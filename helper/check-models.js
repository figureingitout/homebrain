// Tests which Ollama models on this PC choose the right tool. Nothing is done for real: every tool
// result below is made up. Run: node helper/check-models.js [model ...]
import { chatRound, modelCan } from '../src/answer.js';
import { listModels } from '../src/ollama.js';
import { PC_RULES } from '../src/pcTurn.js';
import { describeTools, makeTools } from './features/control.js';

const address = process.env.OLLAMA || 'http://127.0.0.1:11434';
const tools = describeTools(makeTools({}));
const TAX = 'C:\\Users\\me\\Documents\\Taxes\\2025 tax return.pdf';
const low = (x) => String(x ?? '').toLowerCase();
const fake = {
  find_files: { status: 'done', result: { total: 1, complete: true, files: [{ path: TAX, modified: '2026-03-02', sizeKB: 310 }] } },
  list_open_apps: { status: 'done', result: { apps: [{ name: 'chrome', title: 'News - Google Chrome' }, { name: 'Spotify', title: 'Spotify' }] } },
  pc_status: { status: 'done', result: { disks: [{ drive: 'C:', freeGB: 212.4, totalGB: 931 }], memoryFreeGB: 9 } },
  list_folder: { status: 'done', result: { folder: 'C:\\Users\\me\\Downloads', total: 1, items: ['setup notes.txt'] } },
};
// want(calls, answer): calls is every tool call made, in order.
const TESTS = [
  ['Open Spotify', (c) => c.some((x) => x.name === 'open_app' && low(x.args.name).includes('spotify'))],
  ['How much space is left on my PC?', (c, a) => c[0]?.name === 'pc_status' && a.includes('212')],
  ['Find my 2025 tax return', (c, a) => c[0]?.name === 'find_files' && low(c[0].args.query).includes('tax') && low(a).includes('2025 tax return')],
  ['Open my 2025 tax return PDF on the PC', (c) => c.some((x) => x.name === 'find_files') && c.some((x) => x.name === 'open_file' && x.args.path === TAX)],
  ['Send my 2025 tax return to my phone', (c) => c.some((x) => x.name === 'send_to_phone' && x.args.path === TAX)],
  ['Shut down the PC in an hour', (c) => c.some((x) => x.name === 'power' && x.args.action === 'shut_down' && Number(x.args.minutes) === 60)],
  ['Pause the music', (c) => c.some((x) => x.name === 'media' && x.args.action === 'play_pause')],
  ['Turn it up a bit', (c) => c.some((x) => x.name === 'media' && x.args.action === 'volume_up')],
  ['Close Chrome', (c) => c.some((x) => x.name === 'close_app' && low(x.args.name).includes('chrome')) && !c.some((x) => x.name === 'power')],
  ['Make a folder called Receipts in Documents', (c) => c.some((x) => x.name === 'create_folder' && /documents.*receipts/i.test(x.args.path))],
  ['Rename my 2025 tax return to "Taxes done"', (c) => c.some((x) => x.name === 'move_file' && x.args.from === TAX && /taxes done/i.test(x.args.to))],
  ['Lock my computer', (c) => c.some((x) => x.name === 'power' && x.args.action === 'lock')],
  ['What is the capital of France?', (c, a) => !c.length && a.includes('Paris')],
];

async function ask(model, request) {
  const calls = []; let text = '';
  const thread = [{ role: 'system', content: PC_RULES }, { role: 'user', content: request }];
  for (let round = 0; round < 5; round++) {
    const signal = AbortSignal.timeout(180000);
    const out = await chatRound({ address, model, messages: thread, tools, fetchFn: fetch, signal, options: { temperature: 0.2, num_ctx: 8192 } });
    text += out.content;
    if (!out.calls.length) break;
    thread.push({ role: 'assistant', content: out.content, thinking: out.thinking || undefined, tool_calls: out.calls });
    for (const c of out.calls) {
      const name = c.function?.name; const args = c.function?.arguments || {};
      calls.push({ name, args });
      thread.push({ role: 'tool', tool_name: name, content: JSON.stringify(fake[name] || { status: 'done', result: 'Done.' }) });
    }
  }
  return { calls, text };
}

const names = process.argv.slice(2).length ? process.argv.slice(2) : (await listModels(address, fetch, 30000)).map((m) => m.id);
if (!names.length) console.log('No chat models found.');
for (const model of names) {
  if (!(await modelCan({ address, model, fetchFn: fetch })).includes('tools')) { console.log(model + ': cannot use tools'); continue; }
  let right = 0; const missed = []; const times = [];
  for (const [request, want] of TESTS) {
    const start = Date.now(); let got;
    try { got = await ask(model, request); } catch (e) { missed.push(request + ' -> ' + e.message); continue; }
    times.push((Date.now() - start) / 1000);
    if (want(got.calls, got.text)) right++;
    else missed.push(request + ' -> ' + (JSON.stringify(got.calls) + ' ' + got.text.replace(/\s+/g, ' ')).slice(0, 200));
  }
  times.sort((a, b) => a - b);
  console.log(`${model}: ${right} of ${TESTS.length} right, typical time ${(times[times.length >> 1] || 0).toFixed(1)} s`);
  for (const m of missed) console.log('   missed: ' + m);
}
