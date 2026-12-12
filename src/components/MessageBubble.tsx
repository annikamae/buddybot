'use client';

import { Message } from '@/types';
import { Avatar } from './Avatar';
import { format } from 'date-fns';
import { marked } from 'marked';
import DOMPurify from 'isomorphic-dompurify';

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
        className={`max-w-[75%] rounded-2xl px-4 py-3 ${
          isUser
            ? 'bg-gradient-to-br from-blue-600 to-blue-500 text-white rounded-br-md'
            : 'bg-gray-800/50 border border-gray-700/50 text-gray-100 rounded-bl-md backdrop-blur-sm'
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
          className="prose prose-sm prose-invert max-w-none break-words"
          dangerouslySetInnerHTML={{ __html: cleanHtml }}
        />

        <div
          className={`flex items-center gap-2 mt-2 text-xs ${
            isUser ? 'text-blue-100/70' : 'text-gray-400'
          }`}
        >
          <span>{time}</span>
          {message.display && <span>• {message.display}</span>}
        </div>
      </div>

      {isUser && <Avatar size={36} alt="You" />}
    </div>
  );
}
