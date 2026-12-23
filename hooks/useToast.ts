
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { Toast, ToastAction, ToastVariant } from '@/components/common/ToastContainer';
import { ToastContainer } from '@/components/common/ToastContainer';
import { newId } from '@/utils/newId';

const MAX_TOASTS = 3;

/** Optional extras: one action beside the message, and a stay longer than the shared default. */
export interface ToastOptions {
  action?: ToastAction;
  durationMs?: number;
}

interface ToastContextValue {
  /** Shows a toast and returns its id. */
  addToast: (message: string, variant?: ToastVariant, options?: ToastOptions) => string;
  /** Takes a toast away before its time (for one whose action would no longer make sense). */
  removeToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

interface ToastProviderProps {
  children: React.ReactNode;
}

export const ToastProvider: React.FC<ToastProviderProps> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => (prev.some((t) => t.id === id) ? prev.filter((t) => t.id !== id) : prev));
  }, []);

  const addToast = useCallback((message: string, variant: ToastVariant = 'info', options?: ToastOptions) => {
    const id = newId();
    setToasts((prev) => {
      const next = [...prev, { id, message, variant, ...options }];
      // If over the limit, drop the oldest entries first
      return next.length > MAX_TOASTS ? next.slice(next.length - MAX_TOASTS) : next;
    });
    return id;
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({ addToast, removeToast: dismiss }),
    [addToast, dismiss],
  );

  return React.createElement(
    ToastContext.Provider,
    { value },
    children,
    React.createElement(ToastContainer, { toasts, onDismiss: dismiss })
  );
};

export const useToast = (): ToastContextValue => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
};

/**
 * `useToast` for a component that may be shown with no provider around it (a dialog under test, or
 * one whose inline message already says everything): the toast, or null when there is none to show.
 */
export const useOptionalToast = (): ToastContextValue | null => useContext(ToastContext);
