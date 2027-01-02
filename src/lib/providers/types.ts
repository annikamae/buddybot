// Provider abstraction for chat completion streaming.
// Supports multiple LLM providers (Groq native, FreeLLM OpenAI-compatible)
// with automatic fallback for model_not_found and rate-limit failures.

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ContentPart[];
  // Attached text files. budgetMessages() folds them into `content`, so
  // providers never see this field.
  files?: AttachedFile[];
}

export interface AttachedFile {
  name: string;
  text: string;
}

export interface ContentPart {
  type: 'text' | 'image_url';
  text?: string;
  image_url?: { url: string };
}

export interface ChatCompletionChunk {
  content: string;
  done?: boolean;
  error?: string;
  // Which provider/model served the request, plus any fallback/truncation notices.
  meta?: { provider: string; model: string; notices: string[] };
}

export interface ProviderConfig {
  name: string;
  baseUrl?: string;
  apiKey?: string;
  models: string[];
  isAvailable: boolean;
}

export interface ModelInfo {
  id: string;
  provider: string;
  description?: string;
  supportsVision?: boolean;
}

export abstract class ChatProvider {
  abstract readonly name: string;
  abstract readonly models: ModelInfo[];
  abstract isAvailable(): boolean;
  abstract streamChat(
    messages: ChatMessage[],
    model: string,
    options?: { temperature?: number; maxTokens?: number; requiresVision?: boolean }
  ): AsyncIterable<ChatCompletionChunk>;

  async listModels(): Promise<ModelInfo[]> {
    return this.models;
  }
}
