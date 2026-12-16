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
    if (seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });
}

export async function getAllAvailableModels(): Promise<{id: string, provider: string, supportsVision?: boolean}[]> {
  const models = await getAllModels();
  return models.map(({ id, provider, supportsVision }) => ({ id, provider, supportsVision }));
}

export async function* streamChatWithFallback(
  messages: ChatMessage[],
  requestedModel: string,
  options?: { temperature?: number; maxTokens?: number; requiresVision?: boolean }
): AsyncIterable<ChatCompletionChunk> {
  const available = getProviders();
  if (available.length === 0) {
    yield {
      content: '',
      done: true,
      error: 'No LLM provider is configured. Set GROQ_API_KEY, or set both FREELLM_BASE_URL and FREELLM_API_KEY.',
    };
    return;
  }

  const modelsByProvider = new Map<ChatProvider, ModelInfo[]>();
  for (const provider of available) {
    try {
      modelsByProvider.set(provider, await provider.listModels());
    } catch (error) {
      console.error(
        `[${provider.name}] Unable to discover models: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      modelsByProvider.set(provider, provider.models);
    }
  }

  const supportsRequest = (model: ModelInfo) =>
    !options?.requiresVision || model.supportsVision === true;

  // Find the provider that hosts the requested model. If no provider has it,
  // surface a clear error instead of silently substituting another model.
  const providerForRequestedModel = available.find((provider) =>
    modelsByProvider.get(provider)?.some(
      (model) => model.id === requestedModel && supportsRequest(model)
    )
  );

  if (!providerForRequestedModel) {
    const allProviderErrors = available
      .map((provider) => {
      const models = modelsByProvider.get(provider) || provider.models;
      const compatible = models.filter(supportsRequest);
      return `${provider.name}: ${compatible.length ? compatible.map((m) => `"${m.id}"`).join(', ') : 'no compatible models'}`;
      })
      .join('; ');
    yield {
      content: '',
      done: true,
      error: `Requested model "${requestedModel}"${
        options?.requiresVision ? ' (vision-capable)' : ''
      } is not available from any configured provider. Available models: ${allProviderErrors}`,
    };
    return;
  }

  const fallbackChain = [providerForRequestedModel, ...available.filter((provider) => provider !== providerForRequestedModel)];
  const failures: string[] = [];

  for (const provider of fallbackChain) {
    const compatibleModels = (modelsByProvider.get(provider) || provider.models).filter(supportsRequest);
    const candidates = [
      ...compatibleModels.filter((model) => model.id === requestedModel),
      ...compatibleModels.filter((model) => model.id !== requestedModel),
    ];

    if (candidates.length === 0) {
      failures.push(
        options?.requiresVision
          ? `${provider.name}: no vision-capable models are available`
          : `${provider.name}: no models are available`
      );
      continue;
    }

    // Only fall back to a different model if the requested model is not on this provider
    if (!candidates.some((model) => model.id === requestedModel) && provider !== providerForRequestedModel) {
      console.warn(
        `[${provider.name}] Requested model "${requestedModel}" is unavailable on this provider; trying "${candidates[0].id}".`
      );
    }

    for (const candidate of candidates) {
      let producedContent = false;
      try {
        for await (const chunk of provider.streamChat(messages, candidate.id, options)) {
          if (chunk.content) producedContent = true;
          yield chunk;
        }
        return;
      } catch (error) {
        const status =
          typeof error === 'object' && error !== null && 'status' in error &&
          typeof error.status === 'number'
            ? error.status
            : 0;
        const errorMessage = error instanceof Error ? error.message : String(error);
        const detail = `${provider.name} (${candidate.id}${status ? `, HTTP ${status}` : ''}): ${errorMessage}`;
        failures.push(detail);
        console.error(`[${provider.name}] Model "${candidate.id}" failed${status ? ` (HTTP ${status})` : ''}: ${errorMessage}`);

        if (producedContent) {
          yield { content: '', done: true, error: detail };
          return;
        }

        const isModelNotFound =
          status === 404 || /model_not_found|does not exist|model.{0,20}not found/i.test(errorMessage);
        const isProviderUnavailable =
          status === 429 ||
          status >= 500 ||
          /unavailable|timeout|connection|fetch failed|ECONN|ENOTFOUND|network/i.test(errorMessage);

        if (isModelNotFound) continue;
        if (isProviderUnavailable) break;
        break;
      }
    }
  }

  yield {
    content: '',
    done: true,
    error: failures.length
      ? `No configured LLM provider could complete this request. ${failures.join('; ')}`
      : 'No compatible models are available from the configured LLM providers.',
  };
}
