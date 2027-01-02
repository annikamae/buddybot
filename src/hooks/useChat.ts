'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { Message, ImageData, TextAttachment } from '@/types';
import { HISTORY_STORAGE_KEY, loadHistory, mergeHistory, parseHistory, saveHistory } from '@/lib/chat-history';

interface UseChatOptions {
  onError?: (error: string) => void;
}

interface StreamEvent {
  content?: string;
  error?: string;
  done?: boolean;
  toolResults?: string[];
  meta?: { provider: string; model: string; notices: string[] };
}

function describeMeta(meta: StreamEvent['meta']): string {
  if (!meta) return '';
  return [`via ${meta.provider}/${meta.model}`, ...meta.notices].join(' · ');
}

// Joins the `data:` lines of one server-sent event and parses them.
function parseEvent(rawEvent: string): StreamEvent | null {
  const data = rawEvent
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n');
  if (!data) return null;
  try {
    return JSON.parse(data);
  } catch (e) {
    console.error('Error parsing SSE chunk:', e);
    return null;
  }
}

export function useChat(options: UseChatOptions = {}) {
  // Safe to read storage here: nothing that shows messages renders until sign-in
  // is confirmed, so the server and first client render still match.
  const [messages, setMessages] = useState<Message[]>(loadHistory);
  const [isLoading, setIsLoading] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isLoading) saveHistory(messages);
  }, [messages, isLoading]);

  const sendMessage = useCallback(
    async (
      content: string,
      images: ImageData[] = [],
      model: string,
      visionModel: string,
      useKnowledgeBase: boolean,
      githubUrl: string,
      websiteUrl: string,
      files: TextAttachment[] = []
    ) => {
      if (abortControllerRef.current) return; // one request at a time

      const userMessage: Message = {
        id: crypto.randomUUID(),
        role: 'user',
        content,
        images,
        files,
        timestamp: Date.now(),
      };

      const assistantId = crypto.randomUUID();
      const assistantPlaceholder: Message = {
        id: assistantId,
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
      };
      const updateAssistant = (patch: Partial<Message>) =>
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, ...patch } : m)));

      setMessages((prev) => [...prev, userMessage, assistantPlaceholder]);
      setIsLoading(true);
      setIsThinking(true);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            // The server only uses the newest message's images; re-sending older
            // ones would push long chats past the request size limit.
            messages: [...messages.filter((m) => !m.isError && m.content.trim()), userMessage].map((m) => ({
              role: m.role,
              content: m.content,
              images: m === userMessage ? m.images : undefined,
              files: m.files,
            })),
            model,
            visionModel,
            useKnowledgeBase,
            githubUrl,
            websiteUrl,
          }),
          credentials: 'include',
          signal: controller.signal,
        });

        if (!response.ok) {
          const err = await response.json().catch(() => ({ error: `HTTP ${response.status}` }));
          throw new Error(
            response.status === 401
              ? 'Your session has expired. Reload the page and sign in again.'
              : err.error || `HTTP error! status: ${response.status}`
          );
        }

        const reader = response.body?.getReader();
        if (!reader) throw new Error('Response body is null');

        const decoder = new TextDecoder();
        let assistantContent = '';
        let buffer = '';

        const handleEvent = (rawEvent: string) => {
          const data = parseEvent(rawEvent);
          if (!data) return;

          if (data.error) {
            setIsThinking(false);
            options.onError?.(data.error);
            assistantContent = assistantContent
              ? `${assistantContent}\n\nError: ${data.error}`
              : `Error: ${data.error}`;
            updateAssistant({ content: assistantContent, isError: true });
          }

          if (data.content) {
            setIsThinking(false);
            assistantContent += data.content;
            updateAssistant({ content: assistantContent });
          }

          if (data.done) {
            const display = [...(data.toolResults ?? []), describeMeta(data.meta)].filter(Boolean).join(' · ');
            if (display) updateAssistant({ display });
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split(/\n\n+/);
          buffer = events.pop() || '';
          events.forEach(handleEvent);
        }
        handleEvent(buffer);

        if (!assistantContent) {
          updateAssistant({ content: 'Error: The model returned an empty response. Try again or pick another model.', isError: true });
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          // Stopped before anything arrived: drop the empty placeholder.
          setMessages((prev) => prev.filter((m) => m.id !== assistantId || m.content));
        } else {
          const message = error instanceof Error ? error.message : 'Unknown error';
          options.onError?.(message);
          updateAssistant({ content: `Error: ${message}`, isError: true });
        }
      } finally {
        // A newer request may already own the loading state.
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          setIsLoading(false);
          setIsThinking(false);
        }
      }
    },
    [messages, options]
  );

  const stopGeneration = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsLoading(false);
    setIsThinking(false);
  }, []);

  const clearMessages = useCallback(() => {
    stopGeneration();
    setMessages([]);
  }, [stopGeneration]);

  // Keep other open tabs in step so they don't overwrite each other's messages.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== HISTORY_STORAGE_KEY) return;
      if (e.newValue === null) clearMessages(); // New chat or sign-out elsewhere
      else setMessages((prev) => mergeHistory(prev, parseHistory(e.newValue)));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [clearMessages]);

  return {
    messages,
    isLoading,
    isThinking,
    sendMessage,
    stopGeneration,
    clearMessages,
  };
}
