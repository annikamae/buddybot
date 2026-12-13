// Multi-provider registry with automatic fallback for model_not_found and rate-limit failures.
// Order defines fallback priority (first = primary, subsequent = fallbacks).
import 'server-only';
import { GroqProvider } from './groq-provider';
import { FreeLLMProvider } from './freellm-provider';
import { ChatProvider, ModelInfo, ChatMessage, ChatCompletionChunk } from './types';

const providers: ChatProvider[] = [
  new GroqProvider(),
  new FreeLLMProvider(),
];

export function getProviders(): ChatProvider[] {
  return providers.filter((p) => p.isAvailable());
}

export async function getAllModels(): Promise<ModelInfo[]> {
  const available = getProviders();
  const allModels: ModelInfo[] = [];
  for (const provider of available) {
    try {
      const models = await provider.listModels();
      allModels.push(...models);
    } catch {
      // Provider failed to list models, skip
    }
  }
  // Deduplicate by model ID, keeping first occurrence (higher priority provider)
  const seen = new Set<string>();
  return allModels.filter((m) => {
    if (seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });
}

export async function getAllAvailableModels(): Promise<{id: string, provider: string}[]> {
  const models = await getAllModels();
  return models.map(m => ({ id: m.id, provider: m.provider }));
}

export function findProviderForModel(model: string): ChatProvider | null {
  for (const provider of providers) {
    if (!provider.isAvailable()) continue;
    const modelInfo = provider.models.find((m) => m.id === model);
    if (modelInfo) return provider;
  }
  // If not in static list, try to match by provider name in model ID or just return first available
  for (const provider of providers) {
    if (!provider.isAvailable()) continue;
    if (model.toLowerCase().includes(provider.name)) return provider;
  }
  return getProviders()[0] || null;
}

export async function* streamChatWithFallback(
  messages: ChatMessage[],
  requestedModel: string,
  options?: { temperature?: number; maxTokens?: number }
): AsyncIterable<ChatCompletionChunk> {
  const available = getProviders();
  if (available.length === 0) {
    yield { content: '', done: true, error: 'No LLM providers configured. Set GROQ_API_KEY or FREELLM_API_KEY/FREELLM_BASE_URL.' };
    return;
  }

  // Try to find the provider that has the requested model
  let provider = findProviderForModel(requestedModel);

  // If not found in any static list, try the first available provider
  if (!provider && available.length > 0) {
    provider = available[0];
  }

  // Build fallback chain: preferred provider first, then others
  const fallbackChain: ChatProvider[] = provider
    ? [provider, ...available.filter((p) => p !== provider)]
    : available;

  let lastError: Error | null = null;

  for (const p of fallbackChain) {
    try {
      yield* p.streamChat(messages, requestedModel, options);
      return; // Success - don't fall through
    } catch (error: any) {
      lastError = error;
      const status = error.status || 0;
      const errorMsg = error.message || String(error);

      // Determine if we should fall back
      const isModelNotFound = status === 404 || /model_not_found|does not exist|not found/i.test(errorMsg);
      const isRateLimited = status === 429 || /rate.?limit|too many requests/i.test(errorMsg);
      const isProviderUnavailable = status >= 500 || /unavailable|timeout|connection/i.test(errorMsg);

      if (isModelNotFound || isRateLimited || isProviderUnavailable) {
        console.warn(`[${p.name}] ${errorMsg} — falling back to next provider`);
        continue; // Try next provider
      }

      // Non-retryable error (auth, bad request, etc.) - propagate
      yield { content: '', done: true, error: `${p.name}: ${errorMsg}` };
      return;
    }
  }

  // All providers exhausted
  yield { content: '', done: true, error: `All providers failed. Last error: ${lastError?.message || 'Unknown error'}` };
}
