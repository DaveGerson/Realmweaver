import React, { useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { PanelButton, type PanelLook } from '../common/PanelButton';

interface CancelRequestButtonProps {
  onCancel: () => void;
  /** The control that takes the focus: usually the one that started the request. */
  focusAfter: React.RefObject<HTMLElement | null>;
  /** `page` on the illustrated page. */
  look?: PanelLook;
  className?: string;
}

/**
 * Drops the repeats of an Enter still held down, until it is let go. The control that takes the focus would read them
 * as new presses, and send again the paid request just cancelled.
 */
function ignoreHeldEnter() {
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Enter') return; // such as the Shift of a Shift+Tab, let go late
    if (event.type === 'keydown' && event.repeat) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('keyup', onKey, true);
  };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('keyup', onKey, true);
}

/** Focuses the row around a control: Escape still reaches the panel, and an Enter meant for Cancel does nothing. */
function focusRowOf(control: HTMLElement | null) {
  const row = control?.parentElement;
  if (!row || document.activeElement !== document.body) return;
  row.tabIndex = -1;
  row.addEventListener('blur', () => row.removeAttribute('tabindex'), { once: true });
  row.focus({ preventScroll: true });
}

/**
 * Cancel for a running AI request. The button goes away with the request, so it hands the focus on: left alone, the
 * focus would fall to the page, where Escape no longer reaches the panel.
 */
export function CancelRequestButton({ onCancel, focusAfter, look = 'form', className }: CancelRequestButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  // The answer came first: the button goes with the focus still on it.
  useLayoutEffect(() => {
    const button = buttonRef.current;
    const control = focusAfter.current;
    return () => {
      if (document.activeElement === button) queueMicrotask(() => focusRowOf(control));
    };
  }, [focusAfter]);

  const cancel = () => {
    ignoreHeldEnter();
    // Rendered at once: the control taking the focus is disabled until the request is gone.
    flushSync(onCancel);
    focusAfter.current?.focus();
  };
  return (
    <PanelButton ref={buttonRef} look={look} variant="ghost" onClick={cancel} className={className}>
      Cancel
    </PanelButton>
  );
}
