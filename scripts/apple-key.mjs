// Checks the Apple secrets before a Mac is used, and rebuilds the .p8 key if pasting changed its line breaks.
// The logs are public, so this never prints a secret, only what is wrong with it.
//   node scripts/apple-key.mjs check          check the secrets and ask Apple whether they work
//   node scripts/apple-key.mjs write <file>   write the cleaned-up key to a file
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

export function cleanKey(raw) {
  let text = (raw || '').replace(/\\r|\\n/g, '\n');
  if (!text.includes('-----')) {
    // Some people paste a base64 copy of the whole file.
    const decoded = Buffer.from(text, 'base64').toString('latin1');
    if (decoded.includes('-----BEGIN')) text = decoded;
  }
  const body = text.replace(/-----[^-]*-----/g, '').replace(/[^A-Za-z0-9+/=]/g, '');
  if (body.length < 100) throw new Error(`it holds only ${body.length} key characters, so it is not the contents of the .p8 file`);
  const pem = `-----BEGIN PRIVATE KEY-----\n${body.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n`;
  let key;
  try { key = createPrivateKey(pem); } catch { throw new Error(`it has ${body.length} key characters but they do not form a key; part of the file may be missing`); }
  if (key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new Error('it is a different kind of key, not an App Store Connect one');
  return pem;
}

export function token(pem, keyId, issuer) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const data = `${b64({ alg: 'ES256', kid: keyId, typ: 'JWT' })}.${b64({ iss: issuer, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' })}`;
  return `${data}.${sign('sha256', Buffer.from(data), { key: pem, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

async function check(env) {
  const problems = [];
  const keyId = (env.ASC_KEY_ID || '').trim(), issuer = (env.ASC_ISSUER_ID || '').trim(), team = (env.APPLE_TEAM_ID || '').trim();
  let pem;
  try { pem = cleanKey(env.ASC_KEY_P8); } catch (e) { problems.push(`ASC_KEY_P8: ${e.message}.`); }
  if (!/^[A-Z0-9]{10}$/.test(keyId)) problems.push(`ASC_KEY_ID: expected 10 capital letters and digits, got ${keyId.length} characters in another form.`);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(issuer)) problems.push(`ASC_ISSUER_ID: expected an ID like 12345678-1234-1234-1234-123456789012, got ${issuer.length} characters in another form.`);
  if (!/^[A-Z0-9]{10}$/.test(team)) problems.push(`APPLE_TEAM_ID: expected 10 capital letters and digits, got ${team.length} characters in another form.`);
  if (problems.length) return problems;

  const bundleId = JSON.parse(readFileSync('app.json', 'utf8')).expo.ios.bundleIdentifier;
  const res = await fetch(`https://api.appstoreconnect.apple.com/v1/apps?filter[bundleId]=${bundleId}`, {
    headers: { Authorization: `Bearer ${token(pem, keyId, issuer)}` },
  });
  if (res.status === 401) return ['Apple did not accept the key. ASC_KEY_P8, ASC_KEY_ID and ASC_ISSUER_ID must all belong to the same Team Key.'];
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    return [`Apple answered ${res.status}: ${(body.errors || []).map((e) => e.title).join('; ')}`];
  }
  const apps = (await res.json()).data.filter((a) => a.attributes.bundleId === bundleId);
  if (!apps.length) return [`Apple accepts the key, but App Store Connect has no app with the bundle ID ${bundleId} yet.`];
  return [];
}

const [mode, file] = process.argv.slice(2);
if (mode === 'write') writeFileSync(file, cleanKey(process.env.ASC_KEY_P8), { mode: 0o600 });
if (mode === 'check') {
  const problems = await check(process.env);
  problems.forEach((p) => console.log(`::error::${p}`));
  if (!problems.length) console.log('Apple accepts the key, and the app exists in App Store Connect.');
  process.exitCode = problems.length ? 1 : 0;
}
