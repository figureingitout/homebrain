// The screens for saved assistants and projects.
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FileChip } from './FileChip';
import { Group } from './Settings';
import { SheetRow, Pill, T } from './ui';
import { checkName } from './collections';
import { useTheme } from './theme';

function Page({ title, onClose, onDone, done = 'Done', children }) {
  const t = useTheme();
  const inset = useSafeAreaInsets();
  const button = { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 };
  return (
    <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, paddingTop: inset.top }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8, paddingVertical: 4 }}>
        <T head accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>{title}</T>
        <Pressable accessibilityRole="button" onPress={onClose} style={button}><T mut>Cancel</T></Pressable>
        <Pressable accessibilityRole="button" onPress={onDone} style={button}><T bold>{done}</T></Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 24, paddingBottom: inset.bottom + 40 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
        {children}
      </ScrollView>
    </View>
  );
}

function Field({ label, tall, ...props }) {
  const t = useTheme();
  return (
    <TextInput accessibilityLabel={label} placeholderTextColor={t.mut} keyboardAppearance={t.dark ? 'dark' : 'light'} multiline={tall}
      style={[{ color: t.ink, backgroundColor: t.surf, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 14, fontSize: 17 }, tall && { minHeight: 150, textAlignVertical: 'top', fontSize: 16, lineHeight: 23 }]} {...props} />
  );
}

const askDelete = (title, text, go) => Alert.alert(title, text, [
  { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: go },
]);

export function AssistantEditor({ item, saved, models, nameOf, onSave, onDelete, onClose }) {
  const t = useTheme();
  const [a, setA] = useState(item);
  const set = (change) => setA({ ...a, ...change });
  const save = () => {
    const problem = checkName(a);
    if (problem) return Alert.alert(problem);
    onSave({ ...a, name: a.name.trim(), icon: a.icon.trim() });
  };
  const gone = a.model && !models.some((m) => m.id === a.model);
  return (
    <Page title={saved ? 'Edit assistant' : 'New assistant'} done="Save" onDone={save} onClose={onClose}>
      <Group title="Name"><Field label="Name" value={a.name} placeholder="Such as Recipe helper" maxLength={40} onChangeText={(name) => set({ name })} /></Group>
      <Group title="Emoji"><Field label="Emoji" value={a.icon} placeholder="Optional" maxLength={8} onChangeText={(icon) => set({ icon })} /></Group>
      <Group title="Instructions" note="What it should know and how it should answer. Your house rules still apply.">
        <Field tall label="Instructions" value={a.instructions} onChangeText={(instructions) => set({ instructions })} />
      </Group>
      <Group title="Model" note={gone ? nameOf(a.model) + " isn't on your PC right now, so the selected model answers instead." : undefined}>
        <View style={{ backgroundColor: t.surf, borderRadius: 20, paddingHorizontal: 16, overflow: 'hidden' }}>
          <SheetRow name="Whichever is selected" tag={a.model ? '' : 'In use'} go={() => set({ model: '' })} />
          {models.map((m) => <SheetRow key={m.id} name={nameOf(m.id)} tag={a.model === m.id ? 'In use' : ''} go={() => set({ model: m.id })} />)}
        </View>
      </Group>
      {saved && <View style={{ flexDirection: 'row' }}><Pill title="Delete this assistant" height={44} onPress={() => askDelete('Delete ' + a.name + '?', 'Your chats with it stay.', () => onDelete(a.id))} /></View>}
    </Page>
  );
}

export function ProjectScreen({ item, saved, chats, onSave, onDelete, onClose, onNewChat, onOpenChat, addFiles }) {
  const t = useTheme();
  const [p, setP] = useState(item);
  const [reading, setReading] = useState(false);
  const changed = JSON.stringify({ ...p, files: p.files.map((f) => f.id) }) !== JSON.stringify({ ...item, files: item.files.map((f) => f.id) });
  const finish = async (next) => {
    if (reading) return Alert.alert('Still reading a file', 'This only takes a moment.');
    const problem = checkName(p);
    if (problem) return Alert.alert(problem);
    await onSave({ ...p, name: p.name.trim() });
    next();
  };
  const leave = () => (changed ? Alert.alert('Leave without saving?', undefined, [{ text: 'Keep editing', style: 'cancel' }, { text: 'Leave', style: 'destructive', onPress: onClose }]) : onClose());
  const add = async () => {
    setReading(true);
    try {
      const files = await addFiles();
      setP((now) => ({ ...now, files: [...now.files, ...files] }));
    } finally { setReading(false); }
  };
  return (
    <Page title={saved ? item.name : 'New project'} done="Save" onDone={() => finish(onClose)} onClose={leave}>
      <View style={{ flexDirection: 'row' }}><Pill main title="New chat in this project" onPress={() => finish(() => onNewChat(p.id))} /></View>
      <Group title="Name"><Field label="Name" value={p.name} placeholder="Such as House hunt" maxLength={60} onChangeText={(name) => setP({ ...p, name })} /></Group>
      <Group title="Instructions" note="Every chat in this project starts out knowing this.">
        <Field tall label="Instructions" value={p.instructions} onChangeText={(instructions) => setP({ ...p, instructions })} />
      </Group>
      <Group title="Files" note="Every chat in this project can use these.">
        <View style={{ gap: 8, alignItems: 'flex-start' }}>
          {p.files.map((f) => <FileChip key={f.id} file={f} onRemove={() => setP({ ...p, files: p.files.filter((x) => x.id !== f.id) })} />)}
          <Pill title={reading ? 'Reading…' : 'Add files'} height={44} onPress={reading ? undefined : add} />
        </View>
      </Group>
      {!!chats.length && (
        <Group title="Chats">
          <View style={{ backgroundColor: t.surf, borderRadius: 20, paddingHorizontal: 16, overflow: 'hidden' }}>
            {chats.map((c) => <SheetRow key={c.id} name={c.title} go={() => finish(() => onOpenChat(c.id))} />)}
          </View>
        </Group>
      )}
      {saved && <View style={{ flexDirection: 'row' }}><Pill title="Delete this project" height={44} onPress={() => askDelete('Delete ' + item.name + '?', 'Its files and instructions are deleted. Its chats stay in your chat list.', () => onDelete(p.id))} /></View>}
    </Page>
  );
}
