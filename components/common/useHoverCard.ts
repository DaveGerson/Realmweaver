/**
 * useHoverCard — the open/close rules of an inline link's card (`EntityLink`, `StoryLink`, the GM's
 * name links):
 *
 * - a mouse hover opens the card after 200 ms, and leaving the link and the card closes it again
 *   (with a short grace, so the pointer can cross the gap);
 * - a click, a tap, or Enter/Space on the focused link toggles it, and a card opened that way stays
 *   open until it is dismissed; clicking a card the hover opened pins it;
 * - touch and pen pointers never drive the hover timers (a tap emits pointerenter → pointerleave →
 *   click, and the leave would close the card the tap opened);
 * - nor does any pointer while the card shows as a modal sheet (`isSheet`, a phone's bottom sheet):
 *   the sheet's backdrop covers the link, so a mouse resting on it leaves the link as the sheet
 *   opens and enters it again as the sheet closes, and a hover-driven sheet came back 200 ms after
 *   every close.
 *
 * `close({ refocus })` puts focus back on the link (Escape, the close button). The card's own
 * Escape and outside-press handling is the card's (it knows its panel).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

export const HOVER_DELAY_MS = 200;
export const HOVER_CLOSE_GRACE_MS = 300;

function isMousePointer(e?: React.PointerEvent): boolean {
  return !e || e.pointerType === 'mouse';
}

export interface HoverCard<T extends HTMLElement> {
  isOpen: boolean;
  /** How the open card was opened: a hover-opened card closes when the mouse leaves. */
  openedBy: 'hover' | 'click' | null;
  triggerRef: React.RefObject<T | null>;
  triggerRect: DOMRect | null;
  triggerProps: {
    onClick: (e: React.MouseEvent) => void;
    onPointerEnter: (e: React.PointerEvent) => void;
    onPointerLeave: (e: React.PointerEvent) => void;
  };
  cardProps: {
    onPointerEnter: (e: React.PointerEvent) => void;
    onPointerLeave: (e: React.PointerEvent) => void;
  };
  close: (options?: { refocus?: boolean }) => void;
}

/**
 * `onOpen` runs each time the card opens. `isSheet` says, when a pointer moves, whether the card
 * would show as a modal sheet (the caller's own phone rule); hover then neither opens nor closes it.
 */
export function useHoverCard<T extends HTMLElement = HTMLButtonElement>(onOpen?: () => void, isSheet?: () => boolean): HoverCard<T> {
  const [isOpen, setIsOpen] = useState(false);
  const [openedBy, setOpenedBy] = useState<'hover' | 'click' | null>(null);
  const [triggerRect, setTriggerRect] = useState<DOMRect | null>(null);
  const triggerRef = useRef<T | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardHovered = useRef(false);
  const openedByRef = useRef<'hover' | 'click' | null>(null);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;
  const isSheetRef = useRef(isSheet);
  isSheetRef.current = isSheet;
  const hovers = useCallback((e?: React.PointerEvent) => isMousePointer(e) && !isSheetRef.current?.(), []);

  const clearTimers = useCallback(() => {
    if (hoverTimer.current !== null) clearTimeout(hoverTimer.current);
    if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    hoverTimer.current = null;
    closeTimer.current = null;
  }, []);

  const open = useCallback((by: 'hover' | 'click') => {
    if (!triggerRef.current) return;
    openedByRef.current = by;
    setOpenedBy(by);
    setTriggerRect(triggerRef.current.getBoundingClientRect());
    setIsOpen(true);
    onOpenRef.current?.();
  }, []);

  const close = useCallback(
    (options: { refocus?: boolean } = {}) => {
      clearTimers();
      openedByRef.current = null;
      cardHovered.current = false;
      setOpenedBy(null);
      setIsOpen(false);
      setTriggerRect(null);
      if (options.refocus) triggerRef.current?.focus({ preventScroll: true });
    },
    [clearTimers],
  );

  const scheduleHoverClose = useCallback(() => {
    if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      if (openedByRef.current === 'hover' && !cardHovered.current) close();
    }, HOVER_CLOSE_GRACE_MS);
  }, [close]);

  useEffect(() => clearTimers, [clearTimers]);

  const onPointerEnter = useCallback(
    (e: React.PointerEvent) => {
      if (!hovers(e)) return;
      if (closeTimer.current !== null) {
        clearTimeout(closeTimer.current);
        closeTimer.current = null;
      }
      if (openedByRef.current !== null) return;
      if (hoverTimer.current !== null) clearTimeout(hoverTimer.current);
      hoverTimer.current = setTimeout(() => {
        hoverTimer.current = null;
        open('hover');
      }, HOVER_DELAY_MS);
    },
    [open, hovers],
  );

  const onPointerLeave = useCallback(
    (e: React.PointerEvent) => {
      if (!hovers(e)) return;
      if (hoverTimer.current !== null) {
        clearTimeout(hoverTimer.current);
        hoverTimer.current = null;
      }
      scheduleHoverClose();
    },
    [scheduleHoverClose, hovers],
  );

  const onClick = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      if (hoverTimer.current !== null) {
        clearTimeout(hoverTimer.current);
        hoverTimer.current = null;
      }
      if (!isOpen) {
        open('click');
      } else if (openedByRef.current === 'hover') {
        openedByRef.current = 'click';
        setOpenedBy('click');
        if (closeTimer.current !== null) {
          clearTimeout(closeTimer.current);
          closeTimer.current = null;
        }
      } else {
        close();
      }
    },
    [isOpen, open, close],
  );

  const onCardPointerEnter = useCallback((e: React.PointerEvent) => {
    if (!isMousePointer(e)) return;
    cardHovered.current = true;
    if (closeTimer.current !== null) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const onCardPointerLeave = useCallback(
    (e: React.PointerEvent) => {
      if (!isMousePointer(e)) return;
      cardHovered.current = false;
      scheduleHoverClose();
    },
    [scheduleHoverClose],
  );

  return {
    isOpen,
    openedBy,
    triggerRef,
    triggerRect,
    triggerProps: { onClick, onPointerEnter, onPointerLeave },
    cardProps: { onPointerEnter: onCardPointerEnter, onPointerLeave: onCardPointerLeave },
    close,
  };
}
