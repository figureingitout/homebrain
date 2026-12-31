// Sends notifications to the phone straight through Apple, using Justin's own Apple key.
// The words are always general, so nothing from a chat passes through Apple.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http2 from 'node:http2';
import path from 'node:path';
import { readJson, writeJson } from './core.js';

const TOPIC = 'com.justin.homebrain';
const HOST = 'https://api.push.apple.com';
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

const keyFile = (dataDir) => path.join(dataDir, 'apple-push-key.json');
const tokenFile = (dataDir) => path.join(dataDir, 'push-token.json');

// file is the AuthKey_XXXXXXXXXX.p8 that Apple lets you download once. Its name holds the key's id.
export function saveKey(dataDir, file, teamId) {
  const keyId = (/^AuthKey_([A-Z0-9]{10})\.p8$/.exec(path.basename(file)) || [])[1];
  if (!keyId) throw new Error('The file should be named like AuthKey_ABC1234567.p8, as Apple named it.');
  if (!/^[A-Z0-9]{10}$/.test(teamId || '')) throw new Error('The team ID is 10 letters and numbers.');
  const key = fs.readFileSync(file, 'utf8');
  crypto.createPrivateKey(key); // Throws if it isn't a key.
  writeJson(keyFile(dataDir), { keyId, teamId, key });
}

export function makeJwt({ keyId, teamId, key }, now = Date.now()) {
  const text = b64({ alg: 'ES256', kid: keyId }) + '.' + b64({ iss: teamId, iat: Math.floor(now / 1000) });
  return text + '.' + crypto.sign('sha256', Buffer.from(text), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
}

function post(host, token, headers, payload) {
  return new Promise((resolve, reject) => {
    const client = http2.connect(host);
    client.setTimeout(20000, () => { client.destroy(); reject(new Error('Apple did not answer.')); });
    client.on('error', reject);
    const req = client.request({ ':method': 'POST', ':path': '/3/device/' + token, ...headers });
    let status = 0; let body = '';
    req.on('response', (h) => { status = h[':status']; });
    req.on('data', (d) => { body += d; });
    req.on('error', reject);
    req.on('end', () => { client.close(); let reason = ''; try { reason = JSON.parse(body).reason; } catch {} resolve({ status, reason }); });
    req.end(JSON.stringify(payload));
  });
}

export function createNotifier({ dataDir, log, host = HOST }) {
  return {
    state: () => ({ key: !!readJson(keyFile(dataDir)), phone: !!readJson(tokenFile(dataDir)) }),
    setToken(token) {
      if (token === null) return fs.rmSync(tokenFile(dataDir), { force: true });
      if (!/^[0-9a-f]{32,200}$/i.test(token || '')) throw Object.assign(new Error('Not a phone token.'), { status: 400 });
      writeJson(tokenFile(dataDir), { token });
    },
    // Never throws: a missing notification must not spoil the answer. Resolves to true if Apple took it.
    async send({ title, body, data = {} }) {
      const key = readJson(keyFile(dataDir));
      const saved = readJson(tokenFile(dataDir));
      if (!key || !saved) return false;
      try {
        const { status, reason } = await post(host, saved.token, {
          authorization: 'bearer ' + makeJwt(key), 'apns-topic': TOPIC, 'apns-push-type': 'alert', 'apns-priority': '10',
          'apns-expiration': String(Math.floor(Date.now() / 1000) + 12 * 3600),
        }, { aps: { alert: { title, body }, sound: 'default' }, body: data });
        if (status === 200) return true;
        // The app was removed, or the phone got a new token. The app sends a fresh one when it opens.
        if (status === 410 || reason === 'BadDeviceToken') fs.rmSync(tokenFile(dataDir), { force: true });
        log({ type: 'error', message: 'Apple refused a notification: ' + (reason || status) });
      } catch (e) { log({ type: 'error', message: 'Could not send a notification: ' + e.message }); }
      return false;
    },
  };
}
