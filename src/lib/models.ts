// Client-safe model constants. No server secrets, no SDK imports —
// safe to import from any client component.
export const GROQ_MODELS = [
  'llama-3.3-70b-versatile',
  'llama-3.1-70b-versatile',
  'llama3-70b-8192',
  'llama-3.1-8b-instant',
  'mixtral-8x7b-32768',
  'gemma2-9b-it',
] as const;

export type GroqModel = (typeof GROQ_MODELS)[number];

export const VISION_MODELS = [
  'llama-3.2-11b-vision-preview',
  'llama-3.2-90b-vision-preview',
] as const;

export type VisionModel = (typeof VISION_MODELS)[number];

// FreeLLM models (OpenAI-compatible API via FreeLLM gateway)
export const FREE_LLM_MODELS = [
  'free-fast',
  'free-strong',
  'free-reasoning',
  'gpt-4o-mini',
  'gpt-4o',
  'claude-3-haiku',
  'llama-3.3-70b-versatile',
] as const;

export type FreeLLMModel = (typeof FREE_LLM_MODELS)[number];

// All known models for client-side dropdowns (deduplicated)
export const ALL_KNOWN_MODELS = [
  ...GROQ_MODELS,
  ...VISION_MODELS,
  ...FREE_LLM_MODELS,
] as const;

export type KnownModel = (typeof ALL_KNOWN_MODELS)[number];
