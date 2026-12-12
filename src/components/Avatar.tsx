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

    return (
      <div
        ref={ref}
        className={`relative inline-flex items-center justify-center ${className}`}
        style={{ width: size, height: size }}
      >
        <svg
          width={size}
          height={size}
          viewBox="0 0 100 100"
          className="rounded-full"
          role="img"
          aria-label={alt}
        >
          <defs>
            <linearGradient id="shieldGradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#00d4aa" />
              <stop offset="100%" stopColor="#0066ff" />
            </linearGradient>
            <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="2" result="coloredBlur" />
              <feMerge>
                <feMergeNode in="coloredBlur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Shield background */}
          <path
            d="M50 5 L90 20 L90 65 C90 85 50 95 50 95 C50 95 10 85 10 65 L10 20 Z"
            fill="url(#shieldGradient)"
            filter="url(#glow)"
          />

          {/* Shield border */}
          <path
            d="M50 5 L90 20 L90 65 C90 85 50 95 50 95 C50 95 10 85 10 65 L10 20 Z"
            fill="none"
            stroke="rgba(255,255,255,0.3)"
            strokeWidth="1.5"
          />

          {/* Lock icon */}
          <g fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="35" y="30" width="30" height="20" rx="3" />
            <path d="M50 30 L50 20" />
            <path d="M40 20 Q40 15 45 15 L55 15 Q60 15 60 20" />
          </g>
        </svg>

        {/* Circular loading ring */}
        {(thinking || generating) && (
          <svg
            className="absolute -inset-1 animate-spin"
            style={{ width: size + 8, height: size + 8 }}
            viewBox="0 0 50 50"
          >
            <circle
              cx="25"
              cy="25"
              r="23"
              fill="none"
              stroke={thinking ? '#00d4aa' : '#0066ff'}
              strokeWidth="3"
              strokeDasharray="140 40"
              strokeLinecap="round"
            />
          </svg>
        )}
      </div>
    );
  }
);

Avatar.displayName = 'Avatar';
