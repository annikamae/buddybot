'use client';

import { Message } from '@/types';
import { Avatar } from './Avatar';
import { format } from 'date-fns';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

interface MessageBubbleProps {
  message: Message;
  isLast?: boolean;
}

export function MessageBubble({ message, isLast }: MessageBubbleProps) {
  const isUser = message.role === 'user';
  const time = format(new Date(message.timestamp), 'HH:mm');

  // Configure marked for clean HTML output
  marked.setOptions({
    gfm: true,
    breaks: true,
  });

  const rawHtml = marked.parse(message.content || '') as string;
  const cleanHtml = DOMPurify.sanitize(rawHtml);

  return (
    <div
      className={`flex gap-3 items-end animate-fade-in ${
        isUser ? 'flex-row-reverse justify-end' : 'justify-start'
      }`}
      style={{ animationDelay: isLast ? '0ms' : '50ms' }}
    >
      {!isUser && <Avatar size={36} alt="Buddy" />}

      <div
        className={`max-w-[75%] rounded-2xl px-4 py-3 shadow-sm ${
          isUser
            ? 'user-bubble bg-gradient-to-br from-primary to-accent text-primary-foreground rounded-br-md'
            : 'bg-card/80 backdrop-blur-sm border border-border/60 text-card-foreground rounded-bl-md'
        }`}
      >
        {message.images && message.images.length > 0 && (
          <div className="flex gap-2 mb-2 flex-wrap">
            {message.images.map((img, idx) => (
              <img
                key={idx}
                src={`data:${img.mime};base64,${img.data}`}
                alt={img.name}
                className="max-w-xs max-h-48 rounded-lg object-cover"
              />
            ))}
          </div>
        )}

        <div
          className="prose prose-sm max-w-none break-words message-bubble-content"
          dangerouslySetInnerHTML={{ __html: cleanHtml }}
        />

        <div
          className={`bubble-meta flex flex-wrap items-center gap-x-2 mt-2 text-xs ${
            isUser ? '' : 'text-muted-foreground'
          }`}
        >
          <span>{time}</span>
          {message.display && <span className="break-words">• {message.display}</span>}
        </div>
      </div>

      {isUser && <Avatar size={36} alt="You" />}
    </div>
  );
}
