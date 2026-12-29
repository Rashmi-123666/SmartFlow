import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';

export function ConfirmDialog({
  open,
  title = 'Confirm action',
  message,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  loading = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal open={open} title={title} onClose={loading ? () => {} : onCancel} maxWidth="max-w-md">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-lg bg-error-container text-on-error-container inline-flex items-center justify-center shrink-0 mt-0.5">
          <AlertTriangle className="w-5 h-5" aria-hidden="true" />
        </span>
        <p className="text-sm text-on-surface-variant leading-relaxed">{message}</p>
      </div>
      <footer className="pt-3 border-t border-outline-variant/40 flex justify-end gap-2">
        <button
          type="button"
          disabled={loading}
          onClick={onCancel}
          className="px-4 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low text-sm font-medium disabled:opacity-60"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={onConfirm}
          className="px-4 py-2 rounded-lg bg-error text-on-error hover:opacity-90 text-sm font-medium disabled:opacity-60"
        >
          {loading ? 'Deleting...' : confirmLabel}
        </button>
      </footer>
    </Modal>
  );
}
