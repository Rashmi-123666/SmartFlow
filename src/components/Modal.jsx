import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export function Modal({ open, title, subtitle, onClose, maxWidth = 'max-w-lg', children }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/40"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} bg-surface-container-lowest border border-outline-variant/60 rounded-xl shadow-lg p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto`}
      >
        <header className="flex items-start justify-between gap-3 border-b border-outline-variant/40 pb-3">
          <div className="min-w-0">
            <h2 className="font-headline text-[22px] leading-7 font-semibold text-on-surface truncate">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-on-surface-variant mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:bg-surface-container-low shrink-0 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
