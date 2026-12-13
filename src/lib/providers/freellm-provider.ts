// SERVER-ONLY. FreeLLM provider using OpenAI-compatible API.
// FreeLLM follows OpenAI's /v1/chat/completions and /v1/models endpoints.
import 'server-only';
import { ChatProvider, ChatMessage, ChatCompletionChunk, ModelInfo } from './types';

let cachedModels: ModelInfo[] | null = null;
let modelsCacheTime = 0;
const MODELS_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function getBaseUrl(): string | null {
  return process.env.FREELLM_BASE_URL || null;
}

function getApiKey(): string | null {
  return process.env.FREELLM_API_KEY || null;
}

function isConfigured(): boolean {
  return !!getBaseUrl() && !!getApiKey();
}

async function fetchWithAuth(path: string, options: RequestInit = {}): Promise<Response> {
  const baseUrl = getBaseUrl();
  if (!baseUrl) throw new Error('FREELLM_BASE_URL not configured');
  const apiKey = getApiKey();
  if (!apiKey) throw new Error('FREELLM_API_KEY not configured');

  const url = `${baseUrl.replace(/\/$/, '')}${path}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      ...options.headers,
    },
  });
  return response;
}

export class FreeLLMProvider extends ChatProvider {
  readonly name = 'freellm';

  readonly models: ModelInfo[] = [
    { id: 'free-fast', provider: 'freellm', description: 'Fast routing (auto-selects best provider)' },
    { id: 'free-strong', provider: 'freellm', description: 'Strong routing (best quality)' },
    { id: 'free-reasoning', provider: 'freellm', description: 'Reasoning-optimized model' },
    { id: 'gpt-4o-mini', provider: 'freellm', description: 'OpenAI GPT-4o mini via FreeLLM' },
    { id: 'gpt-4o', provider: 'freellm', description: 'OpenAI GPT-4o via FreeLLM' },
    { id: 'claude-3-haiku', provider: 'freellm', description: 'Anthropic Claude 3 Haiku via FreeLLM' },
    { id: 'llama-3.3-70b-versatile', provider: 'freellm', description: 'Llama 3.3 70B via FreeLLM' },
  ];

  isAvailable(): boolean {
    return isConfigured();
  }

  override async listModels(): Promise<ModelInfo[]> {
    if (!this.isAvailable()) return this.models;

    // Return cached if fresh
    if (cachedModels && Date.now() - modelsCacheTime < MODELS_CACHE_TTL) {
      return cachedModels;
    }

    try {
      const response = await fetchWithAuth('/v1/models');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const discovered: ModelInfo[] = (data.data || [])
        .filter((m: any) => m.id && typeof m.id === 'string')
        .map((m: any) => ({
          id: m.id,
          provider: 'freellm',
          description: m.description || `FreeLLM model: ${m.id}`,
        }))
        .sort((a: ModelInfo, b: ModelInfo) => a.id.localeCompare(b.id, undefined, { sensitivity: 'base' }));

      // Merge discovered with known static list
      const seen = new Set<string>();
      const merged: ModelInfo[] = [];
      for (const m of [...discovered, ...this.models]) {
        if (!seen.has(m.id)) {
          seen.add(m.id);
          merged.push(m);
        }
      }
      cachedModels = merged;
      modelsCacheTime = Date.now();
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
    const response = await fetchWithAuth('/v1/chat/completions', {
      method: 'POST',
      body: JSON.stringify({
        model,
        messages: messages as any,
        temperature: options?.temperature ?? 0.2,
        max_tokens: options?.maxTokens,
        stream: true,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Unknown error');
      let errorData: any;
      try { errorData = JSON.parse(errorText); } catch { errorData = { message: errorText }; }
      const errorMsg = errorData?.error?.message || errorData?.message || `HTTP ${response.status}`;
      // Throw with structured info for fallback handling
      const error = new Error(errorMsg) as Error & { status?: number; provider?: string; model?: string };
      error.status = response.status;
      error.provider = 'freellm';
      error.model = model;
      throw error;
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error('Response body is null');

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const dataStr = line.slice(6).trim();
          if (dataStr === '[DONE]') continue;
          try {
            const data = JSON.parse(dataStr);
            const content = data.choices?.[0]?.delta?.content || '';
            if (content) {
              yield { content };
            }
          } catch {
            // Ignore parse errors for malformed chunks
          }
        }
      }
    }
    yield { content: '', done: true };
  }
}

export function clearFreeLLMModelCache(): void {
  cachedModels = null;
  modelsCacheTime = 0;
}
