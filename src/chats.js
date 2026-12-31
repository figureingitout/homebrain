// Sorting and searching saved chats. No React in here, so it can be tested on its own.
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Chats saved by the first version have no time of their own, but their id starts with one.
export const chatTime = (c) => c.at || parseInt(c.id.slice(0, 8), 36) || 0;

export function groupChats(chats, now = new Date()) {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysBack = (n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n).getTime();
  const groups = [['Pinned', []], ['Today', []], ['Yesterday', []], ['This week', []], ['Earlier', []]];
  for (const c of [...chats].sort((a, b) => chatTime(b) - chatTime(a))) {
    const t = chatTime(c);
    const i = c.pinned ? 0 : t >= midnight.getTime() ? 1 : t >= daysBack(1) ? 2 : t >= daysBack(6) ? 3 : 4;
    groups[i][1].push(c);
  }
  return groups.filter((g) => g[1].length).map(([label, items]) => ({ label, items }));
}

// texts holds the words of each chat by id, so search looks inside chats and not only at titles.
export function searchChats(chats, texts, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return chats.filter((c) => {
    const all = (c.title + '\n' + (texts[c.id] || '')).toLowerCase();
    return words.every((w) => all.includes(w));
  });
}

export const chatText = (messages) => messages.map((m) => m.content || '').join('\n');
