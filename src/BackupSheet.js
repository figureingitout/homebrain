import { useEffect, useState } from 'react';
import { helperStatus } from './helper';
import { Sheet, SheetRow } from './ui';

const LINK = {
  checking: 'Looking for your PC…',
  none: 'Connect this phone to your PC first',
  refused: 'Your PC no longer knows this phone. Connect it again',
  unreachable: "Your PC isn't answering. New chats wait here until it does",
};
const when = (at) => 'Last copied ' + new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function BackupSheet({ backup, on, onChange, onConnect, onRestored, onClose }) {
  const [link, setLink] = useState('checking');
  const [last, setLast] = useState(0);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function look() {
    setLast(await backup.lastBackup());
    setLink(await helperStatus());
  }
  useEffect(() => { look(); }, []);

  async function run(work) {
    if (busy) return;
    setBusy(true); setNote('Working…');
    try { setNote(await work()); } catch (e) { setNote(e.message); }
    await look();
    setBusy(false);
  }
  const copyNow = () => run(async () => { await backup.sync(); return 'Everything is on your PC.'; });
  const restore = () => run(async () => {
    const n = await backup.restore();
    await onRestored();
    return n ? 'Brought back ' + n + (n === 1 ? ' chat.' : ' chats.') : 'Every chat on your PC is already on this phone.';
  });
  const ready = link === 'ready';
  const pairing = link === 'none' || link === 'refused';
  return (
    <Sheet title="Chat backup" note="Keeps a copy of your chats and memories on your PC. Deleting a chat here deletes the copy too." onClose={onClose} rows={[]}>
      <SheetRow name="Back up to my PC" note={!ready ? LINK[link] : last ? when(last) : 'Nothing copied yet'} tag={on ? 'On' : 'Off'} quiet={!on} go={() => onChange(!on)} />
      {pairing && <SheetRow name="Connect to your PC" note="Takes a code shown on the PC, once" go={onConnect} />}
      {ready && on && <SheetRow name="Back up now" go={copyNow} />}
      {ready && <SheetRow name="Bring chats back from my PC" note="Adds the ones missing from this phone" go={restore} />}
      {!!note && <SheetRow name={note} />}
    </Sheet>
  );
}
