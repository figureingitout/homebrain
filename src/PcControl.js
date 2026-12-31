import { useEffect, useState } from 'react';
import { Alert, Switch, TextInput, View } from 'react-native';
import { helperJson, helperStatus, pair, unpair } from './helper';
import { Pill, Sheet, SheetRow, T } from './ui';
import { useTheme } from './theme';

const WORDS = {
  lookup: () => 'Looked something up', asked: (e) => 'Asked: ' + e.title, approved: (e) => 'You approved: ' + e.title, done: (e) => 'Done: ' + e.title,
  declined: (e) => 'You said no: ' + e.title, failed: (e) => "Didn't work: " + e.title, switch: (e) => 'PC control turned ' + (e.on ? 'on' : 'off') + (e.at_pc ? ' at the PC' : ''),
  received: (e) => 'Came from your phone: ' + e.title, sent: (e) => 'Sent to your phone: ' + e.title,
  pair: (e) => (e.ok ? 'Phone connected' : 'Wrong code entered'), unpair: () => 'Phone disconnected', start: () => 'Helper started',
};

export function PcControl({ onPaired, onClose }) {
  const t = useTheme();
  const [link, setLink] = useState('checking'); // 'checking' | 'none' | 'ready' | 'refused' | 'unreachable'
  const [state, setState] = useState(null);
  const [log, setLog] = useState(null);
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');

  async function look() {
    setLink('checking'); setNote('');
    const s = await helperStatus();
    try { if (s === 'ready') setState(await helperJson('/pc/state')); setLink(s); } catch { setLink('unreachable'); }
  }
  useEffect(() => { look(); }, []);

  async function connect() {
    setNote('Connecting…');
    try { await pair(code); setCode(''); await onPaired?.(); await look(); } catch (e) { setNote(e.message); }
  }
  async function turn(on) {
    try { setState(await helperJson('/pc/state', { on })); setNote(''); } catch (e) { setNote(e.message); }
  }
  async function showLog() {
    try { setLog((await helperJson('/log?limit=60')).entries.filter((e) => WORDS[e.type])); } catch (e) { setNote(e.message); }
  }
  const disconnect = () => Alert.alert('Disconnect this phone?', "HomeBrain won't be able to use the helper on your PC until you enter a new code.", [
    { text: 'Cancel', style: 'cancel' }, { text: 'Disconnect', style: 'destructive', onPress: async () => { await unpair(); look(); } },
  ]);

  if (log) {
    return (
      <Sheet title="What it did" note="Newest first. The full list is on your PC." onClose={onClose} rows={[]}>
        {!log.length && <T mut style={{ paddingVertical: 16 }}>Nothing yet.</T>}
        {log.map((e, i) => <SheetRow key={i} name={WORDS[e.type](e)} note={[new Date(e.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), ...(e.details || []), e.error].filter(Boolean).join('\n')} />)}
      </Sheet>
    );
  }
  const ready = link === 'ready';
  return (
    <Sheet title="PC control" onClose={onClose} rows={[]}
      note="Looking things up happens right away. Anything that changes your PC shows you exactly what it will do and waits for your tap.">
      {link === 'checking' && <T mut style={{ paddingVertical: 16 }}>Looking for the helper on your PC…</T>}
      {link === 'unreachable' && (
        <View style={{ gap: 12, paddingVertical: 12 }}>
          <T>The helper on your PC isn't answering. Check that the PC is on and someone has signed in to Windows since it started.</T>
          <Pill title="Try again" onPress={look} />
        </View>
      )}
      {(link === 'none' || link === 'refused') && (
        <View style={{ gap: 12, paddingVertical: 12 }}>
          <T>{link === 'refused' ? 'Your PC no longer knows this phone. ' : ''}On your PC, open the Start menu and choose "Connect a phone to HomeBrain". Then type the code it shows.</T>
          <TextInput accessibilityLabel="Code from your PC" value={code} onChangeText={setCode} keyboardType="number-pad" placeholder="1234 5678" placeholderTextColor={t.mut}
            keyboardAppearance={t.dark ? 'dark' : 'light'} style={{ color: t.ink, backgroundColor: t.raise, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14, fontSize: 22 }} />
          <Pill main title="Connect" onPress={connect} />
        </View>
      )}
      {ready && state && (
        <View>
          <View style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
            <View style={{ flex: 1 }}>
              <T bold>Allow PC control</T>
              {state.offAtPc && <T mut style={{ fontSize: 15, lineHeight: 20 }}>Turned off at the PC. Turn it back on there, from the Start menu.</T>}
            </View>
            <Switch accessibilityLabel="Allow PC control" value={state.on} disabled={state.offAtPc} onValueChange={turn} trackColor={{ true: t.acc }} />
          </View>
          <SheetRow name="What it did" note="Every request and what happened" go={showLog} />
          <SheetRow name="Disconnect this phone" go={disconnect} />
        </View>
      )}
      {!!note && <T mut accessibilityLiveRegion="polite" style={{ paddingBottom: 12 }}>{note}</T>}
    </Sheet>
  );
}
