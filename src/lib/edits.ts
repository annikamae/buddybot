// Turns a model's reply into file changes, and decides which changes are allowed.
// No network or server imports, so all of it can be unit tested.
import { IGNORE_PATTERNS } from '@/lib/github';

export class ContributorError extends Error {}

export interface TreeEntry {
  path: string;
  mode: string;
  type: string;
  sha: string;
  size?: number;
}

export interface FileChange {
  path: string;
  before: string; // empty for a new file
  after: string;
  isNew: boolean;
}

interface Edit {
  path: string;
  search: string;
  replace: string;
}

export const MAX_CHANGED_FILES = 10;
export const MAX_FILE_CHARS = 200_000;

// Files that run with the repository's privileges, or that hold secrets.
const PROTECTED_PATHS = [
  /^\.github\/(workflows|actions)\//i,
  /(^|\/)\.git(\/|$|modules$|attributes$)/i,
  /^(\.github\/|docs\/)?CODEOWNERS$/i,
  /(^|\/)\.env(\..*)?$/i,
  /\.(pem|key|p12|pfx|keystore|jks)$/i,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)/i,
  /(^|\/)\.(npmrc|pypirc|netrc)$/i,
];

// Only formats that are certainly credentials; looser patterns would block normal code.
const CREDENTIALS =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY|\bgh[pousr]_[A-Za-z0-9]{36,}|\bgithub_pat_[A-Za-z0-9_]{50,}|\b[sr]k_live_[A-Za-z0-9]{20,}|\bAKIA[0-9A-Z]{16}\b|\bgsk_[A-Za-z0-9]{40,}|\bsk-ant-[A-Za-z0-9_-]{30,}/;

// Characters that make code look different from what it does ("Trojan Source").
const HIDDEN_CHARACTERS = /[\u202A-\u202E\u2066-\u2069\u200B\u2060]/;

export function isEditablePath(path: string): boolean {
  if (!path || path.length > 300 || /[\\:\x00-\x1f]/.test(path)) return false;
  if (path.split('/').some((part) => part === '' || part === '.' || part === '..')) return false;
  return ![...PROTECTED_PATHS, ...IGNORE_PATTERNS].some((re) => re.test(path));
}

export function editableEntries(tree: TreeEntry[]): TreeEntry[] {
  return tree.filter(
    (e) =>
      e.type === 'blob' &&
      (e.mode === '100644' || e.mode === '100755') && // not symlinks
      (e.size ?? 0) <= MAX_FILE_CHARS &&
      isEditablePath(e.path)
  );
}

export function parseReply(reply: string): { title: string; summary: string; edits: Edit[] } {
  const lines = reply.replace(/\r\n/g, '\n').split('\n');
  const edits: Edit[] = [];
  const summary: string[] = [];
  let title = '';
  let path = '';
  let state: 'text' | 'search' | 'replace' = 'text';
  let inSummary = false;
  let search: string[] = [];
  let replace: string[] = [];

  for (const line of lines) {
    if (state === 'search') {
      if (/^={7}\s*$/.test(line)) state = 'replace';
      else search.push(line);
    } else if (state === 'replace') {
      if (/^>{7} REPLACE\s*$/.test(line)) {
        edits.push({ path, search: search.join('\n'), replace: replace.join('\n') });
        state = 'text';
      } else replace.push(line);
    } else if (/^<{7} SEARCH\s*$/.test(line)) {
      if (!path) throw new ContributorError('The model did not say which file to change. Try again.');
      state = 'search';
      search = [];
      replace = [];
    } else if (line.startsWith('FILE:')) {
      path = line.slice(5).trim().replace(/^[`*]+|[`*]+$/g, '').trim();
      inSummary = false;
    } else if (line.startsWith('TITLE:')) {
      title = line.slice(6).trim();
    } else if (line.startsWith('SUMMARY:')) {
      inSummary = true;
      summary.push(line.slice(8).trim());
    } else if (inSummary) {
      summary.push(line);
    }
  }
  if (state !== 'text') throw new ContributorError('The model’s answer was cut off. Try a smaller change.');
  return { title, summary: summary.join('\n').trim(), edits };
}

// `files` holds the full text of every file the model was shown.
export function applyEdits(edits: Edit[], files: Map<string, string>, tree: TreeEntry[]): FileChange[] {
  const results = new Map<string, FileChange>();

  for (const { path, search, replace } of edits) {
    if (!isEditablePath(path)) throw new ContributorError(`BuddyBot is not allowed to change ${path || 'that file'}.`);
    if (replace.includes('[REDACTED]') && !search.includes('[REDACTED]')) {
      throw new ContributorError(`The change to ${path} would overwrite a value BuddyBot hides from the model.`);
    }

    const existing = results.get(path);
    const before = existing?.before ?? files.get(path);

    if (before === undefined) {
      if (tree.some((e) => e.path === path)) {
        throw new ContributorError(`The model tried to change ${path} without reading it. Name that file in your request and try again.`);
      }
      if (search.trim()) throw new ContributorError(`The model tried to edit ${path}, which does not exist.`);
      results.set(path, { path, before: '', after: replace.endsWith('\n') ? replace : `${replace}\n`, isNew: true });
      continue;
    }

    const current = existing?.after ?? before;
    // Match with plain newlines, then restore the file's own line endings.
    const isCrlf = current.includes('\r\n') && !/(^|[^\r])\n/.test(current);
    const text = isCrlf ? current.replace(/\r\n/g, '\n') : current;
    const at = search.trim() ? text.indexOf(search) : -1;
    if (at === -1) throw new ContributorError(`The model’s edit does not match the current text of ${path}. Try again.`);
    if (text.indexOf(search, at + 1) !== -1) {
      throw new ContributorError(`The model’s edit matches more than one place in ${path}. Try again with more detail.`);
    }
    const edited = text.slice(0, at) + replace + text.slice(at + search.length);
    results.set(path, {
      path,
      before,
      after: isCrlf ? edited.replace(/\n/g, '\r\n') : edited,
      isNew: existing?.isNew ?? false,
    });
  }

  return [...results.values()].filter((c) => c.isNew || c.after !== c.before);
}

// Runs on the proposal and again right before publishing, because the second
// request comes from the browser and can't be trusted to match the first.
export function checkChanges(changes: FileChange[], tree: TreeEntry[]): void {
  if (changes.length === 0) throw new ContributorError('The model did not change anything. Try describing the change in more detail.');
  if (changes.length > MAX_CHANGED_FILES) {
    throw new ContributorError(`The change touches more than ${MAX_CHANGED_FILES} files. Ask for a smaller one.`);
  }
  const editable = new Set(editableEntries(tree).map((e) => e.path));
  const seen = new Set<string>();

  for (const { path, before, after, isNew } of changes) {
    const key = path.toLowerCase();
    if (seen.has(key)) throw new ContributorError(`${path} is listed twice.`);
    seen.add(key);

    if (!isEditablePath(path)) throw new ContributorError(`BuddyBot is not allowed to change ${path}.`);
    if (isNew) {
      // A new file must not replace a file or folder, including on
      // case-insensitive systems such as Windows and macOS.
      const clash = tree.some((e) => {
        const other = e.path.toLowerCase();
        return other === key || other.startsWith(`${key}/`) || (e.type !== 'tree' && key.startsWith(`${other}/`));
      });
      if (clash) throw new ContributorError(`${path} clashes with something already in the repository.`);
    } else if (!editable.has(path)) {
      throw new ContributorError(`${path} can’t be edited by BuddyBot.`);
    }
    if (after.length > MAX_FILE_CHARS) throw new ContributorError(`${path} would become too large.`);
    if (!after.trim()) throw new ContributorError(`The change would empty ${path}.`);

    const oldLines = new Set(before.split(/\r?\n/));
    const added = after.split(/\r?\n/).filter((line) => !oldLines.has(line)).join('\n');
    if (CREDENTIALS.test(added)) throw new ContributorError(`The change to ${path} contains what looks like a credential.`);
    if (HIDDEN_CHARACTERS.test(added)) throw new ContributorError(`The change to ${path} contains hidden characters.`);
  }
}

function terms(task: string): string[] {
  return [...new Set(task.toLowerCase().split(/[^a-z0-9_]+/).filter((t) => t.length > 2))];
}

// The whole list when it fits; otherwise the paths most related to the task.
export function listPaths(paths: string[], task: string, maxChars: number): string {
  if (paths.join('\n').length <= maxChars) return paths.join('\n');
  const words = terms(task);
  const score = (p: string) => words.filter((w) => p.toLowerCase().includes(w)).length * 10 - p.split('/').length;
  const kept: string[] = [];
  let used = 0;
  for (const p of [...paths].sort((a, b) => score(b) - score(a))) {
    if (used + p.length + 1 > maxChars) break;
    kept.push(p);
    used += p.length + 1;
  }
  return kept.sort().join('\n');
}

// Whole file when it fits; otherwise its start plus the parts most related to the task.
export function excerpt(text: string, task: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const lines = text.split('\n');
  const words = terms(task);
  const chunks: Array<{ index: number; body: string; score: number }> = [];
  for (let i = 0; i < lines.length; i += 30) {
    const body = lines.slice(i, i + 30).join('\n');
    const lower = body.toLowerCase();
    chunks.push({ index: i / 30, body, score: i === 0 ? Infinity : words.filter((w) => lower.includes(w)).length });
  }
  const kept: typeof chunks = [];
  let used = 0;
  for (const c of [...chunks].sort((a, b) => b.score - a.score || a.index - b.index)) {
    if (used + c.body.length + 30 > maxChars) continue;
    kept.push(c);
    used += c.body.length + 30;
  }
  let previous = -1;
  const parts: string[] = [];
  for (const c of kept.sort((a, b) => a.index - b.index)) {
    if (c.index !== previous + 1) parts.push('[... lines left out ...]');
    parts.push(c.body);
    previous = c.index;
  }
  if (previous !== chunks.length - 1) parts.push('[... lines left out ...]');
  return parts.join('\n');
}
