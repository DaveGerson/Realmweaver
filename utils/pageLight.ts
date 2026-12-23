import { useSyncExternalStore } from 'react';

/** Light (paper) or dark (candlelight): the viewer's own choice for the phone and tablet pages, kept on this device. */
export type PageLightChoice = 'light' | 'dark';

export const PAGE_LIGHT_KEY = 'realmweaver-page-light';
export const DEFAULT_PAGE_LIGHT: PageLightChoice = 'light';

const listeners = new Set<() => void>();
/** Used only when the browser refuses to store the choice. */
let unsaved: PageLightChoice | null = null;

export function pageLight(): PageLightChoice {
  if (unsaved) return unsaved;
  try {
    return localStorage.getItem(PAGE_LIGHT_KEY) === 'dark' ? 'dark' : DEFAULT_PAGE_LIGHT;
  } catch {
    return DEFAULT_PAGE_LIGHT;
  }
}

/** Keeps menus and dialogs, which render outside the app's root, on the same light. */
export function applyPageLightToDocument(light: PageLightChoice): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.light = light;
  document.documentElement.dataset.folioPolarity = light;
}

export function savePageLight(light: PageLightChoice): void {
  try {
    localStorage.setItem(PAGE_LIGHT_KEY, light);
    unsaved = null;
  } catch {
    unsaved = light;
  }
  listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent): void {
  if (event.key === null || event.key === PAGE_LIGHT_KEY) listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', onStorage);
  };
}

export function usePageLight(): PageLightChoice {
  return useSyncExternalStore(subscribe, pageLight, () => DEFAULT_PAGE_LIGHT);
}
