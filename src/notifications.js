// Notifications from the PC: "Your answer is ready." They come through Apple and never hold words from a chat.
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { helperJson, helperStatus } from './helper';
import { Sheet, SheetRow } from './ui';

let onScreen = null;
export const watchChat = (id) => { onScreen = id; };

// No banner for the chat you're already looking at.
Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const show = !(AppState.currentState === 'active' && n.request.content.data?.chatId === onScreen);
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
  },
});

// Tells the PC where to send them. ask=true may show Apple's permission question.
export async function registerPhone(ask = false) {
  const p = ask ? await Notifications.requestPermissionsAsync() : await Notifications.getPermissionsAsync();
  if (!p.granted) throw new Error('Notifications are off for HomeBrain. Turn them on in iPhone Settings.');
  const { data } = await Notifications.getDevicePushTokenAsync();
  return helperJson('/push', { token: data }, { method: 'PUT' });
}

export function useNotificationTap(onTap) {
  const latest = useRef(onTap);
  latest.current = onTap;
  useEffect(() => {
    const open = (r) => {
      if (!r) return;
      Notifications.clearLastNotificationResponse();
      latest.current(r.notification.request.content.data || {});
    };
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);
}

export function NotifySheet({ on, onChange, onConnect, onClose }) {
  const [link, setLink] = useState('checking');
  const [key, setKey] = useState(true);
  const [note, setNote] = useState('');
  useEffect(() => {
    helperStatus().then(async (s) => { setLink(s); if (s === 'ready') setKey((await helperJson('/push')).key); }).catch(() => setLink('unreachable'));
  }, []);
  async function turn() {
    if (on) { onChange(false); setNote(''); helperJson('/push', { token: null }, { method: 'PUT' }).catch(() => {}); return; }
    try { setKey((await registerPhone(true)).key); onChange(true); setNote(''); } catch (e) { setNote(e.message); }
  }
  const ready = link === 'ready';
  return (
    <Sheet title="Notifications" note="Your PC finishes answers even when the app is closed, and tells you when they're ready. The notification never shows words from your chats." onClose={onClose} rows={[]}>
      {ready && <SheetRow name="Tell me when something is ready" note="Answers, briefings and what your PC watches" tag={on ? 'On' : 'Off'} quiet={!on} go={turn} />}
      {ready && !key && <SheetRow name="Your PC still needs an Apple key" note="Until it has one, answers still finish on the PC and show up when you open the app." />}
      {(link === 'none' || link === 'refused') && <SheetRow name="Connect to your PC" note="Takes a code shown on the PC, once" go={onConnect} />}
      {link === 'checking' && <SheetRow name="Looking for your PC…" />}
      {link === 'unreachable' && <SheetRow name="Your PC isn't answering" />}
      {!!note && <SheetRow name={note} />}
    </Sheet>
  );
}
