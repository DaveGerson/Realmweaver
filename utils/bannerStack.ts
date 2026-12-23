/**
 * utils/bannerStack.ts — how far down the page the store's status banners reach.
 *
 * The banners (`components/layout/StatusBanners.tsx`: a clash, a refused save, a backup restored) stand at the top of the page above every dialog (z-[105]
 * over z-[100], `data-modal-inert-exempt`), so they stay reachable. Each one, while it shows, is
 * tracked here (`trackBanner`, one ResizeObserver for all of them); the stack's height is the
 * lowest banner's bottom edge, published on the root as `--rw-banner-stack` (`0px` when none) and
 * to subscribers (`subscribeBannerStack` / `bannerStackHeight`, a `useSyncExternalStore` pair).
 * `DialogShell` starts its overlay below it, so a dialog's header (its title and close button)
 * is never under a banner; with no banner nothing moves.
 */

/**
 * The root's CSS variable: the stack's height in px (`0px` when no banner shows). A panel whose
 * own height must leave room under the stack spells the variable out in its class, as the Session
 * Prep and End Session wizards' minimum heights do (Tailwind sees only literal classes, so this
 * comment names no class: one written here would become a stray rule in the build).
 */
export const BANNER_STACK_VAR = '--rw-banner-stack';

const tracked = new Set<HTMLElement>();
const listeners = new Set<() => void>();
let observer: ResizeObserver | null = null;
let height = 0;

/**
 * Measures the stack again: the lowest bottom edge of the banners that show, to the whole pixel
 * at or above it (a phone's banner can end at 129.4px). What starts there tucks under the banner,
 * which stands above it, rather than leave a hairline of the page between them.
 */
function measure(): void {
  let bottom = 0;
  for (const el of tracked) {
    if (!el.isConnected) continue;
    const rect = el.getBoundingClientRect();
    if (rect.height > 0) bottom = Math.max(bottom, rect.bottom);
  }
  const next = Math.max(0, Math.floor(bottom));
  if (next === height) return;
  height = next;
  if (typeof document !== 'undefined') document.documentElement.style.setProperty(BANNER_STACK_VAR, `${next}px`);
  listeners.forEach((listener) => listener());
}

/**
 * Tracks one banner while it shows: measured now and on every resize of any banner (one above
 * growing moves the ones below). Returns the untrack (the banner went): measured again without it,
 * now and once more after the commit that takes it out. React runs a ref's cleanup while the node
 * is still in the page, so a banner below the one leaving is measured where it stood; it then
 * moves up without resizing, which no ResizeObserver reports. The second measure (a microtask:
 * after that commit, before the next paint) is the one that sees the stack's new height.
 */
export function trackBanner(el: HTMLElement): () => void {
  tracked.add(el);
  if (typeof ResizeObserver !== 'undefined') {
    observer ??= new ResizeObserver(measure);
    observer.observe(el);
  }
  measure();
  return () => {
    tracked.delete(el);
    observer?.unobserve(el);
    measure();
    queueMicrotask(measure);
  };
}

/** The stack's height in px: 0 while no banner shows. */
export const bannerStackHeight = (): number => height;

export function subscribeBannerStack(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
