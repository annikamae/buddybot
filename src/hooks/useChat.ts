'use client';

import { useState, useCallback, useRef } from 'react';
import { Message, ImageData } from '@/types';

interface UseChatOptions {
  onError?: (error: string) => void;
}

export function useChat(options: UseChatOptions = {}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const sendMessage = useCallback(
    async (
      content: string,
      images: ImageData[] = [],
      model: string,
      visionModel: string,
      useKnowledgeBase: boolean,
      githubUrl: string,
      websiteUrl: string
    ) => {
      if (isLoading) return;

      const userMessage: Message = {
        id: crypto.randomUUID(),
        role: 'user',
        content,
        images,
        timestamp: Date.now(),
      };

      const assistantId = crypto.randomUUID();
      const assistantPlaceholder: Message = {
        id: assistantId,
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
      };

      setMessages((prev) => [...prev, userMessage, assistantPlaceholder]);
      setIsLoading(true);
      setIsThinking(true);

      abortControllerRef.current = new AbortController();

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: [...messages, userMessage].map(m => ({
              role: m.role,
              content: m.content,
              images: m.images
            })),
            model,
            visionModel,
            useKnowledgeBase,
            githubUrl,
            websiteUrl,
          }),
          credentials: 'include',
          signal: abortControllerRef.current.signal,
        });

        if (!response.ok) {
          const err = await response.json().catch(() => ({ error: `HTTP ${response.status}` }));
          throw new Error(err.error || `HTTP error! status: ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) throw new Error('Response body is null');

        const decoder = new TextDecoder();
        let assistantContent = '';
        let buffer = '';

        // Parse SSE events robustly: split on double-newline boundaries,
        // then handle each complete event (multiple `data:` lines, `event:`, `id:`, etc.).
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          // Split into complete SSE events separated by blank lines
          const events = buffer.split(/\n\n+/);
          buffer = events.pop() || '';

          for (const rawEvent of events) {
            const lines = rawEvent.split('\n').filter((l) => l.trim());
            let dataStr = '';
            let eventType = '';

            for (const line of lines) {
              if (line.startsWith('data: ')) {
                dataStr += (dataStr ? '\n' : '') + line.slice(6);
              } else if (line.startsWith('event: ')) {
                eventType = line.slice(7);
              } else if (line === 'data:') {
                dataStr += (dataStr ? '\n' : '') + '';
              }
            }

            if (!dataStr) continue;

            try {
              const data = JSON.parse(dataStr);

              if (data.error) {
                setIsThinking(false);
                options.onError?.(data.error);
                assistantContent = assistantContent
                  ? `${assistantContent}\n\nError: ${data.error}`
                  : `Error: ${data.error}`;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId
                      ? { ...m, content: assistantContent }
                      : m
                  )
                );
              }

              if (data.content) {
                setIsThinking(false);
                assistantContent += data.content;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId
                      ? { ...m, content: assistantContent }
                      : m
                  )
                );
              }

              if (data.done) {
                if (data.toolResults && data.toolResults.length > 0) {
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantId
                        ? { ...m, display: data.toolResults.join(', ') }
                        : m
                    )
                  );
                }
              }
            } catch (e) {
              console.error('Error parsing SSE chunk:', e);
            }
          }
        }

        // Process any remaining data in buffer
        if (buffer.trim()) {
          const lines = buffer.split('\n').filter((l) => l.trim());
          let dataStr = '';
          for (const line of lines) {
            if (line.startsWith('data: ')) {
              dataStr += (dataStr ? '\n' : '') + line.slice(6);
            } else if (line === 'data:') {
              dataStr += (dataStr ? '\n' : '') + '';
            }
          }
          if (dataStr) {
            try {
              const data = JSON.parse(dataStr);
              if (data.error) {
                setIsThinking(false);
                options.onError?.(data.error);
                assistantContent = assistantContent
                  ? `${assistantContent}\n\nError: ${data.error}`
                  : `Error: ${data.error}`;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId
                      ? { ...m, content: assistantContent }
                      : m
                  )
                );
              }
              if (data.content) {
                setIsThinking(false);
                assistantContent += data.content;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId
                      ? { ...m, content: assistantContent }
                      : m
                  )
                );
              }
              if (data.done) {
                if (data.toolResults && data.toolResults.length > 0) {
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantId
                        ? { ...m, display: data.toolResults.join(', ') }
                        : m
                    )
                  );
                }
              }
            } catch (e) {
              console.error('Error parsing SSE chunk:', e);
            }
          }
        }
      } catch (error) {
        if (error instanceof Error && error.name !== 'AbortError') {
          options.onError?.(error.message);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: `Error: ${error.message}` }
                : m
            )
          );
        } else if (error instanceof Error && error.name === 'AbortError') {
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.id === assistantId && !last.content) {
              return prev.slice(0, -1);
            }
            return prev;
          });
        }
      } finally {
        setIsLoading(false);
        setIsThinking(false);
        abortControllerRef.current = null;
      }
    },
    [messages, isLoading, options]
  );

  const stopGeneration = useCallback(() => {
    abortControllerRef.current?.abort();
    setIsLoading(false);
    setIsThinking(false);
  }, []);

  const clearMessages = useCallback(() => {
    setMessages([]);
  }, []);

  return {
    messages,
    isLoading,
    isThinking,
    sendMessage,
    stopGeneration,
    clearMessages,
    setMessages,
  };
}
