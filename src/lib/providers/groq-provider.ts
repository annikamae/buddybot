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
      return discovered.data
        .filter((m) => !/(whisper|audio|speech|embedding|moderation|guard|rerank|transcri)/i.test(m.id))
        .map((m) => ({
          id: m.id,
          provider: 'groq',
          supportsVision: VISION_MODELS.includes(m.id as (typeof VISION_MODELS)[number]) ||
            /(vision|scout|maverick)/i.test(m.id),
        }))
        .sort((a, b) => a.id.localeCompare(b.id, undefined, { sensitivity: 'base' }));
    } catch (error) {
      console.warn(
        `[${this.name}] Model discovery failed; using the static model list: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      return this.models;
    }
  }

  async *streamChat(
    messages: ChatMessage[],
    model: string,
    options?: { temperature?: number; maxTokens?: number; requiresVision?: boolean }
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
