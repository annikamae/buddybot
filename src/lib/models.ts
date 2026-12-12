// Client-safe model constants. No server secrets, no SDK imports —
// safe to import from any client component.
export const GROQ_MODELS = [
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'llama-3.1-70b-versatile',
  'mixtral-8x7b-32768',
  'gemma2-9b-it',
] as const;

export type GroqModel = (typeof GROQ_MODELS)[number];

export const VISION_MODELS = [
  'llama-3.2-11b-vision-preview',
  'llama-3.2-90b-vision-preview',
] as const;

export type VisionModel = (typeof VISION_MODELS)[number];
