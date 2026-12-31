// Starts the PC helper. Also: node server.js --pair | --off | --on | --unpair | --state | --push-key <file> <team ID>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { saveKey } from './notify.js';
import { createHelper, isTailscale, makeLog, startPairing, PORT } from './core.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.HOMEBRAIN_DATA || path.join(process.env.LOCALAPPDATA || os.homedir(), 'HomeBrain', 'data');
fs.mkdirSync(dataDir, { recursive: true });
const offFile = path.join(dataDir, 'control-off-at-pc');

const commands = {
  '--pair': () => console.log('\n  Type this code in HomeBrain on your phone (Settings > PC control):\n\n      '
    + startPairing(dataDir).replace(/(\d{4})(\d{4})/, '$1 $2') + '\n\n  It works once, for 10 minutes. It replaces any phone that was connected before.\n'),
  '--off': () => { fs.writeFileSync(offFile, ''); makeLog(dataDir)({ type: 'switch', on: false, at_pc: true }); console.log('\n  PC control is off. Only this PC can turn it back on.\n'); },
  '--on': () => { fs.rmSync(offFile, { force: true }); makeLog(dataDir)({ type: 'switch', on: true, at_pc: true }); console.log('\n  PC control is allowed again.\n'); },
  '--push-key': () => { saveKey(dataDir, process.argv[3] || '', process.argv[4]); console.log('\n  The Apple key is saved. Notifications can now be sent.\n'); },
  '--unpair': () => { fs.rmSync(path.join(dataDir, 'phone.json'), { force: true }); console.log('\n  The phone was disconnected.\n'); },
  '--state': () => console.log(JSON.stringify({ paired: fs.existsSync(path.join(dataDir, 'phone.json')), offAtPc: fs.existsSync(offFile), tailscale: !!tailscaleIp() })),
};

function tailscaleIp() {
  const nets = os.networkInterfaces();
  const names = Object.keys(nets).sort((a, b) => /tailscale/i.test(b) - /tailscale/i.test(a));
  for (const n of names) for (const a of nets[n]) if (a.family === 'IPv4' && isTailscale(a.address)) return a.address;
  return null;
}

async function start() {
  const features = [];
  const dir = path.join(here, 'features');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js')).sort()) {
    features.push(await import(pathToFileURL(path.join(dir, f)).href));
  }
  const { server, log } = createHelper({ dataDir, features });
  let bound = null;
  server.on('error', (e) => { bound = null; log({ type: 'error', message: 'Could not listen: ' + e.code }); });
  // Listens only on the Tailscale address, and follows it if Tailscale starts late or changes.
  const follow = () => {
    const ip = tailscaleIp();
    if (ip === bound) return;
    const listen = () => { if (ip) { bound = ip; server.listen(PORT, ip); } else bound = null; };
    if (server.listening) { server.close(listen); server.closeAllConnections(); } else listen();
  };
  follow();
  setInterval(follow, 15000);
  log({ type: 'start' });
}

const cmd = process.argv[2];
if (cmd && !commands[cmd]) { console.error('Unknown option ' + cmd); process.exit(1); }
if (cmd) commands[cmd](); else await start();
