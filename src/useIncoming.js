// Delivers what other apps, Siri and the Action button send, once the app is ready and unlocked.
import { useEffect, useRef } from 'react';
import { AppState, Linking } from 'react-native';
import * as Sharing from 'expo-sharing';
import * as AppIntents from 'expo-app-intents';
import { readIntent, sortShared } from './incoming.js';

// onShared gets { text, links, items }. onIntent gets { type: 'ask', question, assistantId } or { type: 'talk' }.
// Pass ready=false while the lock is on: nothing is taken from either queue until it is true.
export function useIncoming({ ready, onShared, onIntent }) {
  const handlers = useRef({});
  handlers.current = { ready, onShared, onIntent };
  const taking = useRef(false);
  const again = useRef(false);
  const done = useRef(new Set());

  const take = useRef(async () => {
    if (!handlers.current.ready) return;
    if (taking.current) { again.current = true; return; }
    taking.current = true;
    try {
      do {
        again.current = false;
        const payloads = Sharing.getSharedPayloads();
        if (payloads.length) {
          const shared = sortShared(payloads);
          // Clearing also deletes the shared files, so it waits until they have been read.
          try { await handlers.current.onShared(shared); } finally { Sharing.clearSharedPayloads(); }
        }
        for (const call of await AppIntents.getPendingInvocationsAsync()) {
          if (done.current.has(call.id)) continue;
          done.current.add(call.id);
          // Removed first: asking the same question twice is worse than losing it to a crash.
          await AppIntents.removePendingInvocationAsync(call.id);
          const intent = readIntent(call);
          if (intent) await handlers.current.onIntent(intent);
        }
      } while (again.current);
    } catch (e) { console.warn('Could not take what was sent to HomeBrain', e); } finally { taking.current = false; }
  }).current;

  useEffect(() => { if (ready) take(); }, [ready, take]);
  useEffect(() => {
    const subs = [
      AppIntents.addAppIntentListener(take),
      Linking.addEventListener('url', take),
      AppState.addEventListener('change', (s) => { if (s === 'active') take(); }),
    ];
    return () => subs.forEach((s) => s && s.remove());
  }, [take]);
}

// Lets "Ask Writer in HomeBrain" work. Call it whenever the assistants change.
export const publishAssistants = (assistants) => AppIntents
  .setEntityCatalogAsync('assistant', assistants.map(({ id, name }) => ({ id, title: name })))
  .catch((e) => console.warn('Could not tell Siri about the assistants', e));
