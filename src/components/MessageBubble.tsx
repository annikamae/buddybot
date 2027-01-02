'use client';

import { useMemo } from 'react';
import { format } from 'date-fns';
import DOMPurify from 'dompurify';
import { FileText } from 'lucide-react';
import { Message } from '@/types';
import { SANITIZE_OPTIONS, markdownToHtml } from '@/lib/markdown';
import { Avatar } from './Avatar';

if (typeof window !== 'undefined') {
  // Links open in a new tab so following one doesn't interrupt the chat.
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
    // Markdown only uses inputs for task-list checkboxes.
    if (node.tagName === 'INPUT') {
      node.setAttribute('type', 'checkbox');
      node.setAttribute('disabled', '');
    }
  });
}

function renderMarkdown(content: string): string {
  return DOMPurify.sanitize(markdownToHtml(content), SANITIZE_OPTIONS);
}

export function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === 'user';
  const html = useMemo(() => renderMarkdown(message.content), [message.content]);

  return (
    <div className={`animate-rise flex items-end gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && <Avatar size={36} busy={!message.content} />}

      <div
        className={`min-w-0 max-w-[85%] rounded-[20px] px-4 py-3 ${
          isUser ? 'user-bubble rounded-br-md' : 'glass rounded-bl-md'
        } ${message.isError ? '!border-destructive/60' : ''}`}
      >
        {message.images && message.images.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {message.images.map((img, idx) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={idx}
                src={`data:${img.mime};base64,${img.data}`}
                alt={img.name}
                className="max-h-48 max-w-full rounded-xl object-cover"
              />
            ))}
          </div>
        )}

        {message.files && message.files.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {message.files.map((file, idx) => (
              <span key={idx} className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs">
                <FileText size={13} aria-hidden="true" />
                {file.name}
              </span>
            ))}
          </div>
        )}

        {message.content ? (
          <div className="prose break-words" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <p className="text-sm text-muted-foreground">Thinking…</p>
        )}

        <div className={`mt-2 flex flex-wrap gap-x-2 text-xs ${isUser ? 'text-white/80' : 'text-muted-foreground'}`}>
          <span className="tabular-nums">{format(new Date(message.timestamp), 'HH:mm')}</span>
          {message.display && <span className="min-w-0 break-words">· {message.display}</span>}
        </div>
      </div>
    </div>
  );
}
