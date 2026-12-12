// SERVER-ONLY. Never import this from a client component.
// Lazily constructs the Groq client so importing this module never
// throws during build/prerender when the env var is absent.
import 'server-only';
import Groq from 'groq-sdk';
import { GROQ_MODELS } from '@/lib/models';

export { GROQ_MODELS };
export type { GroqModel } from '@/lib/models';

let client: Groq | null = null;

export function getGroqClient(): Groq {
  if (client) return client;
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not set in environment variables');
  }
  client = new Groq({ apiKey });
  return client;
}

export async function discoverGroqModels(): Promise<string[]> {
  try {
    const models = await getGroqClient().models.list();
    return models.data
      .filter((m) => m.id.includes('llama'))
      .map((m) => m.id)
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  } catch {
    return [...GROQ_MODELS];
  }
}
