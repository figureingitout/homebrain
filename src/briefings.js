// Small helpers for the daily briefing. No React in here, so they can be tested on their own.
export function parseTime(text) {
  const m = /^\s*(\d{1,2})(?::?([0-5]\d))?\s*(a|p)?\.?m?\.?\s*$/i.exec(text || '');
  if (!m) return '';
  let h = Number(m[1]);
  if (m[3]) {
    if (h < 1 || h > 12) return '';
    h = (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0);
  }
  return h > 23 ? '' : String(h).padStart(2, '0') + ':' + (m[2] || '00');
}

export function showTime(time) {
  const [h, m] = time.split(':').map(Number);
  return (h % 12 || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM');
}

// Turns a briefing from the PC into a chat, so you can ask about it.
export function briefingChat(b) {
  const day = new Date(b.at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return {
    entry: { id: b.id, title: 'Briefing, ' + day, at: b.at },
    messages: [
      { id: b.id + '-q', role: 'user', content: 'My briefing for ' + day },
      { id: b.id + '-a', role: 'assistant', content: b.content, model: b.model, sources: b.sources?.length ? b.sources : undefined, searchError: b.searchError },
    ],
  };
}
