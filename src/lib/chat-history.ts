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

export function saveHistory(messages: Message[]): void {
  try {
    if (messages.length === 0) localStorage.removeItem(HISTORY_STORAGE_KEY);
    else localStorage.setItem(HISTORY_STORAGE_KEY, serializeHistory(messages));
  } catch {
    // storage full or unavailable; the chat still works for this session
  }
}
