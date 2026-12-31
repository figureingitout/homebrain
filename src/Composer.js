import { Image, Pressable, TextInput, View } from 'react-native';
import { FileChip } from './FileChip';
import { Icon, IconButton, T } from './ui';
import { useTheme } from './theme';

export function Composer({ draft, setDraft, photo, onRemovePhoto, files, reading, onRemoveFile, pcMode, onPcOff, editing, onCancelEdit, model, busy, onAdd, onModels, onTalk, onSend, onStop, inputRef }) {
  const t = useTheme();
  const ready = !!draft.trim() || !!photo || !!files.length;
  return (
    <View style={{ backgroundColor: t.surf, borderWidth: 1, borderColor: t.line, borderRadius: 28, padding: 5 }}>
      {editing && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 14 }}>
          <T mut style={{ fontSize: 15 }}>Editing your question</T>
          <IconButton icon="close" label="Cancel editing" iconSize={18} color={t.mut} onPress={onCancelEdit} />
        </View>
      )}
      {pcMode && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 14 }}>
          <T bold style={{ fontSize: 15, color: t.good }}>Controlling your PC</T>
          <IconButton icon="close" label="Stop controlling the PC in this chat" iconSize={18} color={t.mut} onPress={onPcOff} />
        </View>
      )}
      {!!photo && (
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: 6, gap: 4 }}>
          <Image accessibilityLabel="Photo to send" source={{ uri: 'data:image/jpeg;base64,' + photo }} style={{ width: 64, height: 64, borderRadius: 16 }} />
          <IconButton icon="close" label="Remove photo" iconSize={18} color={t.mut} onPress={onRemovePhoto} />
        </View>
      )}
      {(reading || !!files.length) && (
        <View style={{ padding: 6, gap: 6, alignItems: 'flex-start' }}>
          {files.map((f) => <FileChip key={f.id} file={f} onRemove={() => onRemoveFile(f.id)} />)}
          {reading && <T mut accessibilityLiveRegion="polite" style={{ fontSize: 15, paddingHorizontal: 8 }}>Reading…</T>}
        </View>
      )}
      <TextInput ref={inputRef} accessibilityLabel="Message" value={draft} onChangeText={setDraft} placeholder={pcMode ? 'Tell your PC what to do' : 'Ask HomeBrain'} placeholderTextColor={t.mut} multiline
        keyboardAppearance={t.dark ? 'dark' : 'light'} selectionColor={t.acc} maxFontSizeMultiplier={1.6}
        style={{ color: t.ink, fontSize: 17, minHeight: 44, maxHeight: 150, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 9 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <IconButton icon="plus" label="Add a photo or file" onPress={onAdd} />
        <Pressable accessibilityRole="button" accessibilityLabel={'Model: ' + model + '. Change'} onPress={onModels} style={({ pressed }) => ({ flex: 1, minHeight: 44, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 5, opacity: pressed ? 0.6 : 1 })}>
          <T mut bold numberOfLines={1} style={{ fontSize: 15, flexShrink: 1 }}>{model}</T>
          <Icon name="chevron" size={16} color={t.mut} />
        </Pressable>
        {busy ? <IconButton icon="stop" label="Stop" bg={t.ink} color={t.bg} onPress={onStop} />
          : ready || reading ? <IconButton icon="up" label="Send" disabled={reading} bg={t.acc} color={t.accInk} onPress={onSend} />
            : <IconButton icon="wave" label="Talk" bg={t.acc} color={t.accInk} onPress={onTalk} />}
      </View>
    </View>
  );
}
