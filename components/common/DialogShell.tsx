/**
 * The shell every modal sits in: a portal to the body, the focus trap, Escape, backdrop click, the scroll lock and the
 * inert background. Open it before building a new dialog, or when focus or Escape goes wrong in one.
 *
 */

import React, { useEffect, useLayoutEffect, useRef, useCallback, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { twMerge } from 'tailwind-merge';
import { isTopModalLayer, lockBodyScroll, pushModalLayer } from '@/utils/modalStack';
import { bannerStackHeight, subscribeBannerStack } from '@/utils/bannerStack';
import { hasViewportOverlay } from '@/utils/deviceScale';

/** No banner on the server's render (there is none): nothing moves. */
const NO_BANNERS = () => 0;

const OVERLAY_CLASSES =
  'fixed inset-0 bg-slate-950/70 backdrop-blur-[3px] z-[100] flex items-center justify-center animate-in fade-in duration-200';

const FOCUSABLE_SELECTORS = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * Whether an element inside the dialog is actually reachable by a keyboard
 * user — i.e. not hidden behind an in-dialog overlay (inert/hidden/
 * aria-hidden ancestor) and not itself display:none / visibility:hidden.
 *
 * NOTE: deliberately does NOT rely on `el.offsetParent` or
 * `el.getClientRects()` alone — jsdom performs no layout, so those are
 * always null/empty even for elements that are genuinely visible, which
 * would filter out every element under any jsdom-based test. Attribute and
 * computed-style checks work correctly in both jsdom and real browsers.
 *
 * `layoutAware` opts into an additional stacking check (see
 * `hasRealLayout` below) for dialogs whose in-dialog overlays don't
 * cooperate by marking the covered layer inert/aria-hidden (e.g.
 * EvocationWizard's `absolute inset-0` edit overlay — wp-g1-worldsim-dialogs
 * finding #75). It is skipped entirely when layout isn't real, so it never
 * changes behavior under jsdom-based tests.
 */
function isReachable(el: HTMLElement, layoutAware: boolean, dialog?: HTMLElement | null): boolean {
  if (el.closest('[inert], [hidden], [aria-hidden="true"]')) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;

  if (layoutAware) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      // A control merely scrolled outside a scrollable ancestor's visible
      // box is NOT covered — focusing it makes the browser scroll it into
      // view. Without this exemption, elementFromPoint at the control's
      // (clipped) center hits whatever paints there instead, and Tab-wrap
      // would skip every below-the-fold control in a scrolling dialog.
      if (isScrollClipped(el, rect)) return true;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const topEl = document.elementFromPoint(cx, cy);
      // If some other element INSIDE this dialog is visually on top at this
      // control's own center point (e.g. a same-DOM-level full-cover overlay
      // div), the control is covered and unreachable even though nothing
      // marked it inert/aria-hidden. Anything outside the dialog (e.g. a
      // passing toast at z-90) is above the whole dialog, not covering one
      // part of it for another inside it, so it must not skip the control.
      if (topEl && topEl !== el && !el.contains(topEl) && (!dialog || dialog.contains(topEl))) {
        return false;
      }
    }
  }

  return true;
}

/**
 * True when `el`'s box lies (partially) outside the visible box of a
 * scrollable ancestor — i.e. it is clipped by overflow scrolling rather than
 * covered by an overlay. Such an element is keyboard-reachable: focus() will
 * scroll it into view.
 */
function isScrollClipped(el: HTMLElement, rect: DOMRect): boolean {
  let parent = el.parentElement;
  while (parent && parent !== document.body) {
    const style = window.getComputedStyle(parent);
    if (/(auto|scroll)/.test(style.overflowY + ' ' + style.overflowX)) {
      const box = parent.getBoundingClientRect();
      if (
        rect.bottom > box.bottom || rect.top < box.top ||
        rect.right > box.right || rect.left < box.left
      ) {
        return true;
      }
    }
    parent = parent.parentElement;
  }
  return false;
}

/**
 * Detects whether the current environment performs real layout (an actual
 * browser / Playwright) as opposed to jsdom, which always reports a zeroed
 * `getBoundingClientRect()` and has no `elementFromPoint`. Recomputed fresh
 * on every call (cheap — one throwaway probe element, invoked only on
 * dialog-open and Tab presses) rather than memoized at module scope, so a
 * test that swaps in a real-layout-like environment mid-suite is never
 * defeated by a stale cached answer from an earlier test.
 */
function hasRealLayout(): boolean {
  if (typeof document === 'undefined' || typeof document.elementFromPoint !== 'function') {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;width:37px;height:41px;visibility:hidden;pointer-events:none;';
  document.body.appendChild(probe);
  const rect = probe.getBoundingClientRect();
  document.body.removeChild(probe);
  return rect.width > 0 && rect.height > 0;
}

/** Focuses the first reachable control inside `dialog`, or `dialog` itself as fallback. */
export function focusModalDialog(dialog: HTMLElement): void {
  const allFocusable = Array.from(
    dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS)
  );
  const layoutAware = hasRealLayout();
  const focusable = allFocusable.filter((el) => isReachable(el, layoutAware, dialog));
  if (focusable.length > 0) {
    focusable[0].focus();
  } else {
    dialog.focus();
  }
}

/** Focuses `dialog` unless a reachable interior element already holds focus. */
function focusModalIfOutside(dialog: HTMLElement): void {
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    active !== dialog &&
    dialog.contains(active) &&
    isReachable(active, hasRealLayout(), dialog)
  ) {
    return;
  }
  focusModalDialog(dialog);
}

/**
 * If a non-inert modal dialog is mounted and does not currently hold focus,
 * moves focus into the topmost one so Escape dismissal keeps working.
 */
export function restoreFocusToTopModalDialog(): boolean {
  if (typeof document === 'undefined') return false;
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')
  );
  const nonInert = dialogs.filter(
    (dialog) => !dialog.closest('[inert], [hidden], [aria-hidden="true"]')
  );
  const topDialog = nonInert[nonInert.length - 1];
  if (!topDialog) return false;
  if (!topDialog.contains(document.activeElement)) {
    focusModalDialog(topDialog);
  }
  return true;
}

function restorePreviousOrModalFocus(prev: Element | null): void {
  const canRestorePrev =
    prev &&
    prev !== document.body &&
    prev !== document.documentElement &&
    'focus' in prev &&
    (prev as HTMLElement).isConnected &&
    !(prev as HTMLElement).closest('[inert], [hidden], [aria-hidden="true"]');
  if (canRestorePrev) {
    (prev as HTMLElement).focus();
    return;
  }
  restoreFocusToTopModalDialog();
}

interface DialogShellProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  /** Keep a panel with a scrolling body between the top of the visible page and a phone keyboard. */
  fitKeyboard?: boolean;
  ariaLabel?: string;
  /**
   * The id of the element that says what the dialog is about (its message), read after
   * the name when the dialog opens. Optional: a dialog without one is announced by name.
   */
  ariaDescribedBy?: string;
}

function useKeyboardSpace(
  backdrop: React.RefObject<HTMLDivElement | null>,
  enabled: boolean,
  bannerHeight: number,
) {
  useLayoutEffect(() => {
    const overlay = backdrop.current;
    const viewport = window.visualViewport;
    if (!enabled || !overlay || !viewport) return;
    // A panned viewport can cover both ends of the page. Leave pinch zoom alone.
    const fit = () => {
      const smaller = hasViewportOverlay(viewport, window.innerHeight);
      overlay.style.paddingTop = smaller ? `${Math.max(0, viewport.offsetTop - bannerHeight)}px` : '';
      overlay.style.paddingBottom = smaller
        ? `${Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height)}px` : '';
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
      overlay.style.paddingTop = '';
      overlay.style.paddingBottom = '';
    };
  }, [backdrop, enabled, bannerHeight]);
}

/** Keeps Tab inside `dialog`: past its last control comes its first, and the other way round. */
export function trapModalTab(e: React.KeyboardEvent, dialog: HTMLElement | null): void {
  if (!dialog) return;
  const allFocusable: HTMLElement[] = Array.from(
    dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS),
  );
  const layoutAware = hasRealLayout();
  const focusable: HTMLElement[] = allFocusable.filter((el) => isReachable(el, layoutAware, dialog));

  if (focusable.length === 0) {
    e.preventDefault();
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

function useDialogEscape(
  isOpen: boolean,
  backdropRef: React.RefObject<HTMLDivElement | null>,
  dialogRef: React.RefObject<HTMLDivElement | null>,
  onClose: () => void,
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const onDocKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Events targeting a node inside the dialog already traverse React's onKeyDown on dialogRef;
      // honoring that stopPropagation keeps inline popovers (e.g. HpAdjustPopover) from closing the shell.
      if (dialogRef.current && e.target instanceof Node && dialogRef.current.contains(e.target)) return;
      if (!isTopModalLayer(backdropRef.current)) return;
      e.preventDefault();
      onCloseRef.current();
    };
    document.addEventListener('keydown', onDocKeyDown);
    return () => document.removeEventListener('keydown', onDocKeyDown);
  }, [isOpen, backdropRef, dialogRef]);
}

/**
 * DialogShell — accessible modal wrapper.
 *
 * Provides:
 *   - role="dialog" aria-modal="true"
 *   - Focus trap (Tab / Shift+Tab stay within dialog)
 *   - Escape key to close
 *   - Backdrop click to close
 *   - Body scroll lock while open
 *   - Dark, blurred backdrop (bg-slate-950/70)
 *   - Portaled into `document.body` (roadmap X4), so an ancestor with
 *     `overflow-hidden` / `transform` / `filter` can never clip or
 *     re-anchor the `fixed inset-0` backdrop. Stacking follows the z-index
 *     ladder: content < header z-[60] < drawer z-[70] < popouts z-[95] <
 *     dialogs z-[100] < banners z-[105] < toasts z-[110].
 *   - Background inert: while open, every other top-level node in <body>
 *     (the app root, lower dialogs) gets `inert` + `aria-hidden="true"` via
 *     `utils/modalStack` — only the TOPMOST dialog's background is hidden,
 *     attributes are restored exactly on close, and nodes marked
 *     `data-modal-inert-exempt` (the toast region, the conflict / backup
 *     StatusBanners) stay reachable — even when nested inside the app root.
 *   - Nested DialogShells each portal to <body> as siblings; React events
 *     still bubble through the React tree, so the inner dialog's
 *     `stopPropagation()` on Escape keeps the outer one open.
 *   - Never under a banner: the store's StatusBanners stand above
 *     dialogs (z-[105]) at the top of the page. While one shows, the overlay
 *     starts below their stack (`utils/bannerStack`: its `top`, so a dialog
 *     fixed to the overlay, such as a drawer, starts below it too), padded
 *     by a panel's usual gaps, and the dialog keeps to the height left
 *     (`max-h-full`, its panel shrinking to fit), so a full-height dialog's
 *     header and close button stay in view. With no banner nothing moves.
 */
export const DialogShell: React.FC<DialogShellProps> = ({
  isOpen,
  onClose,
  children,
  className,
  fitKeyboard = false,
  ariaLabel,
  ariaDescribedBy,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const bannerStack = useSyncExternalStore(subscribeBannerStack, bannerStackHeight, NO_BANNERS);

  // Focus the first focusable element when opened; restore focus when closed.
  const previousFocusRef = useRef<Element | null>(null);

  // Tracks whether the mousedown that started the current press landed
  // directly on the backdrop (not inside the panel). A `click` event fires
  // on the nearest common ancestor of the mousedown/mouseup targets, so a
  // text-selection drag that starts inside the panel and is released over
  // the backdrop would otherwise dispatch its click on the backdrop and
  // close the dialog, discarding unsaved in-progress state.
  const backdropPressStartedRef = useRef(false);
  // Mirror image of backdropPressStartedRef: set true only when a mouseup
  // is positively observed landing on panel content (not the backdrop
  // itself). The click's own `e.target` is computed as the common ancestor
  // of the mousedown/mouseup targets, so a press that starts on the
  // backdrop, drags into the panel, and releases inside it *also* dispatches
  // a click whose target is the backdrop (the backdrop is an ancestor of
  // the panel) — without this separate mouseup-target check, that drag-in
  // gesture would still close the dialog even though the release genuinely
  // landed on panel content. Defaults to false (release presumed fine) so
  // a genuine backdrop press+click with no synthetic mouseup in between
  // (browsers always fire one; some callers/tests may not) still closes.
  const backdropReleaseMissedBackdropRef = useRef(false);

  const backdropRef = useRef<HTMLDivElement>(null);
  useKeyboardSpace(backdropRef, isOpen && fitKeyboard, bannerStack);

  // Background inert + focus capture/restore. A LAYOUT effect on purpose:
  //  - the previously-focused element must be captured BEFORE the app root
  //    goes inert (browsers blur focus inside a subtree that becomes inert);
  //  - on close, the background must be un-inerted BEFORE focus is handed
  //    back to it, or `.focus()` on an inert element silently no-ops.
  useLayoutEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement;
    const release = backdropRef.current ? pushModalLayer(backdropRef.current) : () => {};
    if (dialogRef.current) focusModalIfOutside(dialogRef.current);

    return () => {
      release();
      restorePreviousOrModalFocus(previousFocusRef.current);
    };
  }, [isOpen]);

  useDialogEscape(isOpen, backdropRef, dialogRef, onClose);

  // Focus the first reachable element once the dialog has painted, unless focus
  // has already moved to a reachable element inside the dialog.
  useEffect(() => {
    if (!isOpen) return;

    const frame = requestAnimationFrame(() => {
      if (dialogRef.current) focusModalIfOutside(dialogRef.current);
    });

    return () => {
      cancelAnimationFrame(frame);
    };
  }, [isOpen]);

  // Body scroll lock (ref-counted across stacked dialogs)
  useEffect(() => {
    if (!isOpen) return;
    return lockBodyScroll();
  }, [isOpen]);

  // Keyboard handler: Escape closes, Tab traps focus
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        // A child that already consumed this Escape (e.g. MentionInput
        // closing its suggestion dropdown) marks it defaultPrevented —
        // the dialog must stay open in that case (finding #52).
        if (e.defaultPrevented || !isTopModalLayer(backdropRef.current)) return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === 'Tab') {
        trapModalTab(e, dialogRef.current);
      }
    },
    [onClose]
  );

  const handleBackdropMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    backdropPressStartedRef.current = e.target === e.currentTarget;
  }, []);

  const handleBackdropMouseUp = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    backdropReleaseMissedBackdropRef.current = e.target !== e.currentTarget;
  }, []);

  const handleBackdropClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const pressStartedOnBackdrop = backdropPressStartedRef.current;
      const releaseMissedBackdrop = backdropReleaseMissedBackdropRef.current;
      backdropPressStartedRef.current = false;
      backdropReleaseMissedBackdropRef.current = false;
      // Require the press to have started on the backdrop AND (when a
      // mouseup was observed) the release to have also landed on the
      // backdrop — a drag starting or ending inside the panel must never
      // close the dialog, in either direction.
      if (e.target === e.currentTarget && pressStartedOnBackdrop && !releaseMissedBackdrop) {
        onClose();
      }
    },
    [onClose]
  );

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={backdropRef}
      // Below the banners' stack while one shows, with the gaps a panel keeps from the edges
      // (DialogPanel's own: 0.5rem, 1.5rem from sm), so it never butts against a banner; a
      // drawer fixed to the overlay still spans it. Nothing changes when no banner shows.
      className={bannerStack > 0 ? `${OVERLAY_CLASSES} py-2 sm:py-6` : OVERLAY_CLASSES}
      style={bannerStack > 0 ? { top: bannerStack } : undefined}
      onMouseDown={handleBackdropMouseDown}
      onMouseUp={handleBackdropMouseUp}
      onClick={handleBackdropClick}
      // React synthetic events still bubble through the React tree (not
      // the DOM tree) across the portal boundary, so a nested DialogShell's
      // clicks/keys reach this backdrop's handlers exactly as they did when
      // dialogs rendered inline — the target checks below keep that inert.
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        tabIndex={-1}
        className={twMerge('outline-none', (bannerStack > 0 || fitKeyboard) && 'flex max-h-full flex-col', className)}
        onKeyDown={handleKeyDown}
      >
        {children}
      </div>
    </div>,
    document.body
  );
};
