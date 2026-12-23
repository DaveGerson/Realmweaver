import { useSyncExternalStore } from 'react';
import { readViewportFormFactor } from './deviceScale';

/** The layout in use for the current viewport and primary input. */
export type UiStyle = 'classic' | 'illustrated';

// Use the actual viewport, independent of the profile selected for text scaling.
// A touch-first tablet keeps its layout when rotated past the laptop breakpoint.
const TOUCH_FIRST = '(pointer: coarse) and (hover: none)';

/** Resolve the layout from the current viewport and primary input. */
export function getUiStyle(): UiStyle {
  if (readViewportFormFactor() !== 'laptop') return 'illustrated';
  return typeof window !== 'undefined' && window.matchMedia?.(TOUCH_FIRST).matches
    ? 'illustrated'
    : 'classic';
}

/** Keep dialogs portaled outside the app on the same palette as the workspace. */
export function syncUiStyleToDocument(style = getUiStyle()): void {
  if (typeof document !== 'undefined') document.documentElement.dataset.uiStyle = style;
}

function subscribe(listener: () => void): () => void {
  const touch = window.matchMedia?.(TOUCH_FIRST);
  window.addEventListener('resize', listener);
  touch?.addEventListener?.('change', listener);
  return () => {
    window.removeEventListener('resize', listener);
    touch?.removeEventListener?.('change', listener);
  };
}

/** React to layout changes without saving a preference. */
export function useUiStyle(): UiStyle {
  return useSyncExternalStore(subscribe, getUiStyle, getUiStyle);
}
