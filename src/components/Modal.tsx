'use client';

import { useEffect, useId, ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  // Ignores Escape, the backdrop and the close button.
  locked?: boolean;
}

export function Modal({ title, onClose, children, wide = false, locked = false }: ModalProps) {
  const titleId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !locked && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, locked]);

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center p-5 backdrop-blur-[5px]"
      style={{ background: 'var(--scrim)' }}
      onClick={locked ? undefined : onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`glass animate-rise flex max-h-[88dvh] w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} flex-col gap-4 rounded-3xl p-5`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-lg font-semibold tracking-tight">{title}</h2>
          {!locked && (
            <button type="button" onClick={onClose} className="glass-btn h-9 w-9 flex-none p-0" aria-label="Close">
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
