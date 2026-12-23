import { parseAppUrl } from './appRoutes';

/**
 * On the first page load of a tab's session, at the app's root address, someone who already has campaigns sees the
 * title first, with the way back to the campaign they had open. `index.tsx` decides it once, before React renders;
 * using a door ends it for the rest of the page load.
 */

/** sessionStorage: set once a page of this tab's session has loaded. */
const SESSION_MARK_KEY = 'realmweaver-session-begun';

let held = false;
const listeners = new Set<() => void>();

function setHeld(next: boolean): void {
  if (held === next) return;
  held = next;
  listeners.forEach((listener) => listener());
}

/** Never throws: a browser that blocks storage simply opens without the title. */
export function beginSession(): void {
  try {
    const session = window.sessionStorage;
    const firstLoad = session.getItem(SESSION_MARK_KEY) === null;
    session.setItem(SESSION_MARK_KEY, '1');
    // A storage that cannot keep the mark would otherwise make every load a first one.
    const kept = session.getItem(SESSION_MARK_KEY) === '1';
    setHeld(firstLoad && kept && (parseAppUrl(window.location.pathname)?.kind ?? 'root') === 'root');
  } catch {
    held = false;
  }
}

export function titleHeld(): boolean {
  return held;
}

export function subscribeTitleHold(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A door was used, ending the title for this page load. */
export function releaseTitle(): void {
  setHeld(false);
}
