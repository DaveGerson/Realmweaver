
import React, { useId } from 'react';
import { DialogShell } from './DialogShell';
import { Button } from './Button';

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  /**
   * Lines listed under the message, each its own list item (Leads & Lore's "Take back" names the
   * session logs it changes). Read with the message as the description.
   */
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'default' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  message,
  details,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'default',
  onConfirm,
  onCancel,
}) => {
  // The message is the dialog's description: a screen reader reads it after the title, then
  // the listed details, if any.
  const messageId = useId();
  const detailsId = useId();
  const hasDetails = !!details && details.length > 0;
  const describedBy = [message ? messageId : '', hasDetails ? detailsId : ''].filter(Boolean).join(' ') || undefined;
  return (
    <DialogShell isOpen={isOpen} onClose={onCancel} ariaLabel={title} ariaDescribedBy={describedBy}>
      <div className="relative w-[calc(100vw-2rem)] max-w-md bg-slate-900 border border-white/10 rounded-2xl shadow-float animate-in fade-in zoom-in-95 duration-200">
        <div className="p-6">
          <h2
            id="confirm-dialog-title"
            className="font-display text-2xl font-semibold text-slate-50 mb-2"
          >
            {title}
          </h2>
          <p id={messageId} className="text-sm text-slate-300 leading-relaxed">{message}</p>
          {hasDetails && (
            <ul id={detailsId} className="mt-3 space-y-1.5 border-l border-white/10 pl-3 text-sm leading-relaxed text-slate-300">
              {details.map((line, i) => (
                <li key={i} className="break-words">{line}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex justify-end gap-3 border-t border-white/[0.06] bg-slate-950/40 px-6 py-4 rounded-b-2xl">
          <Button variant="secondary" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant={variant === 'danger' ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </DialogShell>
  );
};
