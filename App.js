import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import { fetch as streamingFetch } from 'expo/fetch';
import { listModels, streamChat, toApiMessages } from './src/ollama';
import { DEFAULT_RULES, loadChat, loadIndex, loadSettings, removeChat, saveChat, saveIndex, saveSettings } from './src/storage';

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  const [settings, setSettings] = useState(null);
  const [models, setModels] = useState([]);
  const [status, setStatus] = useState('Connecting…');
  const [chats, setChats] = useState([]);
  const [chatId, setChatId] = useState(newId);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [screen, setScreen] = useState(null); // 'chats' | 'settings' | null
  const abort = useRef(null);
  const list = useRef(null);
  const chatsRef = useRef([]);

  const keepChats = (next) => { chatsRef.current = next; setChats(next); saveIndex(next); };

  async function connect(s) {
    if (!s.address.trim()) return setStatus("Add your PC's address in Settings.");
    setStatus('Connecting…');
    try {
      const found = await listModels(s.address, streamingFetch);
      setModels(found);
      setStatus(found.length ? '' : 'No models found on your PC.');
      if (found.length && !found.includes(s.model)) update({ ...s, model: found[0] });
    } catch (e) {
      setModels([]);
      setStatus("Can't reach your PC. Check that Tailscale is on and Ollama is running.");
    }
  }

  function update(next) { setSettings(next); saveSettings(next); }

  useEffect(() => {
    loadSettings().then((s) => { setSettings(s); connect(s); });
    loadIndex().then((c) => { chatsRef.current = c; setChats(c); });
  }, []);

  async function pickPhoto(fromCamera) {
    if (fromCamera) {
      const p = await ImagePicker.requestCameraPermissionsAsync();
      if (!p.granted) return Alert.alert('Camera access is off', 'Turn it on in iPhone Settings.');
    }
    const launch = fromCamera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
    const r = await launch({ mediaTypes: ['images'], base64: true, quality: 0.4 });
    if (!r.canceled) setPhoto(r.assets[0].base64);
  }

  const choosePhoto = () => Alert.alert('Add a photo', undefined, [
    { text: 'Take photo', onPress: () => pickPhoto(true) },
    { text: 'Choose from library', onPress: () => pickPhoto(false) },
    { text: 'Cancel', style: 'cancel' },
  ]);

  async function send() {
    const text = draft.trim();
    if ((!text && !photo) || busy) return;
    if (!settings.model) return Alert.alert('No model yet', 'Open Settings and tap Connect.');
    const id = chatId;
    const history = [...messages, { id: newId(), role: 'user', content: text, image: photo }];
    const reply = { id: newId(), role: 'assistant', content: '' };
    setMessages([...history, reply]);
    setDraft('');
    setPhoto(null);
    setBusy(true);
    if (!chatsRef.current.some((c) => c.id === id)) {
      keepChats([{ id, title: (text || 'Photo').slice(0, 40) }, ...chatsRef.current]);
    }
    await saveChat(id, history);
    abort.current = new AbortController();
    try {
      await streamChat({
        address: settings.address,
        model: settings.model,
        messages: toApiMessages(settings.rules, history),
        signal: abort.current.signal,
        fetchFn: streamingFetch,
        onText: (t) => { reply.content += t; setMessages([...history, { ...reply }]); },
      });
      if (!reply.content) { reply.content = 'No answer came back. Try again.'; reply.error = true; }
    } catch (e) {
      if (!abort.current.signal.aborted) {
        reply.content += (reply.content ? '\n\n' : '') + 'Error: ' + e.message;
        reply.error = true;
      } else if (!reply.content) { reply.content = 'Stopped.'; reply.error = true; }
    }
    setMessages([...history, { ...reply }]);
    await saveChat(id, [...history, reply]);
    setBusy(false);
  }

  function startNew() {
    if (busy) return;
    setChatId(newId()); setMessages([]); setPhoto(null); setScreen(null);
  }

  async function open(id) {
    if (busy) return;
    setChatId(id); setMessages(await loadChat(id)); setScreen(null);
  }

  const confirmDelete = (c) => Alert.alert('Delete this chat?', c.title, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      await removeChat(c.id);
      keepChats(chatsRef.current.filter((x) => x.id !== c.id));
      if (c.id === chatId) { setChatId(newId()); setMessages([]); }
    } },
  ]);

  if (!settings) return null;

  return (
    <SafeAreaView style={s.screen}>
      <StatusBar style="light" />
      <View style={s.header}>
        <Pressable onPress={() => !busy && setScreen('chats')} hitSlop={10}><Text style={s.link}>Chats</Text></Pressable>
        <Text style={s.title} numberOfLines={1}>{settings.model.split('/').pop() || 'HomeBrain'}</Text>
        <Pressable onPress={() => setScreen('settings')} hitSlop={10}><Text style={s.link}>Settings</Text></Pressable>
      </View>
      {!!status && <Text style={s.status}>{status}</Text>}

      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={s.list}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={<Text style={s.empty}>Ask your PC anything.</Text>}
          renderItem={({ item }) => (
            <View style={[s.bubble, item.role === 'user' ? s.mine : s.theirs]}>
              {!!item.image && <Image source={{ uri: 'data:image/jpeg;base64,' + item.image }} style={s.photo} />}
              {(!!item.content || item.role === 'assistant') && (
                <Text selectable style={[s.text, item.error && s.error]}>{item.content || 'Thinking…'}</Text>
              )}
            </View>
          )}
        />
        {!!photo && (
          <Pressable onPress={() => setPhoto(null)} style={s.preview}>
            <Image source={{ uri: 'data:image/jpeg;base64,' + photo }} style={s.thumb} />
            <Text style={s.muted}>Tap to remove</Text>
          </Pressable>
        )}
        <View style={s.bar}>
          <Pressable onPress={choosePhoto} style={s.round}><Text style={s.roundText}>+</Text></Pressable>
          <TextInput style={s.input} value={draft} onChangeText={setDraft} placeholder="Message" placeholderTextColor="#888" multiline />
          <Pressable onPress={busy ? () => abort.current?.abort() : send} style={s.round}>
            <Text style={s.roundText}>{busy ? '■' : '↑'}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <Modal visible={screen === 'chats'} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setScreen(null)}>
        <View style={s.sheet}>
          <View style={s.header}>
            <Pressable onPress={startNew}><Text style={s.link}>New chat</Text></Pressable>
            <Pressable onPress={() => setScreen(null)}><Text style={s.link}>Done</Text></Pressable>
          </View>
          <FlatList
            data={chats}
            keyExtractor={(c) => c.id}
            ListEmptyComponent={<Text style={s.empty}>No saved chats yet.</Text>}
            ListFooterComponent={chats.length ? <Text style={s.empty}>Hold a chat to delete it.</Text> : null}
            renderItem={({ item }) => (
              <Pressable onPress={() => open(item.id)} onLongPress={() => confirmDelete(item)} style={s.row}>
                <Text style={s.text} numberOfLines={1}>{item.title}</Text>
              </Pressable>
            )}
          />
        </View>
      </Modal>

      <Modal visible={screen === 'settings'} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setScreen(null)}>
        <ScrollView style={s.sheet} contentContainerStyle={s.form} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          <Pressable onPress={() => { saveSettings(settings); setScreen(null); }} style={s.done}><Text style={s.link}>Done</Text></Pressable>
          <Text style={s.label}>PC address</Text>
          <TextInput style={s.field} value={settings.address} autoCapitalize="none" autoCorrect={false}
            placeholder="http://your-pc:11434" placeholderTextColor="#888" keyboardType="url"
            onChangeText={(address) => update({ ...settings, address })} />
          <Pressable onPress={() => connect(settings)} style={s.button}><Text style={s.text}>Connect</Text></Pressable>
          {!!status && <Text style={s.muted}>{status}</Text>}
          <Text style={s.label}>Model</Text>
          {models.map((m) => (
            <Pressable key={m} onPress={() => update({ ...settings, model: m })} style={s.row}>
              <Text style={s.text}>{(m === settings.model ? '✓ ' : '') + m}</Text>
            </Pressable>
          ))}
          <Text style={s.label}>Guardrail rules</Text>
          <TextInput style={[s.field, s.rules]} value={settings.rules} multiline
            onChangeText={(rules) => update({ ...settings, rules })} />
          <Pressable onPress={() => update({ ...settings, rules: DEFAULT_RULES })} style={s.button}><Text style={s.text}>Restore default rules</Text></Pressable>
        </ScrollView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#111' },
  flex: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, gap: 12 },
  title: { color: '#fff', fontSize: 16, fontWeight: '600', flexShrink: 1 },
  link: { color: '#6cb2ff', fontSize: 16 },
  status: { color: '#ffb454', paddingHorizontal: 14, paddingBottom: 8 },
  list: { padding: 12, gap: 8 },
  empty: { color: '#777', textAlign: 'center', marginTop: 40 },
  bubble: { borderRadius: 16, padding: 12, maxWidth: '88%' },
  mine: { alignSelf: 'flex-end', backgroundColor: '#1f4f82' },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#222' },
  text: { color: '#eee', fontSize: 16 },
  error: { color: '#ff8a80' },
  muted: { color: '#999' },
  photo: { width: 200, height: 200, borderRadius: 10, marginBottom: 6 },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  thumb: { width: 56, height: 56, borderRadius: 8 },
  bar: { flexDirection: 'row', alignItems: 'flex-end', padding: 10, gap: 8 },
  round: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#2a2a2a', alignItems: 'center', justifyContent: 'center' },
  roundText: { color: '#fff', fontSize: 20 },
  input: { flex: 1, color: '#fff', backgroundColor: '#1c1c1c', borderRadius: 20, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, maxHeight: 130, fontSize: 16 },
  sheet: { flex: 1, backgroundColor: '#111' },
  form: { padding: 16, gap: 10, paddingBottom: 60 },
  done: { alignSelf: 'flex-end' },
  label: { color: '#999', marginTop: 10 },
  field: { color: '#fff', backgroundColor: '#1c1c1c', borderRadius: 10, padding: 12, fontSize: 16 },
  rules: { minHeight: 160, textAlignVertical: 'top' },
  button: { backgroundColor: '#2a2a2a', borderRadius: 10, padding: 12, alignItems: 'center' },
  row: { padding: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#333' },
});
