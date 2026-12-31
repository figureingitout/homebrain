import { useEffect, useState } from 'react';
import { Alert, Linking } from 'react-native';
import { helperJson, helperStatus } from './helper';
import { Sheet, SheetRow } from './ui';

const when = (at) => new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function WatchSheet({ notify, onConnect, onNotify, onClose }) {
  const [link, setLink] = useState('checking');
  const [state, setState] = useState(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    helperStatus().then(async (s) => { if (s === 'ready') setState(await helperJson('/watch')); setLink(s); }).catch(() => setLink('unreachable'));
  }, []);
  const go = async (work) => { try { setState(await work()); setNote(''); } catch (e) { setNote(e.message); } };
  const turn = (k) => go(() => helperJson('/watch', { [k]: !state[k] }, { method: 'PUT' }));
  const add = () => Alert.prompt('Watch a web page', 'Paste its address.', (url) => { if (url?.trim()) { setNote('Reading the page…'); go(() => helperJson('/watch/pages', { url: url.trim() })); } }, 'plain-text', '', 'url');
  const drop = (p) => Alert.alert('Stop watching this page?', p.name, [
    { text: 'Cancel', style: 'cancel' }, { text: 'Stop', style: 'destructive', onPress: () => go(() => helperJson('/watch/pages/' + p.id, undefined, { method: 'DELETE' })) },
  ]);
  return (
    <Sheet title="Watch and tell me" note="Your PC keeps an eye on these and alerts you. The alert itself never says which file or page." onClose={onClose} rows={[]}>
      {link === 'checking' && <SheetRow name="Looking for your PC…" />}
      {link === 'unreachable' && <SheetRow name="Your PC isn't answering" />}
      {(link === 'none' || link === 'refused') && <SheetRow name="Connect to your PC" note="Takes a code shown on the PC, once" go={onConnect} />}
      {link === 'ready' && state && (
        <>
          {!notify && <SheetRow name="Notifications are off" note="Alerts only show up here until you turn them on" go={onNotify} />}
          <SheetRow name="A long download finishes" note="In Downloads, if it took over a minute" tag={state.downloads ? 'On' : 'Off'} quiet={!state.downloads} go={() => turn('downloads')} />
          <SheetRow name="A drive is nearly full" note="Less than 10% free" tag={state.drives ? 'On' : 'Off'} quiet={!state.drives} go={() => turn('drives')} />
          {state.pages.map((p) => <SheetRow key={p.id} name={p.name} note={p.problem ? "Couldn't read it. " + p.problem : 'Checked ' + when(p.checked) + '. Tap to stop watching.'} go={() => drop(p)} />)}
          <SheetRow name="Watch a web page" note="Checked every half hour" go={add} />
          {state.alerts.slice(0, 15).map((a) => <SheetRow key={a.id} name={a.title} note={[when(a.at), ...(a.added || [])].join('\n')} go={a.url ? () => Linking.openURL(a.url) : undefined} />)}
        </>
      )}
      {!!note && <SheetRow name={note} />}
    </Sheet>
  );
}
