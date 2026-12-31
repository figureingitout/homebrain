// Builds what goes to the model: house rules, the project, the assistant, then the files.
import { NUM_CTX, fileContext } from './filecontext.js';

const label = (m) => (m.files || []).map((f) => `[Attached: ${f.name}]`).join('\n');

// `messages` are the app's own messages, newest last. Returns { messages, options, partial } for answer().
export function buildPrompt({ rules = '', assistant, project, messages }) {
  const kept = messages.filter((m) => !m.error && !(m.role === 'assistant' && !m.content));
  const files = [...((project && project.files) || []), ...kept.flatMap((m) => m.files || [])];
  // A follow-up such as "and the second one?" only makes sense next to the question before it.
  const asked = kept.filter((m) => m.role === 'user').slice(-2).map((m) => m.content).join('\n');
  const context = fileContext(files, asked, rules + kept.map((m) => m.content).join('\n'));
  const system = [
    rules.trim(),
    project && project.instructions && `This chat is part of the project "${project.name}".\n${project.instructions.trim()}`,
    assistant && assistant.instructions && assistant.instructions.trim(),
    context.text,
  ].filter(Boolean).join('\n\n');
  const out = system ? [{ role: 'system', content: system }] : [];
  for (const m of kept) {
    const attached = label(m);
    out.push({
      role: m.role,
      content: attached ? attached + '\n' + (m.content || 'Tell me what this is, in a few lines.') : m.content,
      ...(m.image ? { images: [m.image] } : {}),
    });
  }
  return { messages: out, options: files.length ? { num_ctx: NUM_CTX } : undefined, partial: context.partial };
}
