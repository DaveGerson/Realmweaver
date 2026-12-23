/** Lets an open screen with unsaved work ask before something outside it takes the GM to another page. */

import { matchShortcut } from './keyboardShortcuts';

interface LeaveGuard {
  isUnsaved: () => boolean;
  /** Puts the question to the GM, and calls `leave` only if they agree. */
  ask: (leave: () => void) => void;
}

/** The open screen, and its address, which Back has already left by the time the browser says so. */
let holder: (LeaveGuard & { state: unknown; url: string }) | null = null;

/** For a control about to leave the page: true when the open screen took `leave` over and is asking about it. */
export function leaveHeld(leave: () => void): boolean {
  if (!holder?.isUnsaved()) return false;
  holder.ask(leave);
  return true;
}

/** Puts the screen's address back on top. One step back from there is where Back, or Forward, was going. */
function holdBack(event: PopStateEvent): void {
  if (!holder?.isUnsaved()) return;
  event.stopImmediatePropagation();
  window.history.pushState(holder.state, '', holder.url);
  holder.ask(() => window.history.back());
}

// Added as this module loads, before the app mounts: Chromium calls the window's own listeners in the order they were
// added, capture or not, and the app's popstate listeners change the page.
if (typeof window !== 'undefined') window.addEventListener('popstate', holdBack, true);

/** Holds the page for a screen until the returned function is called. Call it once the address has settled. */
export function holdPage(guard: LeaveGuard): () => void {
  const held = { ...guard, state: window.history.state as unknown, url: window.location.href };
  holder = held;
  // A reload or a closed tab can only get the browser's own question.
  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (guard.isUnsaved()) event.preventDefault();
  };
  // "New entity" clears the selection behind the screen, which can close it. App skips a key already used.
  const onKeyDown = (event: KeyboardEvent) => {
    if (matchShortcut(event) === 'new-entity' && guard.isUnsaved()) event.preventDefault();
  };
  window.addEventListener('beforeunload', onBeforeUnload);
  window.addEventListener('keydown', onKeyDown, true);
  return () => {
    if (holder === held) holder = null;
    window.removeEventListener('beforeunload', onBeforeUnload);
    window.removeEventListener('keydown', onKeyDown, true);
  };
}
