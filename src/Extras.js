// The pieces of the screen that belong to web search and memory.
import { Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import { siteName } from './search';
import { Pill, Sheet, SheetRow, T } from './ui';
import { useTheme } from './theme';

export function SourceRow({ sources }) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {sources.map((s, i) => (
        <Pressable key={s.url} accessibilityRole="link" accessibilityLabel={'Source ' + (i + 1) + ', ' + s.title + ', ' + siteName(s.url)} onPress={() => Linking.openURL(s.url).catch(() => {})}
          style={({ pressed }) => ({ width: 190, minHeight: 64, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 14, backgroundColor: t.surf, opacity: pressed ? 0.6 : 1 })}>
          <T numberOfLines={1} bold style={{ fontSize: 15, lineHeight: 21 }}>{s.title}</T>
          <T numberOfLines={1} mut style={{ fontSize: 14, lineHeight: 20 }}>{(i + 1) + '. ' + siteName(s.url)}</T>
        </Pressable>
      ))}
    </ScrollView>
  );
}

// choice is undefined until one of the buttons has been tapped.
export function MemoryCard({ fact, choice, onChoose }) {
  const t = useTheme();
  if (choice !== undefined) return <T mut style={{ fontSize: 15 }}>{choice ? 'Remembered. You can delete it in Settings, under Memory.' : 'Not saved.'}</T>;
  return (
    <View style={{ gap: 10, backgroundColor: t.surf, borderRadius: 16, padding: 16 }}>
      <T bold>Remember this?</T>
      <T>{fact}</T>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pill main title="Remember" height={44} onPress={() => onChoose(true)} />
        <Pill title="No thanks" height={44} onPress={() => onChoose(false)} />
      </View>
    </View>
  );
}

const Switch = ({ name, note, on, onChange }) => <SheetRow name={name} note={note} tag={on ? 'On' : 'Off'} quiet={!on} go={() => onChange(!on)} />;

export function SearchSheet({ on, onChange, onClose }) {
  return (
    <Sheet title="Web search" note="Your model can look things up and link to its sources. The search words go to Ollama's search service, so they leave your PC. Your PC has to be signed in to a free Ollama account." rows={[]} onClose={onClose}>
      <Switch name="Search in new chats" note="You can also switch it for one chat, from the + button. Chats with files stay off until you do." on={on} onChange={onChange} />
    </Sheet>
  );
}

export function MemorySheet({ on, facts, onChange, onAdd, onRemove, onClose }) {
  const add = () => Alert.prompt('Remember something', 'One short fact, such as "I prefer metric units."', (text) => text && text.trim() && onAdd(text));
  const remove = (m) => Alert.alert('Forget this?', m.text, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Forget', style: 'destructive', onPress: () => onRemove(m.id) },
  ]);
  return (
    <Sheet title="Memory" note="Your model sees these facts in every chat. Only facts you approve are saved. Tap one to delete it." rows={[]} onClose={onClose}>
      <Switch name="Use memory" note="When off, facts are kept but not used or suggested" on={on} onChange={onChange} />
      <SheetRow name="Add a fact" go={add} />
      {facts.map((m) => <SheetRow key={m.id} name={m.text} go={() => remove(m)} />)}
    </Sheet>
  );
}
