import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { briefingChat, parseTime, showTime } from './briefings';
import { helperJson, helperStatus } from './helper';
import { Sheet, SheetRow } from './ui';

const LAST = 'briefings:last';

// Saves new briefings from the PC as chats, and gives back their entries for the chat list.
export async function bringBriefings({ store, saveChat }) {
  const { items } = await helperJson('/briefing/items?after=' + (Number(await store.getItem(LAST)) || 0));
  const added = [];
  for (const b of items) {
    const { entry, messages } = briefingChat(b);
    await saveChat(entry.id, messages);
    await store.setItem(LAST, String(b.at));
    added.unshift(entry);
  }
  return added;
}

export function BriefingSheet({ model, modelName, onConnect, onClose }) {
  const [link, setLink] = useState('checking');
  const [plan, setPlan] = useState(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    helperStatus().then(async (s) => { if (s === 'ready') setPlan(await helperJson('/briefing')); setLink(s); }).catch(() => setLink('unreachable'));
  }, []);
  async function save(change) {
    try { setPlan(await helperJson('/briefing', { ...plan, model, ...change }, { method: 'PUT' })); setNote(''); } catch (e) { setNote(e.message); }
  }
  const addTopic = () => Alert.prompt('Add a topic', 'Such as "Chicago Bears" or "AI news".', (x) => x && x.trim() && save({ topics: [...plan.topics, x] }));
  const dropTopic = (i) => Alert.alert('Remove this topic?', plan.topics[i], [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => { const topics = plan.topics.filter((_, j) => j !== i); save({ topics, on: plan.on && !!topics.length }); } },
  ]);
  const setTime = () => Alert.prompt('What time?', 'Such as 7:30 am. This is your PC\'s time.', (x) => { const time = parseTime(x); if (time) save({ time }); else if (x) setNote("That time wasn't clear. Try 7:30 am."); }, 'plain-text', showTime(plan.time));
  async function now() {
    try { await helperJson('/briefing/now', {}); setNote('Your PC is writing it. It will show up in your chats.'); } catch (e) { setNote(e.message); }
  }
  return (
    <Sheet title="Daily briefing" note="Each morning your PC searches the web on your topics and writes a summary with sources. The topics leave your PC as search words." onClose={onClose} rows={[]}>
      {link === 'checking' && <SheetRow name="Looking for your PC…" />}
      {link === 'unreachable' && <SheetRow name="Your PC isn't answering" />}
      {(link === 'none' || link === 'refused') && <SheetRow name="Connect to your PC" note="Takes a code shown on the PC, once" go={onConnect} />}
      {link === 'ready' && plan && (
        <>
          <SheetRow name="Write one every day" note={plan.on ? 'With ' + modelName : 'Add a topic, then turn this on'} tag={plan.on ? 'On' : 'Off'} quiet={!plan.on} go={() => save({ on: !plan.on })} />
          <SheetRow name="Time" note={showTime(plan.time)} go={setTime} />
          {plan.topics.map((x, i) => <SheetRow key={x + i} name={x} note="Tap to remove" go={() => dropTopic(i)} />)}
          {plan.topics.length < 8 && <SheetRow name="Add a topic" go={addTopic} />}
          {!!plan.topics.length && <SheetRow name="Write one now" go={now} />}
        </>
      )}
      {!!note && <SheetRow name={note} />}
    </Sheet>
  );
}
