// Client-safe model policy: which model IDs may serve chat / vision / repo-review
// traffic, how to rank them, and how to migrate stale persisted selections.
// No server secrets or SDK imports.

export const DEFAULT_CHAT_MODEL = 'llama-3.3-70b-versatile';
export const DEFAULT_VISION_MODEL = 'llama-3.2-11b-vision-preview';
export const MODEL_STORAGE_KEY = 'buddy-model-selection';

// Models that cannot reliably serve chat/review prompts: tiny context windows
// (allam-2-7b rejects anything beyond ~4k tokens) or non-chat modalities.
const BLOCKED_MODEL_PATTERNS: RegExp[] = [
  /allam/i,
  /whisper|transcri|speech|tts|playai|orpheus|audio/i,
  /embed|moderation|guard|rerank|safeguard/i,
];

// Best-first preference used whenever the requested model is unavailable.
const PREFERRED_CHAT_MODELS: RegExp[] = [
  /^llama-3\.3-70b/i,
  /^auto$/i, // FreeLLM gateway's own router: picks a model that works right now
  /gpt-oss-120b/i,
  /qwen.*(32b|27b|3\.\d)/i,
  /^llama-3\.1-70b/i,
  /gemini/i,
  /^free-strong$/i,
  /^free-fast$/i,
  /gpt-oss-20b/i,
  /^llama-3\.1-8b/i,
  /^gemma/i,
];

export interface PolicyModel {
  id: string;
  supportsVision?: boolean;
}

function extraBlocked(): string[] {
  const raw = typeof process !== 'undefined' ? process.env?.LLM_BLOCKED_MODELS : undefined;
  return raw ? raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean) : [];
}

export function isChatEligible(id: string | null | undefined): id is string {
  if (!id || typeof id !== 'string') return false;
  if (BLOCKED_MODEL_PATTERNS.some((p) => p.test(id))) return false;
  return !extraBlocked().includes(id.toLowerCase());
}

function rank(id: string): number {
  const idx = PREFERRED_CHAT_MODELS.findIndex((p) => p.test(id));
  return idx === -1 ? PREFERRED_CHAT_MODELS.length : idx;
}

// Eligible models, best first. Stable for equal rank (alphabetical).
export function rankChatModels<T extends PolicyModel>(models: T[], requiresVision = false): T[] {
  return models
    .filter((m) => isChatEligible(m.id) && (!requiresVision || m.supportsVision === true))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
}

// Returns `id` if it is eligible (and, when `available` is given, present),
// otherwise the best available model, otherwise the default.
export function sanitizeModelId(
  id: string | null | undefined,
  available?: PolicyModel[],
  opts: { vision?: boolean } = {}
): string {
  const fallback = opts.vision ? DEFAULT_VISION_MODEL : DEFAULT_CHAT_MODEL;
  const ranked = available ? rankChatModels(available, opts.vision) : null;
  if (isChatEligible(id) && (!ranked || ranked.some((m) => m.id === id))) return id;
  if (ranked && ranked.length > 0) {
    return ranked.find((m) => m.id === fallback)?.id ?? ranked[0].id;
  }
  return fallback;
}

export interface ModelSelection {
  model: string;
  visionModel: string;
}

// Parses persisted JSON and drops anything blocked/stale.
export function migrateStoredSelection(raw: string | null): ModelSelection {
  let parsed: Partial<ModelSelection> = {};
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    parsed = {};
  }
  return {
    model: sanitizeModelId(parsed?.model),
    visionModel: sanitizeModelId(parsed?.visionModel, undefined, { vision: true }),
  };
}
