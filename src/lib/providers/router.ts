// Provider fallback router. Kept free of 'server-only' so it can be unit tested.
import { ChatProvider, ChatMessage, ChatCompletionChunk, ModelInfo } from './types';
import { rankChatModels, isChatEligible } from '@/lib/model-policy';
import { budgetMessages, isLengthError, shortenedFiles } from '@/lib/context-budget';

export interface StreamOptions {
  temperature?: number;
  maxTokens?: number;
  requiresVision?: boolean;
}

const MAX_ATTEMPTS_PER_PROVIDER = 4;

export function orderProviders<T extends { name: string }>(providers: T[], order?: string): T[] {
  const names = (order || 'groq,freellm').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const idx = (p: T) => {
    const i = names.indexOf(p.name.toLowerCase());
    return i === -1 ? names.length : i;
  };
  return [...providers].sort((a, b) => idx(a) - idx(b));
}

function statusOf(error: unknown): number {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const s = (error as { status?: unknown }).status;
    if (typeof s === 'number') return s;
  }
  return 0;
}

// Keeps failure text short and free of raw JSON blobs.
function brief(message: string): string {
  const m = message.match(/"message"\s*:\s*"([^"]+)"/);
  const text = (m ? m[1] : message).replace(/\s+/g, ' ').trim();
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}

export async function* streamWithProviders(
  available: ChatProvider[],
  messages: ChatMessage[],
  requestedModel: string,
  options?: StreamOptions
): AsyncIterable<ChatCompletionChunk> {
  if (available.length === 0) {
    yield {
      content: '',
      done: true,
      error: 'No LLM provider is configured. Set GROQ_API_KEY, or set both FREELLM_BASE_URL and FREELLM_API_KEY.',
    };
    return;
  }

  const requiresVision = options?.requiresVision === true;
  const failures: string[] = [];
  const notices: string[] = [];

  if (!isChatEligible(requestedModel)) {
    notices.push(`Model "${requestedModel}" is not allowed for chat; using the best available model instead.`);
  }

  for (const provider of available) {
    let models: ModelInfo[];
    try {
      models = await provider.listModels();
    } catch {
      models = provider.models;
    }
    const ranked = rankChatModels(models, requiresVision);
    const wanted = ranked.find((m) => m.id === requestedModel);
    const candidates = (wanted ? [wanted, ...ranked.filter((m) => m !== wanted)] : ranked).slice(
      0,
      MAX_ATTEMPTS_PER_PROVIDER
    );

    if (candidates.length === 0) {
      failures.push(`${provider.name}: no ${requiresVision ? 'vision-capable ' : ''}chat models available`);
      continue;
    }

    let authFailed = false;
    for (const candidate of candidates) {
      let level: 'normal' | 'aggressive' = 'normal';
      let sentAggressive = false;

      for (;;) {
        const payload = budgetMessages(messages, level);
        const attemptNotices = [...notices];
        if (candidate.id !== requestedModel) {
          attemptNotices.push(`Fell back to ${provider.name}/${candidate.id} (requested "${requestedModel}").`);
        }
        const shortened = shortenedFiles(messages, payload);
        if (shortened.length > 0) {
          attemptNotices.push(`Only part of these files fit: ${shortened.join(', ')}. Attach fewer at a time for a full review.`);
        }
        if (sentAggressive) attemptNotices.push('Context was trimmed automatically to fit the model limit.');

        let produced = false;
        try {
          for await (const chunk of provider.streamChat(payload, candidate.id, options)) {
            if (chunk.content) produced = true;
            if (chunk.done) {
              yield { ...chunk, meta: { provider: provider.name, model: candidate.id, notices: attemptNotices } };
            } else {
              yield chunk;
            }
          }
          return;
        } catch (error) {
          const status = statusOf(error);
          const message = error instanceof Error ? error.message : String(error);
          console.error(`[${provider.name}] "${candidate.id}" failed${status ? ` (HTTP ${status})` : ''}: ${message}`);

          if (produced) {
            yield { content: '', done: true, error: `${provider.name}/${candidate.id} stopped mid-response: ${brief(message)}` };
            return;
          }

          if (isLengthError(status, message) && level === 'normal') {
            level = 'aggressive';
            sentAggressive = true;
            continue;
          }

          failures.push(`${provider.name}/${candidate.id}${status ? ` (HTTP ${status})` : ''}: ${brief(message)}`);
          authFailed = status === 401 || status === 403;
          break;
        }
      }
      if (authFailed) break; // credentials problem: skip the rest of this provider
    }
  }

  yield {
    content: '',
    done: true,
    error: failures.length
      ? `No configured LLM provider could complete this request.\n${failures.map((f) => `- ${f}`).join('\n')}`
      : 'No compatible models are available from the configured LLM providers.',
  };
}

