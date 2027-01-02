// Keeps the current conversation in this browser only. Images are left out:
// a few of them would fill the ~5MB localStorage quota.
import { Message } from '@/types';

export const HISTORY_STORAGE_KEY = 'buddy-chat-history';
const MAX_STORED_MESSAGES = 60;

export function parseHistory(raw: string | null): Message[] {
  try {
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (m) =>
        m &&
        typeof m.id === 'string' &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        typeof m.timestamp === 'number'
    );
  } catch {
    return [];
  }
}

export function serializeHistory(messages: Message[]): string {
  return JSON.stringify(
    messages
      .filter((m) => m.content)
      .slice(-MAX_STORED_MESSAGES)
      .map((m) => ({ ...m, images: undefined }))
  );
}

export function loadHistory(): Message[] {
  if (typeof window === 'undefined') return [];
  try {
    return parseHistory(localStorage.getItem(HISTORY_STORAGE_KEY));
  } catch {
    return [];
  }
}

// Adds messages saved by another tab. Returns `current` itself when there is
// nothing new, so tabs can't keep triggering each other.
export function mergeHistory(current: Message[], saved: Message[]): Message[] {
  const known = new Set(current.map((m) => m.id));
  const added = saved.filter((m) => !known.has(m.id));
  if (added.length === 0) return current;
  return [...current, ...added].sort((a, b) => a.timestamp - b.timestamp);
}

export function saveHistory(messages: Message[]): void {
  try {
    if (messages.length === 0) localStorage.removeItem(HISTORY_STORAGE_KEY);
    else localStorage.setItem(HISTORY_STORAGE_KEY, serializeHistory(messages));
  } catch {
    // storage full or unavailable; the chat still works for this session
  }
}
