import AsyncStorage from '@react-native-async-storage/async-storage';

export const DEFAULT_RULES = `You are my personal assistant. Be direct and concise.
If you are unsure of something, say so instead of guessing.
Never share my personal information or suggest putting it online without warning me.
Never delete or change anything, or give delete commands, without asking me first.`;

export const DEFAULT_SETTINGS = { address: '', model: '', rules: DEFAULT_RULES, look: 'auto', names: {}, you: '', search: false, memory: true, backup: true, notify: false };

export async function loadSettings() {
  const raw = await AsyncStorage.getItem('settings');
  return { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) };
}
export const saveSettings = (s) => AsyncStorage.setItem('settings', JSON.stringify(s));

// The list of chats is stored apart from the messages, so photos don't pile into one big entry.
export async function loadIndex() {
  const raw = await AsyncStorage.getItem('chats');
  return raw ? JSON.parse(raw) : [];
}
export const saveIndex = (list) => AsyncStorage.setItem('chats', JSON.stringify(list));
export async function loadChat(id) {
  const raw = await AsyncStorage.getItem('chat:' + id);
  return raw ? JSON.parse(raw) : [];
}
export const saveChat = (id, messages) => AsyncStorage.setItem('chat:' + id, JSON.stringify(messages));
export const removeChat = (id) => AsyncStorage.removeItem('chat:' + id);
