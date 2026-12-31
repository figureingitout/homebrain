import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, SectionList, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { chatText, groupChats, searchChats } from './chats';
import { loadChat } from './storage';
import { Icon, IconButton, Overlay, T } from './ui';
import { useTheme } from './theme';

export function Drawer({ chats, current, onOpen, onHold, onSettings, onAssistants, onProjects, onClose }) {
  const t = useTheme();
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [texts, setTexts] = useState({});
  const [loaded, setLoaded] = useState(false);
  const searching = !!query.trim();

  // The words inside chats are read only once you start searching.
  useEffect(() => {
    if (!searching || loaded) return;
    setLoaded(true);
    (async () => {
      const found = {};
      for (const c of chats) found[c.id] = chatText(await loadChat(c.id).catch(() => []));
      setTexts(found);
    })();
  }, [searching]);

  const shown = searching ? searchChats(chats, texts, query) : chats;
  const sections = groupChats(shown).map((g) => ({ title: g.label, data: g.items }));
  return (
    <Overlay from="left" onClose={onClose} label="Close chats">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ width: Math.min(340, width - 60), backgroundColor: t.bg }}>
        <View style={{ flex: 1, paddingTop: inset.top + 8, paddingHorizontal: 12, paddingBottom: Math.max(inset.bottom, 12) }}>
          <T head accessibilityRole="header" style={{ paddingHorizontal: 8, paddingBottom: 6 }}>Chats</T>
          <SectionList sections={sections} keyExtractor={(c) => c.id} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" stickySectionHeadersEnabled={false}
            ListHeaderComponent={searching ? null : (
              <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 4 }}>
                <Shelf icon="person" title="Assistants" onPress={onAssistants} />
                <Shelf icon="folder" title="Projects" onPress={onProjects} />
              </View>
            )}
            ListEmptyComponent={<T mut style={{ padding: 8 }}>{searching ? 'No chats match that.' : 'Your chats will show up here.'}</T>}
            ListFooterComponent={chats.length && !searching ? <T mut style={{ fontSize: 14, padding: 8 }}>Hold a chat to pin, rename or delete it.</T> : null}
            renderSectionHeader={({ section }) => <T mut bold style={{ fontSize: 14, paddingHorizontal: 8, paddingTop: 12 }}>{section.title}</T>}
            renderItem={({ item }) => (
              <Pressable accessibilityRole="button" accessibilityHint="Hold for more" onPress={() => onOpen(item.id)} onLongPress={() => onHold(item)}
                style={({ pressed }) => ({ minHeight: 46, justifyContent: 'center', paddingHorizontal: 8, borderRadius: 12, backgroundColor: pressed || item.id === current ? t.surf : 'transparent' })}>
                <T numberOfLines={1}>{item.title}</T>
              </Pressable>
            )} />
          <View style={{ flexDirection: 'row', gap: 8, paddingTop: 8 }}>
            <View style={{ flex: 1, height: 48, borderRadius: 24, backgroundColor: t.surf, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 }}>
              <Icon name="search" size={20} color={t.mut} />
              <TextInput accessibilityLabel="Search chats" value={query} onChangeText={setQuery} placeholder="Search chats" placeholderTextColor={t.mut} autoCorrect={false} clearButtonMode="while-editing" keyboardAppearance={t.dark ? 'dark' : 'light'}
                style={{ flex: 1, color: t.ink, fontSize: 17, height: 48, minWidth: 0 }} />
            </View>
            <IconButton icon="sliders" label="Settings" size={48} bg={t.surf} onPress={onSettings} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Overlay>
  );
}

function Shelf({ icon, title, onPress }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flex: 1, minHeight: 48, borderRadius: 16, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.surf, opacity: pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={20} color={t.mut} /><T bold numberOfLines={1} style={{ fontSize: 15, flexShrink: 1 }}>{title}</T>
    </Pressable>
  );
}
