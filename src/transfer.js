// Sends files between the iPhone and the PC. See helper/transfer.js for the other end.
import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { pickFiles } from './documents';
import { helperRequest } from './helper';

export async function pickToSend(kind) {
  if (kind === 'files') return pickFiles();
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, quality: 1 });
  return r.canceled ? [] : r.assets.map((a, i) => ({ uri: a.uri, name: a.fileName || 'Photo ' + (i + 1) + (a.type === 'video' ? '.mov' : '.jpg') }));
}

export async function sendToPc({ uri, name }) {
  const { url, headers } = await helperRequest('/files/in?name=' + encodeURIComponent(name));
  const res = await new File(uri).upload(url, { headers: { ...headers, 'Content-Type': 'application/octet-stream' } });
  let data = {};
  try { data = JSON.parse(res.body); } catch {}
  if (res.status !== 200) throw new Error(data.error || 'Your PC answered ' + res.status);
  return data; // { name, folder }
}

// Fetches a file the PC offered and opens the share sheet, where it can be saved or sent on.
export async function saveFromPc({ id, name }) {
  const { url, headers } = await helperRequest('/files/out/' + id);
  const dir = new Directory(Paths.cache, 'from-pc', id);
  dir.create({ intermediates: true, idempotent: true });
  const to = new File(dir, name);
  await File.downloadFileAsync(url, to, { headers, idempotent: true });
  try { await Sharing.shareAsync(to.uri); } finally { dir.delete(); }
}
