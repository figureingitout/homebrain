import { memo, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { FileChip } from './FileChip';
import { Formatted } from './Formatted';
import { PcSteps } from './PcSteps';
import { modelName, splitThinking } from './ollama';
import { MemoryCard, SourceRow } from './Extras';
import { Icon, IconButton, Pill, T } from './ui';
import { useTheme } from './theme';

const seconds = (n) => (n < 1 ? 'a moment' : n === 1 ? '1 second' : n < 90 ? n + ' seconds' : Math.round(n / 60) + ' minutes');

function Thinking({ text, live, took }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="clock" size={19} color={t.mut} />
        <T mut style={{ fontSize: 15 }}>{live ? 'Thinking…' : took === undefined ? 'Thought about it' : 'Thought for ' + seconds(took)}</T>
        <T mut style={{ fontSize: 15, textDecorationLine: 'underline' }}>{open ? 'Hide' : 'Show'}</T>
      </Pressable>
      {open && <T mut selectable style={{ fontSize: 15, lineHeight: 22, padding: 14, borderRadius: 14, overflow: 'hidden', backgroundColor: t.surf }}>{text}</T>}
    </View>
  );
}

export const Message = memo(function Message({ m, live, last, speaking, copied, names, onHold, onCopy, onSpeak, onRetry, onAgain, onRemember, busy, onDecide }) {
  const t = useTheme();
  if (m.role === 'user') {
    return (
      <Pressable onLongPress={() => onHold(m)} accessibilityHint="Hold to copy or edit"
        style={{ alignSelf: 'flex-end', maxWidth: '84%', backgroundColor: t.bubble, borderRadius: 20, borderBottomRightRadius: 6, paddingVertical: 11, paddingHorizontal: 16, gap: 8 }}>
        {!!m.image && <Image accessibilityLabel="Your photo" source={{ uri: 'data:image/jpeg;base64,' + m.image }} style={{ width: 220, height: 220, borderRadius: 12 }} />}
        {m.files?.map((f) => <FileChip key={f.id} file={f} />)}
        {!!m.content && <T>{m.content}</T>}
      </Pressable>
    );
  }
  // Chats from the first version kept the error text inside the answer.
  const problem = m.problem || (m.error === true ? m.content : '');
  const split = splitThinking(problem && !m.problem ? '' : m.content);
  const thinking = m.thinking || split.thinking;
  const color = t.mut;
  return (
    <View style={{ gap: 8 }}>
      {!!thinking && <Thinking text={thinking} live={live && !split.content} took={m.took} />}
      {live && !thinking && !split.content && !m.steps?.some((s) => s.state === 'waiting' || s.state === 'running') && <T mut accessibilityLiveRegion="polite">{m.activity || (m.loading ? 'Waking up ' + modelName(m.model, names) + '…' : 'Thinking…')}</T>}
      {live && !split.content && !!thinking && !!m.activity && <T mut accessibilityLiveRegion="polite">{m.activity}</T>}
      {!!m.steps?.length && <PcSteps steps={m.steps} live={live} onDecide={onDecide} />}
      {!!split.content && <Formatted text={split.content} sources={m.sources} />}
      {!live && !!m.sources?.length && <SourceRow sources={m.sources} />}
      {!live && !!m.searchError && <T mut style={{ fontSize: 15, lineHeight: 21 }}>{m.searchError}</T>}
      {!live && !!split.content && !!m.partial?.length && <T mut style={{ fontSize: 14, lineHeight: 20 }}>{m.partial.join(', ')} {m.partial.length === 1 ? 'is' : 'are'} too long to read at once, so this used the parts closest to your question.</T>}
      {!!problem && (
        <View style={{ gap: 12, backgroundColor: t.surf, borderRadius: 16, padding: 16, alignItems: 'flex-start' }}>
          <T>{problem}</T>
          {last && <Pill title="Try again" onPress={() => onAgain(m)} height={44} />}
        </View>
      )}
      {!live && !!split.content && (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: -11 }}>
          <IconButton icon={copied ? 'check' : 'copy'} label={copied ? 'Copied' : 'Copy'} iconSize={20} color={color} onPress={() => onCopy(m, split.content)} />
          <IconButton icon={speaking ? 'stop' : 'speaker'} label={speaking ? 'Stop reading' : 'Read aloud'} iconSize={20} color={color} onPress={() => onSpeak(m, split.content)} />
          {last && <IconButton icon="retry" label="Try again" iconSize={20} color={color} onPress={() => onRetry(m)} />}
          {!!m.model && <T mut numberOfLines={1} style={{ fontSize: 14, flex: 1, paddingLeft: 6 }}>{modelName(m.model, names)}</T>}
        </View>
      )}
      {!busy && !!m.suggestion && <MemoryCard fact={m.suggestion} choice={m.remembered} onChoose={(yes) => onRemember(m, yes)} />}
    </View>
  );
});
