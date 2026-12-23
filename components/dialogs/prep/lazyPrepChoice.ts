const LAZY_PREP_KEY = 'realmweaver-lazy-prep';

/** Whether the GM last left Lazy prep on in this browser. */
export function readLazyPrepChoice(): boolean {
  try {
    return localStorage.getItem(LAZY_PREP_KEY) === 'on';
  } catch {
    return false; // storage can be blocked
  }
}

/** Keeps the Lazy prep choice for the next fresh session. */
export function rememberLazyPrepChoice(on: boolean): void {
  try {
    localStorage.setItem(LAZY_PREP_KEY, on ? 'on' : 'off');
  } catch {
    // Storage can be blocked or full; the choice still holds while the wizard is open.
  }
}
