'use client';

import { useState, useRef, useEffect, FormEvent, ChangeEvent, KeyboardEvent } from 'react';
import { FileText, Paperclip, Send, SlidersHorizontal, Square, X } from 'lucide-react';
import { ImageData, TextAttachment } from '@/types';
import { MAX_IMAGES, processUploads } from '@/lib/attachments';

interface ChatInputProps {
  onSend: (
    content: string,
    images: ImageData[],
    useKnowledgeBase: boolean,
    githubUrl: string,
    websiteUrl: string,
    files: TextAttachment[]
  ) => void;
  onStop: () => void;
  isLoading: boolean;
}

export function ChatInput({ onSend, onStop, isLoading }: ChatInputProps) {
  const [content, setContent] = useState('');
  const [images, setImages] = useState<ImageData[]>([]);
  const [files, setFiles] = useState<TextAttachment[]>([]);
  const [notices, setNotices] = useState<string[]>([]);
  const [showTools, setShowTools] = useState(false);
  const [githubUrl, setGithubUrl] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [useKnowledgeBase, setUseKnowledgeBase] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Grow with the text, and shrink back once the message is sent.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [content]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (picked.length === 0) return;
    const result = await processUploads(picked, MAX_IMAGES - images.length);
    setImages((prev) => [...prev, ...result.images].slice(0, MAX_IMAGES));
    setFiles((prev) => [...prev, ...result.files]);
    setNotices(result.errors);
  };

  const canSend = !isLoading && (content.trim() !== '' || images.length > 0 || files.length > 0);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    const text = content.trim() || `Review the attached ${files.length > 0 ? 'files' : 'images'} for security issues.`;
    onSend(text, images, useKnowledgeBase, githubUrl.trim(), websiteUrl.trim(), files);
    setContent('');
    setImages([]);
    setFiles([]);
    setNotices([]);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // isComposing: Enter confirms a word in Japanese/Chinese/Korean keyboards
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) handleSubmit(e);
  };

  const toolsActive = showTools || githubUrl !== '' || websiteUrl !== '';

  return (
    <div className="glass flex-none rounded-[26px] p-3">
      {showTools && (
        <div id="chat-tools" className="mb-3 grid gap-3 border-b border-line/15 px-1 pb-4 pt-1 sm:grid-cols-2">
          <div>
            <label htmlFor="tool-github" className="field-label">GitHub repository</label>
            <input
              id="tool-github"
              type="url"
              value={githubUrl}
              onChange={(e) => setGithubUrl(e.target.value)}
              placeholder="https://github.com/owner/repo"
              className="field"
            />
          </div>
          <div>
            <label htmlFor="tool-website" className="field-label">Website</label>
            <input
              id="tool-website"
              type="url"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://example.com"
              className="field"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={useKnowledgeBase}
              onChange={(e) => setUseKnowledgeBase(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            Use the OWASP knowledge base
          </label>
        </div>
      )}

      {(images.length > 0 || files.length > 0) && (
        <div className="mb-3 flex flex-wrap items-center gap-2 px-1">
          {images.map((img, idx) => (
            <div key={`image-${idx}`} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`data:${img.mime};base64,${img.data}`} alt={img.name} className="h-14 w-14 rounded-xl object-cover" />
              <button
                type="button"
                onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-background"
                aria-label={`Remove ${img.name}`}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </div>
          ))}
          {files.map((file, idx) => (
            <span key={`file-${idx}`} className="panel inline-flex max-w-full items-center gap-2 !rounded-full py-1.5 pl-3 pr-2 text-xs">
              <FileText size={14} className="flex-none text-primary" aria-hidden="true" />
              <span className="truncate">{file.name}</span>
              <button
                type="button"
                onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                aria-label={`Remove ${file.name}`}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      {notices.length > 0 && (
        <ul role="alert" className="mb-3 space-y-1 px-1 text-xs text-destructive">
          {notices.map((notice) => <li key={notice}>{notice}</li>)}
        </ul>
      )}

      <form onSubmit={handleSubmit} className="flex items-end gap-2">
        <input type="file" ref={fileInputRef} onChange={handleFileChange} multiple className="hidden" aria-label="Choose files" />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="glass-btn glass-btn-icon"
          aria-label="Attach files"
          title="Attach files"
        >
          <Paperclip size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setShowTools((open) => !open)}
          className={`glass-btn glass-btn-icon ${toolsActive ? 'glass-btn-active' : ''}`}
          aria-label="Chat tools"
          title="Chat tools"
          aria-expanded={showTools}
          aria-controls="chat-tools"
        >
          <SlidersHorizontal size={18} aria-hidden="true" />
        </button>

        <textarea
          ref={textareaRef}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Message Buddy…"
          rows={1}
          className="field max-h-[200px] min-h-10 flex-1 resize-none !rounded-[20px] !py-[9px]"
          aria-label="Message"
        />

        {isLoading ? (
          <button type="button" onClick={onStop} className="glass-btn glass-btn-icon" aria-label="Stop" title="Stop">
            <Square size={14} fill="currentColor" aria-hidden="true" />
          </button>
        ) : (
          <button type="submit" disabled={!canSend} className="glass-btn glass-btn-icon glass-btn-primary" aria-label="Send message">
            <Send size={17} aria-hidden="true" />
          </button>
        )}
      </form>
    </div>
  );
}
