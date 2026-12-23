import type { MouseEvent } from 'react';

/** How an editable line explains the next action. */
export type LineHint = 'pointer' | 'touch' | 'keys' | null;

/** Show an actionable Change button after a finger or pen press. */
export function linePressHint(event: MouseEvent, pressedWith: string | null): 'touch' | 'pointer' {
  // WebKit can label the click after a tap as a mouse event. The press identifies the actual input.
  const type = pressedWith || (event.nativeEvent as PointerEvent).pointerType;
  if (type) return type === 'mouse' ? 'pointer' : 'touch';
  return window.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'pointer';
}

/** Show the keyboard hint when the browser draws a focus ring. */
export function isFocusVisible(target: Element): boolean {
  try {
    return target.matches(':focus-visible');
  } catch {
    return false;
  }
}
