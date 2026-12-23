import { useCallback, useSyncExternalStore } from 'react';

/**
 * Below Tailwind's `md` (48rem): the world sidebar is a drawer there. Written as the exact
 * complement of `md:` (`width >= 48rem`) so no zoomed, fractional width falls between the two.
 */
export const DRAWER_MEDIA_QUERY = '(width < 48rem)';

function mediaQueryList(query: string): MediaQueryList | null {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
    return window.matchMedia(query);
  } catch {
    return null;
  }
}

/**
 * Whether a CSS media query matches, kept live through its `change` event. False where
 * `matchMedia` is missing (jsdom, very old browsers) or throws, so a caller's "wide" branch is
 * the safe default.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = mediaQueryList(query);
      if (!list) return () => {};
      if (typeof list.addEventListener === 'function') {
        list.addEventListener('change', onChange);
        return () => list.removeEventListener('change', onChange);
      }
      // Safari before 14 only has the deprecated listener pair.
      list.addListener?.(onChange);
      return () => list.removeListener?.(onChange);
    },
    [query],
  );
  const getSnapshot = useCallback(() => mediaQueryList(query)?.matches ?? false, [query]);
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
