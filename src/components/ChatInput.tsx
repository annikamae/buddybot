'use client';

import { useState, useRef, useCallback, FormEvent, ChangeEvent } from 'react';
import { ImageData } from '@/types';

interface ChatInputProps {
  onSend: (
    content: string,
    images: ImageData[],
    model: string,
    visionModel: string,
    useKnowledgeBase: boolean,
    githubUrl: string,
    websiteUrl: string
  ) => void;
  onStop: () => void;
  isLoading: boolean;
  isThinking: boolean;
  model: string;
  visionModel: string;
  useKnowledgeBase: boolean;
  githubUrl: string;
  websiteUrl: string;
  disabled?: boolean;
}

export function ChatInput({
  onSend,
  onStop,
  isLoading,
  isThinking,
  model,
  visionModel,
  useKnowledgeBase,
  githubUrl,
  websiteUrl,
  disabled,
}: ChatInputProps) {
  const [content, setContent] = useState('');
  const [images, setImages] = useState<ImageData[]>([]);
  const [showTools, setShowTools] = useState(false);
  const [githubUrlInput, setGithubUrlInput] = useState(githubUrl);
  const [websiteUrlInput, setWebsiteUrlInput] = useState(websiteUrl);
  const [useKnowledgeBaseInput, setUseKnowledgeBaseInput] = useState(useKnowledgeBase);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleFileChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const newImages: ImageData[] = [];

    for (const file of files) {
      if (file.type.startsWith('image/') && images.length + newImages.length < 3) {
        const reader = new FileReader();
        reader.onload = (event) => {
          const base64 = event.target?.result as string;
          newImages.push({
            name: file.name,
            mime: file.type,
            data: base64.split(',')[1] || '',
          });
          if (newImages.length === files.filter((f) => f.type.startsWith('image/')).length) {
            setImages((prev) => [...prev, ...newImages]);
          }
        };
        reader.readAsDataURL(file);
      }
    }
    e.target.value = '';
  }, [images.length]);

  const removeImage = useCallback((index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      if ((content.trim() || images.length > 0) && !isLoading) {
        onSend(content, images, model, visionModel, useKnowledgeBaseInput, githubUrlInput, websiteUrlInput);
        setContent('');
        setImages([]);
      }
    },
    [content, images, isLoading, onSend, model, visionModel, useKnowledgeBaseInput, githubUrlInput, websiteUrlInput]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSubmit(e);
      }
    },
    [handleSubmit]
  );

  const handleTextareaChange = useCallback((e: ChangeEvent<HTMLTextAreaElement>) => {
    setContent(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  }, []);

  if (isLoading && isThinking) {
    return (
      <div className="flex items-center gap-4 px-4 py-3 border-t border-border/60 glass-strong">
        <div className="flex items-center gap-3 flex-1">
          <div className="flex items-center gap-2 text-muted-foreground">
            <svg className="animate-spin h-5 w-5 text-primary" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
            </svg>
            <span>Buddy is thinking...</span>
          </div>
        </div>
        <button
          onClick={onStop}
          className="px-4 py-2 text-sm text-destructive hover:text-destructive/80 transition-colors"
        >
          Stop
        </button>
      </div>
    );
  }

  if (isLoading && !isThinking) {
    return (
      <div className="flex items-center gap-4 px-4 py-3 border-t border-border/60 glass-strong">
        <div className="flex items-center gap-3 flex-1">
          <div className="flex items-center gap-2 text-muted-foreground">
            <svg className="animate-pulse h-5 w-5 text-accent" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" />
            </svg>
            <span>Generating response...</span>
          </div>
        </div>
        <button
          onClick={onStop}
          className="px-4 py-2 text-sm text-destructive hover:text-destructive/80 transition-colors"
        >
          Stop
        </button>
      </div>
    );
  }

  return (
    <div className="border-t border-border/60 glass-strong">
      {/* Tool bar */}
      {showTools && (
        <div className="p-3 space-y-3 border-b border-border bg-muted/20">
          <div className="flex items-center gap-3 flex-wrap">
            <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={useKnowledgeBaseInput}
                onChange={(e) => setUseKnowledgeBaseInput(e.target.checked)}
                className="w-4 h-4 accent-primary rounded border-border"
              />
              Use Knowledge Base (OWASP)
            </label>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <label className="flex items-center gap-2 text-sm text-foreground w-full sm:w-auto">
              <span className="text-muted-foreground">GitHub:</span>
              <input
                type="url"
                value={githubUrlInput}
                onChange={(e) => setGithubUrlInput(e.target.value)}
                placeholder="https://github.com/owner/repo"
                className="flex-1 px-3 py-1.5 bg-card border border-border rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-transparent min-w-[200px]"
              />
            </label>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <label className="flex items-center gap-2 text-sm text-foreground w-full sm:w-auto">
              <span className="text-muted-foreground">Website:</span>
              <input
                type="url"
                value={websiteUrlInput}
                onChange={(e) => setWebsiteUrlInput(e.target.value)}
                placeholder="https://example.com"
                className="flex-1 px-3 py-1.5 bg-card border border-border rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-transparent min-w-[200px]"
              />
            </label>
          </div>
        </div>
      )}

      {/* Image previews */}
      {images.length > 0 && (
        <div className="flex gap-2 px-4 py-2 border-b border-border overflow-x-auto">
          {images.map((img, idx) => (
            <div key={idx} className="relative flex-shrink-0">
              <img
                src={`data:${img.mime};base64,${img.data}`}
                alt={img.name}
                className="w-16 h-16 object-cover rounded-lg"
              />
              <button
                onClick={() => removeImage(idx)}
                className="absolute -top-1 -right-1 w-5 h-5 bg-destructive/90 text-destructive-foreground rounded-full flex items-center justify-center text-xs hover:bg-destructive transition-colors"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Main input area */}
      <form onSubmit={handleSubmit} className="p-4">
        <div className="flex items-end gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={images.length >= 3 || disabled}
            className="p-2 text-muted-foreground hover:text-primary hover:bg-muted rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0"
            aria-label="Attach images"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </button>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/*"
            multiple
            className="hidden"
            disabled={images.length >= 3}
          />

          <button
            type="button"
            onClick={() => setShowTools(!showTools)}
            className={`p-2 rounded-lg transition-colors flex-shrink-0 ${
              showTools
                ? 'text-primary bg-primary/10'
                : 'text-muted-foreground hover:text-primary hover:bg-muted'
            }`}
            aria-label="Toggle tools"
            aria-expanded={showTools}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>

          <div className="gradient-border flex-1 rounded-xl shadow-sm">
            <textarea
              ref={textareaRef}
              value={content}
              onChange={handleTextareaChange}
              onKeyDown={handleKeyDown}
              placeholder={disabled ? 'Please log in to chat' : 'Message Buddy...'}
              disabled={disabled}
              rows={1}
              className="w-full min-h-[44px] max-h-[200px] px-4 py-3 bg-card/70 backdrop-blur-sm rounded-xl text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-transparent resize-none disabled:opacity-50"
              aria-label="Chat input"
            />
          </div>

          <button
            type="submit"
            disabled={!content.trim() && images.length === 0 || disabled}
            className="p-3 bg-primary text-primary-foreground hover:bg-primary/90 rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0"
            aria-label="Send message"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
            </svg>
          </button>
        </div>
      </form>
    </div>
  );
}