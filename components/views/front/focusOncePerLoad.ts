import React, { useEffect, useRef } from 'react';

/** One door takes the focus once, on the first title a page load shows. */
let titleFocusTaken = false;

export function resetTitleFocusForTests(): void {
  titleFocusTaken = false;
}

/** Room kept under a door brought into view, so its focus ring shows whole. */
const REVEAL_ROOM_PX = 24;

/** Scrolls the title's own scroller, never the page, so Enter never presses a door nobody can see. */
function revealInScroller(door: HTMLElement): void {
  const scroller = door.closest('main');
  if (!scroller) return;
  const below = door.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom;
  if (below > 0) scroller.scrollTo({ top: scroller.scrollTop + below + REVEAL_ROOM_PX });
}

/** Focuses `target` once per page load, in the next frame, and only when nothing else has focus by then. */
export function useFocusOncePerLoad(target: React.RefObject<HTMLElement | null>): void {
  const tookFlag = useRef(false);
  useEffect(() => {
    if (!tookFlag.current) {
      if (titleFocusTaken) return undefined;
      titleFocusTaken = true;
      tookFlag.current = true;
    }
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body && active !== document.documentElement) return;
      const door = target.current;
      if (!door) return;
      door.focus({ preventScroll: true });
      revealInScroller(door);
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
}
