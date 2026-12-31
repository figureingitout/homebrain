import { useState } from 'react';
import { helperStatus } from './helper';
import { pickToSend, sendToPc } from './transfer';
import { Sheet, T } from './ui';

export function SendToPc({ onClose, onNotReady }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  async function go(kind) {
    if (busy) return;
    setBusy(true); setNote('');
    const sent = [];
    try {
      const items = await pickToSend(kind);
      if (items.length && (await helperStatus()) !== 'ready') return onNotReady();
      for (const [i, item] of items.entries()) {
        setNote('Sending ' + (i + 1) + ' of ' + items.length + '…');
        sent.push(await sendToPc(item));
      }
      if (sent.length) setNote((sent.length === 1 ? sent[0].name + ' is' : sent.length + ' files are') + ' on your PC, in ' + sent[0].folder + '.');
    } catch (e) { setNote((sent.length ? sent.length + ' sent, then it stopped. ' : '') + e.message); } finally { setBusy(false); }
  }
  return (
    <Sheet title="Send to my PC" note={'Goes to the "From my phone" folder in Downloads. Nothing there is replaced.'} onClose={onClose} rows={[
      { name: 'Photos or videos', note: 'Full size', go: () => go('photos') },
      { name: 'Files', note: 'Anything in the Files app', go: () => go('files') },
    ]}>
      {!!note && <T accessibilityLiveRegion="polite" style={{ paddingVertical: 12 }}>{note}</T>}
    </Sheet>
  );
}
