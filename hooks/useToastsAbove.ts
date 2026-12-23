import { useEffect, type RefObject } from 'react';

/** The root's CSS variable: how far corner toasts are raised (`ToastContainer`), in px. Unset: they stand at the foot. */
const TOAST_LIFT_VAR = '--rw-toast-lift';

/**
 * Keeps the corner toasts above a part that is fixed to the foot of the screen, for as long as it is shown. A message
 * there would lie over its controls: the live session's note box is typed in while Undo is still offered.
 */
export function useToastsAbove(part: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = part.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const root = document.documentElement;
    const measure = () => {
      const { top, height } = el.getBoundingClientRect();
      const lift = height > 0 ? Math.max(0, Math.ceil(window.innerHeight - top)) : 0;
      root.style.setProperty(TOAST_LIFT_VAR, `${lift}px`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // The part moves without changing size when the window's height changes.
    window.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      root.style.removeProperty(TOAST_LIFT_VAR);
    };
  }, [part]);
}
