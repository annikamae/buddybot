// SERVER-ONLY. Groq provider using groq-sdk.
import 'server-only';
import Groq from 'groq-sdk';
import { ChatProvider, ChatMessage, ChatCompletionChunk, ModelInfo } from './types';
import { GROQ_MODELS, VISION_MODELS } from '@/lib/models';

let client: Groq | null = null;

function getClient(): Groq {
  if (client) return client;
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not set in environment variables');
  }
  client = new Groq({ apiKey });
  return client;
}

export class GroqProvider extends ChatProvider {
  readonly name = 'groq';

  readonly models: ModelInfo[] = [
    ...GROQ_MODELS.map((id) => ({ id, provider: 'groq' })),
    ...VISION_MODELS.map((id) => ({ id, provider: 'groq', supportsVision: true })),
  ];

  isAvailable(): boolean {
    return !!process.env.GROQ_API_KEY;
  }

  override async listModels(): Promise<ModelInfo[]> {
    if (!this.isAvailable()) return this.models;
    try {
      const discovered = await getClient().models.list();
      const llamaModels = discovered.data
        .filter((m) => m.id.includes('llama') || m.id.includes('mixtral') || m.id.includes('gemma'))
        .map((m) => ({
          id: m.id,
          provider: 'groq',
          supportsVision: VISION_MODELS.includes(m.id as any),
        }))
        .sort((a, b) => a.id.localeCompare(b.id, undefined, { sensitivity: 'base' }));
      // Merge discovered with known — discovered first, unknowns deduped
      const seen = new Set<string>();
      const merged: ModelInfo[] = [];
      for (const m of [...llamaModels, ...this.models]) {
        if (!seen.has(m.id)) {
          seen.add(m.id);
          merged.push(m);
        }
      }
      return merged;
    } catch {
      return this.models;
    }
  }

  async *streamChat(
    messages: ChatMessage[],
    model: string,
    options?: { temperature?: number; maxTokens?: number }
  ): AsyncIterable<ChatCompletionChunk> {
    const stream = await getClient().chat.completions.create({
      model,
      messages: messages as any,
      temperature: options?.temperature ?? 0.2,
      max_tokens: options?.maxTokens,
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content || '';
      if (content) {
        yield { content };
      }
    }
    yield { content: '', done: true };
  }
}

export function getGroqClient(): Groq {
  return getClient();
}
