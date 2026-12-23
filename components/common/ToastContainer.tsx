
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { twMerge } from 'tailwind-merge';
import { MODAL_INERT_EXEMPT_ATTR } from '@/utils/modalStack';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { restoreFocusToTopModalDialog } from '@/components/common/DialogShell';
import { useMediaQuery } from '@/components/layout/useMediaQuery';

export type ToastVariant = 'success' | 'error' | 'info';

/** One small button beside a toast's message (e.g. **View**). Clicking it runs it and dismisses the toast. */
export interface ToastAction {
  label: string;
  onAction: () => void;
}

export interface Toast {
  id: string;
  message: string;
  variant: ToastVariant;
  action?: ToastAction;
  /** How long it stays before it dismisses itself; the shared default when absent. */
  durationMs?: number;
}

/**
 * A phone: narrower than `sm` (the exact complement of `sm:`, where a dialog stops spanning the
 * screen), or a phone on its side (shorter than 30rem). There an open dialog fills the screen and
 * its footer, with its one primary action, sits where corner toasts would stand, so the toasts
 * stand at the top instead.
 */
export const PHONE_TOASTS_QUERY = '(width < 40rem), (height < 30rem)';

/** Where the toasts stand: the bottom-right corner (from a tablet up), or the top (a phone). */
export type ToastPlacement = 'corner' | 'top';

/**
 * Static maps (no composed classes). The corner keeps above a part at the foot of the screen that asked for it
 * (`useToastsAbove`, `--rw-toast-lift`). The top keeps below the store's status banners (their
 * stack's height, `--rw-banner-stack`) and puts the newest toast nearest the edge, as the corner
 * does. Each toast takes taps; the region between and beside them lets them through.
 */
const PLACEMENT_CLASSES: Record<ToastPlacement, { region: string; item: string }> = {
  corner: {
    region: 'bottom-[calc(var(--rw-toast-lift,0px)_+_1.25rem)] right-5 flex-col items-end',
    item: 'w-80 max-w-[calc(100vw-2.5rem)] slide-in-from-bottom-2',
  },
  top: {
    region: 'inset-x-3 top-[calc(var(--rw-banner-stack,0px)_+_0.75rem)] flex-col-reverse items-center',
    item: 'w-full max-w-sm slide-in-from-top-2',
  },
};

interface ToastItemProps {
  toast: Toast;
  onDismiss: (id: string) => void;
  onBeforeActionOrDismiss: () => void;
  className: string;
}

const VARIANT_STYLES: Record<ToastVariant, { container: string; icon: React.ReactNode }> = {
  success: {
    container: 'border-emerald-400/30',
    icon: <Icons.CheckCircle className="w-4 h-4 flex-shrink-0 text-emerald-300" />,
  },
  error: {
    container: 'border-red-400/35',
    icon: <Icons.AlertTriangle className="w-4 h-4 flex-shrink-0 text-red-300" />,
  },
  info: {
    container: 'border-amber-300/30',
    icon: <Icons.Help className="w-4 h-4 flex-shrink-0 text-amber-300" />,
  },
};

const DISMISS_DELAY_MS = 4000;

const ToastItem: React.FC<ToastItemProps> = ({
  toast,
  onDismiss,
  onBeforeActionOrDismiss,
  className,
}) => {
  const styles = VARIANT_STYLES[toast.variant];

  const delayMs = toast.durationMs ?? DISMISS_DELAY_MS;
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(toast.id), delayMs);
    return () => clearTimeout(timer);
  }, [toast.id, delayMs, onDismiss]);

  return (
    <div
      role="alert"
      aria-live="polite"
      className={twMerge(
        'pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-xl border surface-glass shadow-float animate-in fade-in duration-300',
        className,
        styles.container
      )}
    >
      {styles.icon}
      <span className="text-sm flex-1 leading-relaxed text-slate-100">{toast.message}</span>
      {toast.action && (
        <Button
          variant="secondary"
          size="sm"
          className="-my-1 flex-shrink-0"
          onClick={() => {
            onBeforeActionOrDismiss();
            toast.action?.onAction();
            onDismiss(toast.id);
          }}
        >
          {toast.action.label}
        </Button>
      )}
      <button
        onClick={() => {
          onBeforeActionOrDismiss();
          onDismiss(toast.id);
        }}
        className="flex-shrink-0 text-slate-400 hover:text-slate-200 transition-colors"
        aria-label="Dismiss notification"
      >
        <Icons.X className="w-4 h-4" />
      </button>
    </div>
  );
};

interface ToastContainerProps {
  toasts: Toast[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  const placement: ToastPlacement = useMediaQuery(PHONE_TOASTS_QUERY) ? 'top' : 'corner';
  const regionRef = useRef<HTMLDivElement>(null);
  const pendingFocusRestoreRef = useRef(false);
  const hadToastFocusRef = useRef(false);

  const markPendingFocusRestore = () => {
    pendingFocusRestoreRef.current = true;
  };

  useLayoutEffect(() => {
    const lostToastFocus =
      hadToastFocusRef.current &&
      (!regionRef.current || !regionRef.current.contains(document.activeElement));
    const shouldRestore = pendingFocusRestoreRef.current || lostToastFocus;
    pendingFocusRestoreRef.current = false;
    if (lostToastFocus) hadToastFocusRef.current = false;
    if (shouldRestore) {
      restoreFocusToTopModalDialog();
    }
  }, [toasts]);

  if (toasts.length === 0) return null;
  if (typeof document === 'undefined') return null;
  const classes = PLACEMENT_CLASSES[placement];

  // Portaled into <body> as a sibling of the app root and of any portaled
  // DialogShell, and exempt from the modal-stack background inert: toasts sit
  // ABOVE dialogs on the z-index ladder (z-[110] vs z-[100]) and their dismiss
  // button must stay reachable while a dialog is open (roadmap X4). On a phone
  // they stand at the top, clear of a dialog's footer (PHONE_TOASTS_QUERY).
  return createPortal(
    <div
      ref={regionRef}
      className={twMerge('pointer-events-none fixed z-[110] flex gap-2', classes.region)}
      aria-label="Notifications"
      data-toast-placement={placement}
      onFocusCapture={() => {
        hadToastFocusRef.current = true;
      }}
      onBlurCapture={(e) => {
        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
        if (e.relatedTarget !== null) hadToastFocusRef.current = false;
      }}
      {...{ [MODAL_INERT_EXEMPT_ATTR]: '' }}
    >
      {toasts.map((toast) => (
        <ToastItem
          key={toast.id}
          toast={toast}
          onDismiss={onDismiss}
          onBeforeActionOrDismiss={markPendingFocusRestore}
          className={classes.item}
        />
      ))}
    </div>,
    document.body
  );
};
