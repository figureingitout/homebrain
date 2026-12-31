import { useState } from 'react';
import { View } from 'react-native';
import { saveFromPc } from './transfer';
import { Icon, Pill, T } from './ui';
import { useTheme } from './theme';

const LOOKED = { find_files: 'Looked for files', list_folder: 'Looked in a folder', pc_status: 'Checked your PC', list_open_apps: 'Checked which apps are open' };
const SAYS = { running: 'Doing it…', declined: "You said no. Nothing was done.", waiting: 'Not approved. Nothing was done.' };

const size = (n) => (n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : n < 1e9 ? (n / 1e6).toFixed(1) + ' MB' : (n / 1e9).toFixed(1) + ' GB');

function FromPc({ file }) {
  const t = useTheme();
  const [state, setState] = useState('');
  async function save() {
    if (state === 'busy') return;
    setState('busy');
    try { await saveFromPc(file); setState(''); } catch (e) { setState(/\b410\b/.test(e.message) ? 'This offer ran out. Ask for the file again.' : "It didn't come through. " + e.message); }
  }
  return (
    <View style={{ gap: 10, backgroundColor: t.surf, borderRadius: 16, padding: 16 }}>
      <T bold>{file.name}</T>
      <T mut style={{ fontSize: 15 }}>{size(file.size) + ', from your PC'}</T>
      <Pill main title={state === 'busy' ? 'Getting it…' : 'Save or share'} onPress={save} />
      {!!state && state !== 'busy' && <T style={{ fontSize: 15, lineHeight: 21, color: t.bad }}>{state}</T>}
    </View>
  );
}

// What the PC did or wants to do. These lines come from the PC helper, never from the model.
export function PcSteps({ steps, live, onDecide }) {
  const t = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {steps.map((s, i) => {
        if (s.file) return <FromPc key={i} file={s.file} />;
        if (s.kind === 'lookup') {
          return (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28 }}>
              <Icon name={s.state === 'done' ? 'search' : 'close'} size={18} color={t.mut} />
              <T mut style={{ fontSize: 15, flex: 1 }}>{(LOOKED[s.title] || 'Asked your PC') + (s.state === 'done' ? '' : ". It didn't work: " + s.error)}</T>
            </View>
          );
        }
        const asking = live && s.state === 'waiting';
        return (
          <View key={s.id} accessibilityLiveRegion="polite" style={{ gap: 10, backgroundColor: t.surf, borderRadius: 16, padding: 16, borderWidth: asking ? 1.5 : 0, borderColor: t.acc }}>
            {asking && <T mut style={{ fontSize: 15 }}>Do this on your PC?</T>}
            <T bold>{s.title}</T>
            {(s.details || []).map((d) => <T key={d} selectable mut style={{ fontSize: 15, lineHeight: 21 }}>{d}</T>)}
            {!!s.warning && <T style={{ fontSize: 15, lineHeight: 21, color: t.bad }}>{s.warning}</T>}
            {asking ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pill grow title="Don't" onPress={() => onDecide(s.id, false)} />
                <Pill grow main title="Approve" onPress={() => onDecide(s.id, true)} />
              </View>
            ) : (
              <T style={{ fontSize: 15, lineHeight: 21, color: s.state === 'done' ? t.good : s.state === 'failed' ? t.bad : t.mut }}>
                {s.state === 'done' ? s.result : s.state === 'failed' ? s.error : SAYS[s.state]}
              </T>
            )}
          </View>
        );
      })}
    </View>
  );
}
