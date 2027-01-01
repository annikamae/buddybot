// Strict character budgets for prompts so a single huge turn (or a stored error
// blob) cannot push later requests past a provider's context limit.

export const BUDGET = {
  normal: { total: 24000, system: 14000, message: 4000 },
  aggressive: { total: 7000, system: 3000, message: 1200 },
} as const;

export type BudgetLevel = keyof typeof BUDGET;

export interface BudgetMessage {
  role: string;
  content: string | Array<{ type: string; text?: string; image_url?: unknown }>;
}

const ERROR_PREFIX = /^\s*(error:|no configured llm provider|requested model)/i;

export function isErrorBlob(text: string): boolean {
  return ERROR_PREFIX.test(text) || /HTTP \d{3}\)?:[\s\S]*invalid_request_error/i.test(text);
}

export function capText(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = Math.floor(max * 0.7);
  const tail = max - head;
  return `${text.slice(0, head)}\n…[truncated ${text.length - max} chars]…\n${text.slice(text.length - tail)}`;
}

function textOf(content: BudgetMessage['content']): string {
  if (typeof content === 'string') return content;
  return content.map((p) => p.text ?? '').join('\n');
}

function normalize(m: BudgetMessage, cap: number, keepImages: boolean): BudgetMessage | null {
  const text = textOf(m.content);
  if (m.role === 'assistant' && isErrorBlob(text)) return null;
  if (!text.trim() && typeof m.content === 'string') return null;
  if (typeof m.content === 'string') return { role: m.role, content: capText(m.content, cap) };
  const parts = m.content
    .filter((p) => p.type === 'text' || keepImages)
    .map((p) => (p.type === 'text' ? { ...p, text: capText(p.text ?? '', cap) } : p));
  return { role: m.role, content: parts.length ? parts : capText(text, cap) };
}

// Drops stored error replies, caps every message, and keeps the newest turns
// that fit. The system prompt and latest user message are always kept.
export function budgetMessages<T extends BudgetMessage>(messages: T[], level: BudgetLevel = 'normal'): T[] {
  const b = BUDGET[level];
  const system = messages.filter((m) => m.role === 'system');
  const rest = messages.filter((m) => m.role !== 'system');
  const lastUserIdx = rest.map((m) => m.role).lastIndexOf('user');

  const sys = system
    .map((m) => normalize(m, b.system, false))
    .filter((m): m is BudgetMessage => m !== null);
  let used = sys.reduce((n, m) => n + textOf(m.content).length, 0);

  // The latest message (which carries attached files) may use whatever the
  // system prompt left over, so the two together never exceed their budgets.
  const latestCap = Math.max(b.message, b.system + b.message - used);

  const kept: BudgetMessage[] = [];
  for (let i = rest.length - 1; i >= 0; i--) {
    // Images are only retained on the latest user turn.
    const m = normalize(rest[i], i === lastUserIdx ? latestCap : b.message, i === lastUserIdx && level === 'normal');
    if (!m) continue;
    const size = textOf(m.content).length;
    if (i !== lastUserIdx && used + size > b.total) break;
    used += size;
    kept.unshift(m);
  }
  return [...sys, ...kept] as T[];
}

export function isLengthError(status: number, message: string): boolean {
  if (status === 413) return true;
  return (
    (status === 400 || status === 0 || status === 422) &&
    /reduce the length|too long|too large|context[_ ]length|maximum context|max(imum)? tokens|token limit|request too large/i.test(
      message
    )
  );
}
