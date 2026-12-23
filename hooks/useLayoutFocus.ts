import { useCallback, useRef, type RefObject } from 'react';

/** Hand focus and an input selection to the same control when its responsive markup changes. */
export function useLayoutFocus<T extends HTMLElement>(target?: RefObject<T | null>) {
  const restore = useRef<((next: T) => void) | null>(null);
  return useCallback((node: T | null) => {
    if (!node) return;
    if (target) target.current = node;
    const resume = restore.current;
    restore.current = null;
    if (resume && document.activeElement === document.body) resume(node);

    // React detaches this ref before removing the old element.
    return () => {
      if (target) target.current = null;
      if (node !== document.activeElement) return;
      const start = node instanceof HTMLInputElement ? node.selectionStart : null;
      const end = node instanceof HTMLInputElement ? node.selectionEnd : null;
      restore.current = (next) => {
        next.focus();
        if (next instanceof HTMLInputElement && start !== null && end !== null) next.setSelectionRange(start, end);
      };
    };
  }, [target]);
}
