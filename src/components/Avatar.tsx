'use client';

import { forwardRef } from 'react';

interface AvatarProps {
  size?: number;
  className?: string;
  alt?: string;
  thinking?: boolean;
  generating?: boolean;
}

export const Avatar = forwardRef<HTMLDivElement, AvatarProps>(
  ({ size = 40, className = '', alt = 'Buddy', thinking = false, generating = false }, ref) => {
    const statusText = thinking ? 'Thinking...' : generating ? 'Generating...' : '';
    const isBusy = thinking || generating;
    const ringColor = thinking ? '#5D9CEC' : '#A1724B';

    return (
      <div ref={ref} className={`relative inline-flex items-center ${className}`}>
        <div
          className={`relative flex-shrink-0 rounded-full ${isBusy ? 'animate-glow-pulse gemini-shimmer' : ''}`}
          style={{ width: size, height: size }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/buddy-logo.png"
            alt={alt}
            width={size}
            height={size}
            className="rounded-full object-cover"
            style={{ width: size, height: size }}
          />

          {/* Circular loading ring */}
          {isBusy && (
            <svg
              className="absolute -inset-1 animate-spin pointer-events-none"
              style={{ width: size + 8, height: size + 8 }}
              viewBox="0 0 50 50"
              aria-hidden="true"
            >
              <circle
                cx="25"
                cy="25"
                r="23"
                fill="none"
                stroke={ringColor}
                strokeWidth="3"
                strokeDasharray="140 40"
                strokeLinecap="round"
              />
            </svg>
          )}
        </div>

        {/* Thinking / Generating badge beside the avatar */}
        {isBusy && statusText && (
          <span
            role="status"
            className={`ml-2 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium animate-badge-shine ${
              thinking
                ? 'bg-primary text-primary-foreground'
                : 'bg-accent text-accent-foreground'
            }`}
          >
            {statusText}
          </span>
        )}
      </div>
    );
  }
);

Avatar.displayName = 'Avatar';
