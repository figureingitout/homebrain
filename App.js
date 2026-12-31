import { useEffect, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, AppState, FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, useColorScheme, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Gabarito_600SemiBold } from '@expo-google-fonts/gabarito/600SemiBold';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as Speaker from 'expo-speech';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { fetch as streamingFetch } from 'expo/fetch';
import { Composer } from './src/Composer';
import { answer as getAnswer } from './src/answer';
import { createBackground } from './src/background';
import { createBackup } from './src/backup';
import { BackupSheet } from './src/BackupSheet';
import { Drawer } from './src/Drawer';
import { bringBriefings, BriefingSheet } from './src/Briefing';
import { MemorySheet, SearchSheet } from './src/Extras';
import { House, HouseGlyph } from './src/House';
import { AssistantEditor, ProjectScreen } from './src/Library';
import { NotifySheet, registerPhone, useNotificationTap, watchChat } from './src/notifications';
import { addMemory, loadMemories, removeMemory } from './src/memory';
import { helperFetch, helperJson, helperStatus } from './src/helper';
import { Message } from './src/Message';
import { searchOn, stripCitations, withoutOldCitations } from './src/search';
import { PcControl } from './src/PcControl';
import { pcTurn } from './src/pcTurn';
import { SendToPc } from './src/SendToPc';
import { Settings } from './src/Settings';
import { WatchSheet } from './src/Watch';
import { Voice } from './src/Voice';
import { chatTime, newId } from './src/chats';
import { createCollection, modelFor, STARTERS } from './src/collections';
import { pickFiles, readAll } from './src/documents';
import { makeFile } from './src/filetext';
import { confirmOwner, lockAvailable, LockScreen, useLock } from './src/lock';
import { toSpeech } from './src/markdown';
import { listModels, modelName, splitThinking } from './src/ollama';
import { buildPrompt } from './src/prompt';
import { loadChat, loadIndex, loadSettings, removeChat, saveChat, saveIndex, saveSettings } from './src/storage';
import { HEAD, pickTheme, Theme } from './src/theme';
import { Icon, IconButton, Pill, Sheet, SheetRow, T } from './src/ui';
import { publishAssistants, useIncoming } from './src/useIncoming';

const backup = createBackup({ store: AsyncStorage, chats: { loadIndex, saveIndex, loadChat, saveChat }, helperFetch });
// Resolves once the app is in front.
const waitForScreen = () => new Promise((resolve) => {
  if (AppState.currentState === 'active') return resolve();
  const sub = AppState.addEventListener('change', (s) => { if (s === 'active') { sub.remove(); resolve(); } });
});
const background = createBackground({ store: AsyncStorage, helperFetch, waitForScreen });
const assistantStore = createCollection(AsyncStorage, 'assistants', backup.listChanged);
const projectStore = createCollection(AsyncStorage, 'projects', backup.listChanged);

export default function App() {
  const [settings, setSettings] = useState(null);
  const [fonts, fontError] = useFonts({ [HEAD]: Gabarito_600SemiBold });
  const theme = pickTheme(settings?.look, useColorScheme());
  const lock = useLock(settings ? !!settings.faceId : undefined);
  useEffect(() => { loadSettings().then(setSettings); }, []);
  if (!settings || (!fonts && !fontError)) return null;
  return (
    <SafeAreaProvider>
      <Theme.Provider value={theme}>
        <StatusBar style={theme.dark ? 'light' : 'dark'} />
        <Main settings={settings} setSettings={setSettings} t={theme} locked={lock.locked} />
        {(lock.locked || lock.covered) && <LockScreen locked={lock.locked} onUnlock={lock.unlock} />}
      </Theme.Provider>
    </SafeAreaProvider>
  );
}

const PC_LABEL = { on: 'PC is on', off: 'No answer', checking: 'Looking…', setup: 'Add your PC' };

function Main({ settings, setSettings, t, locked }) {
  const inset = useSafeAreaInsets();
  const win = useWindowDimensions();
  const [pc, setPc] = useState('checking'); // 'on' | 'off' | 'checking' | 'setup'
  const [models, setModels] = useState([]);
  const [chats, setChats] = useState([]);
  const [chatId, setChatId] = useState(newId);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [photo, setPhoto] = useState(null);
  const [files, setFiles] = useState([]); // attached to the next question
  const [reading, setReading] = useState(false); // files are being read
  const [assistants, setAssistants] = useState(null);
  const [projects, setProjects] = useState(null);
  const [about, setAbout] = useState({}); // this chat's { assistantId, projectId, model, search }
  const [editor, setEditor] = useState(null); // { kind: 'assistant' | 'project', item, saved }
  const [editing, setEditing] = useState(null); // the message being rewritten
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState(null); // 'drawer' | 'voice' | 'models' | 'add' | 'pc' | 'retry' | 'memory' | 'search' | 'backup' | 'notify' | 'briefing' | 'control' | 'assistants' | 'projects' | { move: chat } | null
  const [inSettings, setInSettings] = useState(false);
  const [pcMode, setPcMode] = useState(false); // this chat may act on the PC
  const [speaking, setSpeaking] = useState(null);
  const [copied, setCopied] = useState(null);
  const [memories, setMemories] = useState([]);
  const [typing, setTyping] = useState(false);
  const [away, setAway] = useState(false); // scrolled up, away from the newest words

  const settingsRef = useRef(settings);
  const chatsRef = useRef([]);
  const chatRef = useRef(chatId);
  const run = useRef(null); // the answer being written: { stop, chat }
  const check = useRef(0);
  const checking = useRef(null); // the newest look for the PC
  const aboutRef = useRef({});
  const library = useRef({ assistants: [], projects: [] });
  const modelsRef = useRef([]);
  const list = useRef(null);
  const input = useRef(null);
  const follow = useRef(true);
  const shared = useRef(''); // text another app put in the message box
  const decide = useRef(null); // { id, answer } while a PC action waits for a tap

  const update = (change) => {
    const next = { ...settingsRef.current, ...change };
    settingsRef.current = next;
    setSettings(next);
    saveSettings(next);
  };
  const keepChats = (next) => { chatsRef.current = next; setChats(next); return saveIndex(next); };
  const nameOf = (id) => modelName(id, settings.names);

  // ---- Backup ----

  // Sends waiting changes to the PC. If it can't be reached they wait for the next try.
  const sync = () => { if (settingsRef.current.backup) backup.sync().then((joined) => joined && reloadLists()).catch(() => {}); };
  async function reloadLists() {
    setMemories(await loadMemories(AsyncStorage));
    showAssistants(await assistantStore.load());
    showProjects(await projectStore.load());
  }
  async function kept(id) { await backup.chatSaved(id); sync(); }
  async function keepMemories(next) { setMemories(next); await backup.listChanged('memories'); sync(); }

  // ---- Assistants and projects ----

  // Read through refs, because Siri can open a chat and ask in it before the screen has redrawn.
  const assistantOf = (a) => library.current.assistants.find((x) => x.id === a.assistantId);
  const projectOf = (a) => library.current.projects.find((x) => x.id === a.projectId);
  const modelOf = (a) => (a.model && modelsRef.current.some((m) => m.id === a.model) ? a.model
    : modelFor(assistantOf(a), settingsRef.current.model, modelsRef.current.map((m) => m.id)));
  const keepAbout = (next) => { aboutRef.current = next; setAbout(next); };
  // With an assistant that has its own model, a different choice counts for this chat only.
  function pickModel(id) {
    if (!assistantOf(aboutRef.current)?.model) return update({ model: id });
    keepAbout({ ...aboutRef.current, model: id });
    if (chatsRef.current.some((c) => c.id === chatRef.current)) changeChat(chatRef.current, { model: id });
  }
  const showAssistants = (l) => { library.current.assistants = l; setAssistants(l); publishAssistants(l); };
  const showProjects = (l) => { library.current.projects = l; setProjects(l); };
  useEffect(() => {
    assistantStore.load().then(showAssistants, () => showAssistants([]));
    projectStore.load().then(showProjects, () => showProjects([]));
  }, []);
  const assistant = assistants?.find((a) => a.id === about.assistantId);
  const project = projects?.find((p) => p.id === about.projectId);
  const using = modelOf(about);
  const searching = searchOn({ here: about.search, always: settings.search, hasFiles: !!files.length || !!project?.files.length || messages.some((m) => m.files?.length || m.pc) });

  // ---- The PC ----

  // Resolves to true once the PC has answered with at least one model.
  const connect = () => (checking.current = look());
  async function look() {
    const turn = ++check.current;
    const s = settingsRef.current;
    if (!s.address.trim()) { setPc('setup'); return false; }
    setPc('checking');
    try {
      const found = await listModels(s.address, streamingFetch);
      if (turn !== check.current) return checking.current; // a newer look has the answer
      modelsRef.current = found;
      setModels(found);
      if (found.length && !found.some((m) => m.id === s.model)) update({ model: (found.find((m) => m.ready) || found[0]).id });
      setPc('on');
      sync();
      catchUp();
      return found.length > 0;
    } catch {
      if (turn !== check.current) return checking.current;
      setPc('off');
      return false;
    }
  }

  useEffect(() => {
    connect();
    loadIndex().then((c) => { chatsRef.current = c; setChats(c); });
    loadMemories(AsyncStorage).then(setMemories);
    // Look again whenever the app comes back to the front, unless an answer is on its way.
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active' && !run.current) connect(); });
    const show = Keyboard.addListener('keyboardWillShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardWillHide', () => setTyping(false));
    return () => { sub.remove(); show.remove(); hide.remove(); };
  }, []);

  // ---- Asking ----

  // The one way to ask something. Returns false if it could not be sent, and then keeps the words in the box.
  // fresh means the chat was opened a moment ago, so the messages on screen may still be the old ones.
  async function ask(text, { image = null, files: attached = [], aloud = false, fresh = false } = {}) {
    text = (text || '').trim();
    if ((!text && !image && !attached.length) || run.current) return false;
    const keep = () => { setDraft(text); setPhoto(image); setFiles(attached); };
    if (pc !== 'on' || !models.length) {
      keep();
      if (!(await connect())) { setPanel(settingsRef.current.address.trim() ? 'pc' : null); if (!settingsRef.current.address.trim()) setInSettings(true); return false; }
    }
    const use = modelOf(aboutRef.current);
    if (image && modelsRef.current.find((m) => m.id === use)?.vision === false) {
      keep();
      const other = modelsRef.current.find((m) => m.vision);
      Alert.alert(nameOf(use) + " can't see photos", other ? 'Switch to ' + nameOf(other.id) + ' for this one?' : 'None of the models on your PC can. You can add one in Ollama, such as gemma3.',
        other ? [{ text: 'Cancel', style: 'cancel' }, { text: 'Switch', onPress: () => pickModel(other.id) }] : undefined);
      return false;
    }
    // Never for something Siri or another app sent: those open a fresh chat.
    const onPc = pcMode && !fresh;
    if (onPc && (image || attached.length || modelsRef.current.find((m) => m.id === use)?.tools === false)) {
      keep();
      const other = modelsRef.current.find((m) => m.tools);
      if (image || attached.length) Alert.alert("PC control can't use photos or files", 'Remove what you attached, or turn off PC control for this chat.');
      else Alert.alert(nameOf(use) + " can't control your PC", other ? 'Switch to ' + nameOf(other.id) + '?' : 'It needs a model that can use tools. You can add one in Ollama.',
        other ? [{ text: 'Cancel', style: 'cancel' }, { text: 'Switch', onPress: () => pickModel(other.id) }] : undefined);
      return false;
    }
    if (onPc && shared.current && text.includes(shared.current)) {
      keep();
      Alert.alert("PC control can't use shared text", 'Write what you want done in your own words, so another app can\'t steer your PC.');
      return false;
    }
    const at = editing && !fresh ? messages.findIndex((m) => m.id === editing) : -1;
    const before = fresh ? [] : at >= 0 ? messages.slice(0, at) : messages;
    const question = { ...(at >= 0 ? messages[at] : { id: newId(), role: 'user' }), content: text, image, files: attached, pc: onPc || undefined };
    if (!fresh) { setDraft(''); setPhoto(null); setFiles([]); }
    setEditing(null);
    answer([...before, question], use, aloud);
    return true;
  }

  // Asks the model to write the next message after history.
  // resumed is an answer that is already being written on the PC, from background.waiting().
  async function answer(history, use, aloud, resumed) {
    const id = chatRef.current;
    const chatAbout = aboutRef.current;
    const mine = { stop: new AbortController(), chat: id };
    run.current = mine;
    hush();
    const started = Date.now();
    const known = modelsRef.current.find((m) => m.id === use);
    const onPc = !!history[history.length - 1].pc;
    let reply = { ...resumed?.reply, id: resumed?.id || newId(), role: 'assistant', content: '', model: use, pc: onPc || undefined, loading: known ? !known.ready : false };
    const show = () => { if (chatRef.current === id) setMessages([...history, reply]); };
    follow.current = true;
    setAway(false);
    setBusy(true);
    show();

    const old = chatsRef.current.find((c) => c.id === id);
    const entry = { ...(old || { id, ...chatAbout, title: (history[0].content || history[0].files?.[0]?.name || 'Photo').replace(/\s+/g, ' ').slice(0, 60) }), at: started, search: chatAbout.search };
    keepChats([entry, ...chatsRef.current.filter((c) => c.id !== id)]);

    // Words can arrive faster than the screen needs them, so draw at most every 60 ms.
    let timer = null;
    const soon = () => { if (!timer) timer = setTimeout(() => { timer = null; show(); }, 60); };
    const took = () => Math.round((Date.now() - started) / 1000);
    const hear = {
      onThinking: (x) => { reply = { ...reply, thinking: (reply.thinking || '') + x }; soon(); },
      onText: (x) => {
        const next = reply.content + x;
        if (reply.took === undefined && (reply.thinking || splitThinking(next).thinking) && splitThinking(next).content) reply = { ...reply, took: took() };
        reply = { ...reply, content: next };
        soon();
      },
    };
    let throughPc = false; // The PC finishes this one even if the app is closed.
    const keepFound = (found) => {
      if (found.sources.length) reply = { ...reply, sources: found.sources };
      if (found.suggestion) reply = { ...reply, suggestion: found.suggestion };
      if (found.searchError) reply = { ...reply, searchError: found.searchError };
    };
    const plain = async () => {
      const listen = {
        ...hear, signal: mine.stop.signal, left: () => mine.left,
        onActivity: (a) => { reply = { ...reply, activity: a.type === 'open' ? 'Reading a page…' : 'Searching the web for "' + a.query + '"…' }; show(); },
      };
      if (resumed) { throughPc = true; return keepFound(await background.follow(reply.id, listen)); }
      for (const w of await background.waiting()) if (w.chatId === id) await background.finish(w.id); // This one replaces it.
      const inProject = projectOf(chatAbout);
      const search = searchOn({ here: chatAbout.search, always: settingsRef.current.search, hasFiles: !!inProject?.files.length || history.some((m) => m.files?.length || m.pc) });
      // What the PC showed in this chat stays out of a turn that can search the web.
      const visible = search ? history.filter((m) => !m.pc) : history;
      const prompt = buildPrompt({ rules: settingsRef.current.rules, assistant: assistantOf(chatAbout), project: inProject, messages: withoutOldCitations(visible) });
      if (prompt.partial.length) reply = { ...reply, partial: prompt.partial };
      const request = { model: use, capabilities: known?.can, messages: prompt.messages, options: prompt.options, search, memory: settingsRef.current.memory, memories };
      throughPc = await background.start({ id: reply.id, chatId: id, request, reply: { model: use, partial: reply.partial } });
      keepFound(throughPc ? await background.follow(reply.id, listen) : await getAnswer({ ...request, address: settingsRef.current.address, fetchFn: streamingFetch, ...listen }));
    };
    try {
      await saveChat(id, history);
      // Nothing from the web, files, projects or memory goes along when the model may act on the PC.
      if (onPc) await pcTurn({
        ...hear, address: settingsRef.current.address, model: use, signal: mine.stop.signal, fetchFn: streamingFetch, helperJson,
        rules: settingsRef.current.rules, history: history.slice(0, -1), request: history[history.length - 1].content,
        onStep: (steps) => { reply = { ...reply, steps: steps.map((x) => ({ ...x })) }; show(); },
        askApproval: (action) => new Promise((choose) => {
          decide.current = { id: action.id, answer: choose };
          // Bring the buttons into view, even if you had scrolled up.
          follow.current = true;
          setTimeout(() => list.current?.scrollToEnd({ animated: true }), 100);
        }),
      });
      else await plain();
      if (!splitThinking(reply.content).content && !reply.steps?.length) reply = { ...reply, problem: 'No answer came back.' };
    } catch (e) {
      // You went to another chat. The PC keeps writing, and the answer is picked up when this chat is opened again.
      if (mine.left && throughPc) { clearTimeout(timer); return; }
      const stopped = mine.stop.signal.aborted;
      if (!stopped || !reply.content) {
        reply = { ...reply, problem: stopped ? 'You stopped this answer.' : e.status || e.notPaired || e.helperDown ? e.message : e.fromOllama ? 'Ollama had a problem: ' + e.message : reply.content ? 'The connection dropped before the answer was finished.' : "Your PC didn't answer." };
      }
      if (e.notPaired || e.status === 401) setPanel('control');
      else if (!stopped && !e.fromOllama && !e.status) connect();
    }
    clearTimeout(timer);
    const { loading, activity, ...done } = reply;
    reply = done;
    show();
    // Skip saving if the chat was deleted while the answer was being written.
    if (chatsRef.current.some((c) => c.id === id)) { await saveChat(id, [...history, reply]); kept(id); }
    if (throughPc && !reply.problem) background.finish(reply.id);
    if (run.current === mine) { run.current = null; setBusy(false); }
    if (!reply.problem) {
      setModels((all) => all.map((m) => (m.id === use ? { ...m, ready: true } : m)));
      if (aloud && chatRef.current === id) speak(reply, splitThinking(reply.content).content);
    }
  }

  function again(use = modelOf(aboutRef.current)) {
    setPanel(null);
    if (run.current) return;
    const last = messages.findLastIndex((m) => m.role === 'user');
    if (last < 0) return;
    if (use !== modelOf(aboutRef.current)) pickModel(use);
    answer(messages.slice(0, last + 1), use);
  }

  // Goes back to an answer the PC kept writing while the app was closed or in another chat.
  async function resume(wanted) {
    const saved = await loadIndex();
    for (const w of await background.waiting()) {
      const entry = saved.find((c) => c.id === w.chatId);
      const atHome = !saved.some((c) => c.id === chatRef.current);
      if (run.current || (wanted && w.chatId !== wanted)) continue;
      if (!entry) { await background.finish(w.id); continue; }
      const open = chatRef.current === w.chatId;
      if (!open && !atHome) continue; // It waits until that chat is opened.
      const history = (await loadChat(w.chatId)).filter((m) => m.id !== w.id);
      if (history[history.length - 1]?.role !== 'user') { await background.finish(w.id); continue; }
      if (run.current || chatRef.current !== (open ? w.chatId : chatRef.current)) continue;
      if (!open) goTo(w.chatId, history, entry);
      answer(history, w.reply.model, false, w);
    }
  }

  // Runs each time the PC answers: unfinished answers, new briefings, and where to send notifications.
  async function catchUp() {
    try {
      if (!(await background.reachable())) return;
      const added = await bringBriefings({ store: AsyncStorage, saveChat });
      if (added.length) {
        const now = await loadIndex();
        await keepChats([...added.filter((c) => !now.some((x) => x.id === c.id)), ...now]);
        for (const c of added) await backup.chatSaved(c.id);
        sync();
      }
      if (settingsRef.current.notify) registerPhone().catch(() => {});
      await resume();
    } catch (e) { console.warn('Could not catch up with the PC', e); }
  }
  useNotificationTap(async ({ chatId: to, briefing, alert }) => {
    if (alert) return openPanel('watch');
    if (briefing) await catchUp();
    const saved = await loadIndex();
    if (!chatsRef.current.length) { chatsRef.current = saved; setChats(saved); } // The app may have just been started by the tap.
    const c = saved.find((x) => x.id === (to || briefing));
    if (c) openChat(c.id);
  });

  function stop() {
    run.current?.stop.abort();
    run.current = null;
    setBusy(false);
  }

  function decideStep(id, yes) {
    const d = decide.current;
    if (!d || d.id !== id) return;
    decide.current = null;
    d.answer(yes);
  }

  // Off for every new chat. The PC is asked only when it's on.
  async function togglePc() {
    if (pcMode) { setPcMode(false); return close(); }
    if ((await helperStatus()) !== 'ready') return setPanel('control');
    setPcMode(true); close();
  }

  // ---- Reading aloud ----

  function hush() { Speaker.stop(); setSpeaking(null); }
  function speak(m, text) {
    if (speaking === m.id) return hush();
    Speaker.stop();
    // Listening leaves the speaker quiet, and this puts it back to normal.
    try { ExpoSpeechRecognitionModule.setCategoryIOS({ category: 'playback', categoryOptions: [], mode: 'default' }); } catch {}
    setSpeaking(m.id);
    const over = () => setSpeaking((s) => (s === m.id ? null : s));
    Speaker.speak(toSpeech(m.sources?.length ? stripCitations(text) : text), { onDone: over, onError: over });
  }
  function startVoice() { if (run.current) return; Keyboard.dismiss(); hush(); setPanel('voice'); }

  function copy(m, text) {
    Clipboard.setStringAsync(text);
    setCopied(m.id);
    setTimeout(() => setCopied((c) => (c === m.id ? null : c)), 1500);
  }

  // ---- Memory ----

  // The answer to "Remember this?". Nothing is saved without it.
  async function remember(m, yes) {
    if (yes) keepMemories(await addMemory(AsyncStorage, m.suggestion));
    const id = chatRef.current;
    const next = messages.map((x) => (x.id === m.id ? { ...x, remembered: yes } : x));
    setMessages(next);
    await saveChat(id, next);
    kept(id);
  }

  // ---- Chats ----

  function goTo(id, next, { assistantId, projectId, model, search } = {}) {
    if (run.current) run.current.left = true;
    stop(); hush();
    chatRef.current = id;
    watchChat(id);
    keepAbout(JSON.parse(JSON.stringify({ assistantId, projectId, model, search }))); // drops the empty ones
    setChatId(id); setMessages(next); setEditing(null); setPanel(null); setInSettings(false); setPcMode(!!next[next.length - 1]?.pc);
    follow.current = true; setAway(false);
  }
  const startNew = (kind = {}) => goTo(newId(), [], kind);
  async function openChat(id) {
    if (id === chatRef.current) return setPanel(null);
    const saved = await loadChat(id);
    setTimeout(() => resume(id).catch(() => {}), 0);
    goTo(id, saved, chatsRef.current.find((c) => c.id === id));
  }

  function menu(options, title) {
    const buttons = [...options, { text: 'Cancel', style: 'cancel' }];
    if (Platform.OS !== 'ios') return Alert.alert(title, undefined, buttons);
    ActionSheetIOS.showActionSheetWithOptions({
      title, options: buttons.map((b) => b.text), cancelButtonIndex: buttons.length - 1,
      destructiveButtonIndex: buttons.findIndex((b) => b.style === 'destructive'), userInterfaceStyle: t.dark ? 'dark' : 'light',
    }, (i) => buttons[i].onPress?.());
  }
  const changeChat = async (id, change) => { await keepChats(chatsRef.current.map((c) => (c.id === id ? { ...c, ...change } : c))); kept(id); };
  const chatMenu = (c) => menu([
    { text: c.pinned ? 'Unpin' : 'Pin', onPress: () => changeChat(c.id, { pinned: !c.pinned, at: chatTime(c) }) },
    { text: 'Rename', onPress: () => Alert.prompt('Rename chat', undefined, (title) => title.trim() && changeChat(c.id, { title: title.trim() }), 'plain-text', c.title) },
    ...(projects?.length ? [{ text: c.projectId ? 'Change project' : 'Move to a project', onPress: () => setPanel({ move: c }) }] : []),
    { text: 'Delete', style: 'destructive', onPress: () => Alert.alert('Delete this chat?', c.title + "\n\nThis can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        keepChats(chatsRef.current.filter((x) => x.id !== c.id));
        if (c.id === chatRef.current) startNew();
        await removeChat(c.id);
        for (const w of await background.waiting()) if (w.chatId === c.id) await background.finish(w.id);
        await backup.chatDeleted(c.id);
        sync();
      } },
    ]) },
  ], c.title);

  const messageMenu = (m) => menu([
    ...(m.content ? [{ text: 'Copy', onPress: () => Clipboard.setStringAsync(m.content) }] : []),
    { text: 'Edit and ask again', onPress: () => { stop(); setEditing(m.id); setDraft(m.content); setPhoto(m.image || null); setFiles(m.files || []); input.current?.focus(); } },
  ]);

  const renameModel = (m) => Alert.prompt('Name this model', m.id, (name) => {
    const { [m.id]: gone, ...names } = settingsRef.current.names;
    update({ names: name.trim() ? { ...names, [m.id]: name.trim() } : names });
  }, 'plain-text', nameOf(m.id));

  async function pickPhoto(fromCamera) {
    setPanel(null);
    if (fromCamera) {
      const p = await ImagePicker.requestCameraPermissionsAsync();
      if (!p.granted) return Alert.alert('Camera access is off', 'Turn it on in iPhone Settings.');
    }
    const launch = fromCamera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
    const r = await launch({ mediaTypes: ['images'], base64: true, quality: 0.4 });
    if (!r.canceled) setPhoto(r.assets[0].base64);
  }

  // ---- Files, and what other apps and Siri send ----

  // Reads files and links, and says what went wrong with the ones that failed. Resolves to { files, images }.
  async function read(items, links = []) {
    const got = await readAll(items, links);
    if (got.problems.length) Alert.alert(got.problems.length === 1 ? "That couldn't be read" : "Some of that couldn't be read", got.problems.join('\n'));
    return got;
  }
  // Runs a job that ends in something to attach, unless you have moved to another chat by then.
  async function attach(job) {
    const id = chatRef.current;
    setReading(true);
    try {
      const got = await job();
      if (chatRef.current !== id) return;
      setFiles((now) => [...now, ...got.files]);
      if (got.images.length) setPhoto(got.images[0]);
      if (got.images.length > 1) Alert.alert('One photo at a time', 'Only the first photo was added.');
    } catch (e) { Alert.alert("That couldn't be added", e.message); } finally { setReading(false); }
  }
  function addFiles() {
    setPanel(null);
    return attach(async () => read(await pickFiles()));
  }
  async function addProjectFiles() {
    try {
      const got = await read(await pickFiles());
      if (got.images.length) Alert.alert('Projects hold documents', 'Add photos to a question instead.');
      return got.files;
    } catch (e) { Alert.alert("That couldn't be added", e.message); return []; }
  }

  useIncoming({
    ready: !locked && !!assistants && !!projects,
    onShared: async ({ text, links, items }) => {
      setEditor(null);
      startNew();
      // A long passage reads better as an attachment than in the message box.
      const long = text.length > 600;
      shared.current = long ? '' : text;
      if (text && !long) setDraft(text);
      await attach(async () => {
        const got = await read(items, links);
        return long ? { ...got, files: [...got.files, makeFile({ id: newId(), name: 'Shared text', kind: 'text', text })] } : got;
      });
    },
    onIntent: async ({ type, question, assistantId }) => {
      setEditor(null);
      startNew({ assistantId });
      if (type === 'talk') startVoice();
      else await ask(question, { fresh: true });
    },
  });

  async function switchLock(on) {
    if (!(await lockAvailable())) return Alert.alert('Set up Face ID first', 'Turn on Face ID or a passcode in iPhone Settings, then try again.');
    // Also asked when turning it off, so someone holding your unlocked phone can't.
    if (await confirmOwner(on ? 'Turn on the lock' : 'Turn off the lock')) update({ faceId: on });
  }

  const newAssistant = (from = {}) => setEditor({ kind: 'assistant', item: { id: newId(), name: '', icon: '', model: '', instructions: '', ...from } });
  const openProject = (item) => { Keyboard.dismiss(); setPanel(null); setEditor({ kind: 'project', item: item || { id: newId(), name: '', instructions: '', files: [] }, saved: !!item }); };

  // ---- The screen ----

  const close = () => setPanel(null);
  const openPanel = (name) => { Keyboard.dismiss(); setPanel(name); };
  const home = !messages.length;
  const latest = useMemo(() => [...chats].sort((a, b) => chatTime(b) - chatTime(a))[0], [chats]);
  const hour = new Date().getHours();
  const hello = (hour < 4 ? 'Evening' : hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening');
  const greeting = settings.you.trim() ? hello + ', ' + settings.you.trim() + '.' : 'Good ' + hello.toLowerCase() + '.';
  const headline = { fontSize: 34, lineHeight: 38, letterSpacing: -0.3 };
  const houseHeight = Math.min(win.width * (400 / 390), win.height - 430);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {home && !typing && <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }}><House lit={pc === 'on'} width={win.width} height={houseHeight} /></View>}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: inset.top + 4, paddingHorizontal: 12, paddingBottom: 6 }}>
          <IconButton icon="menu" label="Open chats" bg={t.surf} onPress={() => openPanel('drawer')} />
          <Pressable accessibilityRole="button" accessibilityLabel={PC_LABEL[pc]} accessibilityHint="Shows the connection" onPress={() => (pc === 'setup' ? setInSettings(true) : openPanel('pc'))}
            style={({ pressed }) => ({ minHeight: 44, borderRadius: 22, paddingLeft: 12, paddingRight: 16, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.surf, opacity: pressed ? 0.7 : 1 })}>
            <HouseGlyph lit={pc === 'on'} /><T bold style={{ fontSize: 15 }}>{PC_LABEL[pc]}</T>
          </Pressable>
          <IconButton icon="compose" label="New chat" bg={t.surf} onPress={() => startNew()} />
        </View>
        {(assistant || project) && (
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: 6 }}>
            {assistant && <Tag icon="person" title={[assistant.icon, assistant.name].filter(Boolean).join(' ')} hint="Edits this assistant" onPress={() => { Keyboard.dismiss(); setEditor({ kind: 'assistant', item: assistant, saved: true }); }} />}
            {project && <Tag icon="folder" title={project.name} hint="Opens this project" onPress={() => openProject(project)} />}
          </View>
        )}

        {home ? (
          <Pressable accessible={false} onPress={Keyboard.dismiss} style={{ flex: 1, justifyContent: 'flex-end', paddingHorizontal: 20, paddingBottom: 14 }}>
            {pc === 'setup' ? (
              <View style={{ gap: 12, alignItems: 'flex-start' }}>
                <T head style={headline}>Let's find your PC.</T>
                <T mut>HomeBrain talks to the models on your own computer. Add its Tailscale address once, and you're set.</T>
                <Pill main title="Add the address" onPress={() => setInSettings(true)} />
              </View>
            ) : pc === 'off' ? (
              <View style={{ gap: 12 }}>
                <T head style={headline}>Your PC isn't answering.</T>
                <T mut>It may be asleep, or Tailscale may be off on this phone. You can still read old chats, and anything you type stays here.</T>
                <View style={{ flexDirection: 'row', gap: 10 }}><Pill main title="Try again" onPress={connect} /><Pill title="What to check" onPress={() => openPanel('pc')} /></View>
              </View>
            ) : (
              <View>
                <T head style={[headline, { marginBottom: 8 }]}>{greeting + '\n' + (pc === 'on' ? "The light's on." : 'Looking for your PC…')}</T>
                {!typing && (
                  <>
                    {!!latest && <Starter icon="clock" title={'Pick up "' + latest.title + '"'} onPress={() => openChat(latest.id)} />}
                    <Starter icon="file" title="Ask about a photo or file" onPress={() => openPanel('add')} line={!!latest} />
                    <Starter icon="wave" title="Talk instead of typing" onPress={startVoice} line />
                  </>
                )}
              </View>
            )}
          </Pressable>
        ) : (
          <View style={{ flex: 1 }}>
            <FlatList
              ref={list} data={messages} keyExtractor={(m) => m.id} style={{ flex: 1 }}
              contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24, gap: 18 }}
              keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" scrollEventThrottle={32}
              onScroll={({ nativeEvent: e }) => {
                const near = e.contentSize.height - e.contentOffset.y - e.layoutMeasurement.height < 80;
                if (!near && !follow.current) setAway(true);
                if (near) { follow.current = true; setAway(false); }
              }}
              // Follow the newest words only until you scroll away yourself.
              onScrollBeginDrag={() => { follow.current = false; }}
              // The second try is for the row's own height, which can arrive just after the list's.
              onContentSizeChange={() => { const end = () => { if (follow.current) list.current?.scrollToEnd({ animated: false }); }; end(); setTimeout(end, 50); }}
              onLayout={() => { if (follow.current) list.current?.scrollToEnd({ animated: false }); }}
              renderItem={({ item, index }) => (
                <Message m={item} live={busy && index === messages.length - 1 && item.role === 'assistant'} last={index === messages.length - 1} names={settings.names}
                  speaking={speaking === item.id} copied={copied === item.id} onHold={messageMenu} onCopy={copy} onSpeak={speak} onRetry={() => openPanel('retry')} onAgain={() => again()} onDecide={decideStep} onRemember={remember} busy={busy} />
              )}
            />
            {away && (
              <View style={{ position: 'absolute', bottom: 10, alignSelf: 'center' }}>
                <IconButton icon="down" label="Go to the newest message" bg={t.raise} onPress={() => { follow.current = true; setAway(false); list.current?.scrollToEnd({ animated: true }); }} />
              </View>
            )}
          </View>
        )}

        <View style={{ paddingHorizontal: 12, paddingBottom: typing ? 8 : Math.max(inset.bottom, 12) }}>
          <Composer inputRef={input} draft={draft} setDraft={setDraft} photo={photo} onRemovePhoto={() => setPhoto(null)} pcMode={pcMode} onPcOff={() => setPcMode(false)} files={files} reading={reading} onRemoveFile={(id) => setFiles(files.filter((f) => f.id !== id))} editing={!!editing} onCancelEdit={() => { setEditing(null); setDraft(''); setPhoto(null); setFiles([]); }}
            model={nameOf(using)} busy={busy} onAdd={() => openPanel('add')} onModels={() => openPanel(pc === 'on' ? 'models' : 'pc')} onTalk={startVoice} onSend={() => ask(draft, { image: photo, files })} onStop={stop} />
        </View>
      </KeyboardAvoidingView>

      {panel === 'drawer' && <Drawer chats={chats} current={chatId} onOpen={openChat} onHold={chatMenu} onClose={close} onAssistants={() => setPanel('assistants')} onProjects={() => (projects?.length ? setPanel('projects') : openProject())} onSettings={() => { Keyboard.dismiss(); setPanel(null); setInSettings(true); }} />}
      {inSettings && (
        <Settings settings={settings} update={update} pc={PC_LABEL[pc]} model={nameOf(settings.model)} onPc={() => openPanel('pc')} onModels={() => openPanel(pc === 'on' ? 'models' : 'pc')}
          facts={memories.length} onMemory={() => openPanel('memory')} onSearch={() => openPanel('search')} onBackup={() => openPanel('backup')} onNotify={() => openPanel('notify')} onBriefing={() => openPanel('briefing')} onWatch={() => openPanel('watch')} onLock={switchLock} onControl={() => openPanel('control')}
          onConnect={async () => { Keyboard.dismiss(); await connect(); setPanel('pc'); }} onClose={() => { Keyboard.dismiss(); setInSettings(false); if (pc !== 'on') connect(); }} />
      )}
      {panel === 'models' && (
        <Sheet title="Models on your PC" note="Hold a model to give it your own name." onClose={close} rows={models.map((m) => ({
          name: nameOf(m.id), tag: m.id === using ? 'In use' : '',
          note: [settings.names[m.id] && m.id, m.vision && 'Reads photos', m.thinking && 'Shows its thinking', m.ready ? 'Ready now' : 'Takes a moment to load'].filter(Boolean).join('. ') + '.',
          go: () => { pickModel(m.id); close(); }, hold: () => renameModel(m),
        }))} />
      )}
      {panel === 'add' && (
        <Sheet title="Add to your question" onClose={close} rows={[
          { name: 'Take a photo', note: 'Point at the thing and ask', go: () => pickPhoto(true) },
          { name: 'Choose from library', note: 'One photo', go: () => pickPhoto(false) },
          { name: 'Choose files', note: 'PDF, Word, Excel, PowerPoint or text', go: addFiles },
          { name: 'Do it on my PC', note: 'Find files, open apps, music, power. You approve every change.', tag: pcMode ? 'On' : '', go: togglePc },
          { name: 'Send to my PC', note: 'Photos, videos or files', go: () => setPanel('send') },
          { name: 'Search the web', note: searching ? 'Tap to turn off for this chat' : 'Look things up and show the sources. Search words leave your PC.', tag: searching ? 'On' : '', go: () => { if (!searching) setPcMode(false); keepAbout({ ...aboutRef.current, search: !searching }); close(); } },
        ]} />
      )}
      {panel === 'notify' && <NotifySheet on={settings.notify} onChange={(notify) => update({ notify })} onConnect={() => openPanel('control')} onClose={close} />}
      {panel === 'watch' && <WatchSheet notify={settings.notify} onConnect={() => openPanel('control')} onNotify={() => openPanel('notify')} onClose={close} />}
      {panel === 'briefing' && <BriefingSheet model={settings.model} modelName={nameOf(settings.model)} onConnect={() => openPanel('control')} onClose={close} />}
      {panel === 'backup' && (
        <BackupSheet backup={backup} on={settings.backup} onChange={(on) => { update({ backup: on }); sync(); }} onConnect={() => openPanel('control')} onClose={close}
          onRestored={async () => { const c = await loadIndex(); chatsRef.current = c; setChats(c); await reloadLists(); }} />
      )}
      {panel === 'search' && <SearchSheet on={settings.search} onChange={(search) => update({ search })} onClose={close} />}
      {panel === 'memory' && (
        <MemorySheet on={settings.memory} facts={memories} onChange={(memory) => update({ memory })} onClose={close}
          onAdd={async (text) => keepMemories(await addMemory(AsyncStorage, text))} onRemove={async (id) => keepMemories(await removeMemory(AsyncStorage, id))} />
      )}
      {panel === 'retry' && (
        <Sheet title="Try that again" onClose={close} rows={[
          { name: 'Shorter', note: 'Same answer, fewer words', go: () => { close(); ask('Make that shorter.'); } },
          { name: 'More detail', note: 'Walk through each step', go: () => { close(); ask('Give me more detail.'); } },
          { name: 'A fresh answer', note: 'Replaces this one', go: () => again() },
          ...models.filter((m) => m.id !== using).slice(0, 4).map((m) => ({ name: 'Ask ' + nameOf(m.id), note: 'Replaces this answer', go: () => again(m.id) })),
        ]} />
      )}
      {panel === 'pc' && (pc === 'on' ? (
        <Sheet title="Your PC is on" onClose={close} rows={[
          { name: 'Connection', note: 'Reached your PC', tag: 'OK' },
          { name: 'Ollama', note: models.length === 1 ? '1 chat model' : models.length + ' chat models', tag: models.length ? 'OK' : 'Add a model', bad: !models.length },
          { name: 'Check again', note: 'Look for new models', go: connect },
        ]} />
      ) : (
        <Sheet title={pc === 'checking' ? 'Looking for your PC…' : "Your PC isn't answering"} note="Check these in order. Anything you typed is still here." onClose={close} rows={[
          { name: 'Is Tailscale on?', note: 'Open Tailscale on this phone and switch it on' },
          { name: 'Is the PC awake?', note: 'Sleep cuts the link' },
          { name: 'Is Ollama running?', note: 'Look for its icon by the clock on your PC' },
        ]}>
          <SheetRow name="Is the address right?" note={settings.address || 'No address yet'} go={() => { close(); setInSettings(true); }} />
          <View style={{ paddingTop: 12 }}><Pill main title={pc === 'checking' ? 'Checking…' : 'Try again'} onPress={connect} /></View>
        </Sheet>
      ))}
      {panel === 'send' && <SendToPc onClose={close} onNotReady={() => setPanel('control')} />}
      {panel === 'control' && <PcControl onPaired={async () => { await backup.startOver(); sync(); }} onClose={close} />}
      {panel === 'assistants' && (
        <Sheet title="Assistants" note={assistants?.length ? 'Tap one to start a chat with it. Hold it to make changes.' : 'An assistant remembers how you want something done. Start with one of these, or make your own.'} onClose={close} rows={[
          ...(assistants || []).map((a) => ({ key: a.id, name: [a.icon, a.name].filter(Boolean).join(' '), note: a.instructions.split('\n')[0].slice(0, 80), go: () => startNew({ assistantId: a.id }), hold: () => { close(); setEditor({ kind: 'assistant', item: a, saved: true }); } })),
          ...(assistants?.length ? [] : STARTERS.map((a) => ({ key: a.name, name: a.icon + ' ' + a.name, note: a.instructions.split('. ')[0] + '.', go: () => { close(); newAssistant(a); } }))),
          { key: 'new', name: 'New assistant', note: 'Its own instructions, and its own model if you like', go: () => { close(); newAssistant(); } },
        ]} />
      )}
      {panel === 'projects' && (
        <Sheet title="Projects" note="A project keeps chats, files and instructions on one topic together." onClose={close} rows={[
          ...(projects || []).map((p) => ({ key: p.id, name: p.name, note: [plural(chats.filter((c) => c.projectId === p.id).length, 'chat'), plural(p.files.length, 'file')].join(', '), go: () => openProject(p) })),
          { key: 'new', name: 'New project', go: () => openProject() },
        ]} />
      )}
      {!!panel?.move && (
        <Sheet title="Move to a project" note={panel.move.title} onClose={close} rows={[...(projects || []).map((p) => ({ key: p.id, name: p.name, id: p.id })), ...(panel.move.projectId ? [{ key: 'none', name: 'No project' }] : [])].map(({ id, ...row }) => ({
          ...row, tag: id && id === panel.move.projectId ? 'Here now' : '',
          go: () => { changeChat(panel.move.id, { projectId: id }); if (panel.move.id === chatRef.current) keepAbout({ ...aboutRef.current, projectId: id }); close(); },
        }))} />
      )}
      {editor?.kind === 'assistant' && (
        <AssistantEditor key={editor.item.id} item={editor.item} saved={editor.saved} models={models} nameOf={nameOf} onClose={() => setEditor(null)}
          onSave={async (a) => { showAssistants(await assistantStore.save(a)); setEditor(null); if (!editor.saved) startNew({ assistantId: a.id }); }}
          onDelete={async (id) => { showAssistants(await assistantStore.remove(id)); setEditor(null); }} />
      )}
      {editor?.kind === 'project' && (
        <ProjectScreen key={editor.item.id} item={editor.item} saved={editor.saved} chats={chats.filter((c) => c.projectId === editor.item.id)} addFiles={addProjectFiles} onClose={() => setEditor(null)}
          onSave={async (p) => { showProjects(await projectStore.save(p)); }}
          onNewChat={(id) => { setEditor(null); startNew({ projectId: id }); }} onOpenChat={(id) => { setEditor(null); openChat(id); }}
          onDelete={async (id) => {
            showProjects(await projectStore.remove(id));
            const moved = chatsRef.current.filter((c) => c.projectId === id);
            await keepChats(chatsRef.current.map((c) => (c.projectId === id ? { ...c, projectId: undefined } : c)));
            for (const c of moved) await backup.chatSaved(c.id);
            sync();
            if (aboutRef.current.projectId === id) keepAbout({ ...aboutRef.current, projectId: undefined });
            setEditor(null);
          }} />
      )}
      {panel === 'voice' && <Voice onSend={(words) => { close(); ask(words, { aloud: true }); }} onType={(words) => { close(); if (words) setDraft(words); setTimeout(() => input.current?.focus(), 50); }} />}
    </View>
  );
}

const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

function Tag({ icon, title, hint, onPress }) {
  return (
    <Theme.Consumer>
      {(t) => (
        <Pressable accessibilityRole="button" accessibilityHint={hint} onPress={onPress} hitSlop={6} style={({ pressed }) => ({ flexShrink: 1, minHeight: 34, borderRadius: 17, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: t.raise, opacity: pressed ? 0.6 : 1 })}>
          <Icon name={icon} size={16} color={t.mut} /><T bold numberOfLines={1} style={{ fontSize: 14, lineHeight: 20, flexShrink: 1 }}>{title}</T>
        </Pressable>
      )}
    </Theme.Consumer>
  );
}

function Starter({ icon, title, onPress, line }) {
  return (
    <Theme.Consumer>
      {(t) => (
        <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: line ? 1 : 0, borderTopColor: t.line, opacity: pressed ? 0.6 : 1 })}>
          <Icon name={icon} size={22} color={t.mut} /><T numberOfLines={1} style={{ flex: 1 }}>{title}</T>
        </Pressable>
      )}
    </Theme.Consumer>
  );
}
