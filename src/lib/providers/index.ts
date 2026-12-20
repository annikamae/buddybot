// Multi-provider registry. Provider order: LLM_PROVIDER_ORDER (comma list, default groq,freellm).
// Order defines fallback priority (first = primary, subsequent = fallbacks).
import 'server-only';
import { GroqProvider } from './groq-provider';
import { FreeLLMProvider } from './freellm-provider';
import { ChatProvider, ModelInfo, ChatMessage, ChatCompletionChunk } from './types';
import { orderProviders, streamWithProviders, StreamOptions } from './router';
import { isChatEligible } from '@/lib/model-policy';

const providers: ChatProvider[] = [
  new GroqProvider(),
  new FreeLLMProvider(),
];

export function getProviders(): ChatProvider[] {
  return orderProviders(providers.filter((p) => p.isAvailable()), process.env.LLM_PROVIDER_ORDER);
}

export async function getAllModels(): Promise<ModelInfo[]> {
  const available = getProviders();
  const allModels: ModelInfo[] = [];
  for (const provider of available) {
    try {
      const models = await provider.listModels();
      allModels.push(...models);
    } catch (error) {
      console.error(
        `[${provider.name}] Model discovery failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }
  // Deduplicate by model ID, keeping first occurrence (higher priority provider)
  const seen = new Set<string>();
  return allModels.filter((m) => {
    if (!isChatEligible(m.id) || seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });
}

export async function getAllAvailableModels(): Promise<{id: string, provider: string, supportsVision?: boolean}[]> {
  const models = await getAllModels();
  return models.map(({ id, provider, supportsVision }) => ({ id, provider, supportsVision }));
}



export function streamChatWithFallback(messages: ChatMessage[], requestedModel: string, options?: StreamOptions) {
  return streamWithProviders(getProviders(), messages, requestedModel, options);
}

