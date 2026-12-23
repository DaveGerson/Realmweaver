import React, { useSyncExternalStore } from 'react';

/**
 * Where RealmChat's launcher lives.
 *
 * The header renders `<RealmChatLauncherSlot />` in its always-visible right-hand
 * cluster and `RealmChatWidget` portals its launcher into it, so the launcher
 * never floats over a view's own controls (the running log,
 * a dialog's Send button). With no header mounted — a bare render in a test —
 * the widget falls back to its floating button.
 *
 * A tiny external store rather than a DOM id lookup: the header's ref callback
 * registers the element on mount and clears it on unmount, and the widget
 * re-renders through `useSyncExternalStore` either way.
 */
let slot: HTMLElement | null = null;
const listeners = new Set<() => void>();

function setSlot(el: HTMLElement | null) {
  if (slot === el) return;
  slot = el;
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSlot = () => slot;
const getServerSlot = () => null;

export function useRealmChatLauncherSlot(): HTMLElement | null {
  return useSyncExternalStore(subscribe, getSlot, getServerSlot);
}

export const RealmChatLauncherSlot: React.FC = () => (
  <span ref={setSlot} className="flex flex-shrink-0 items-center empty:hidden" />
);
