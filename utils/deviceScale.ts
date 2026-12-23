/**
 * deviceScale.ts — Multi-device form-factor detection (`mobile`, `foldable`, `tablet`, `laptop`)
 * and independent per-form-factor UI scaling (`85%`..`115%`).
 *
 * Stored in `localStorage` under `realmweaver-device-scale`.
 *
 * Snapshot & DOM guarantees:
 * - `deviceScalePrefs()` caches the last raw JSON string alongside a frozen normalized snapshot so
 *   repeated reads return the exact same object reference for `useSyncExternalStore`.
 * - Every read checks `localStorage.getItem(DEVICE_SCALE_STORAGE_KEY)` fresh, so clearing storage
 *   immediately restores `DEFAULT_DEVICE_SCALE_PREFS`.
 * - Blocked or unavailable `localStorage` falls back to in-memory state without throwing.
 * - `applyDeviceUiScaleToDocument()` sets `data-device-form` and `data-ui-scale` on `<html>`, and
 *   only mutates `documentElement.style.fontSize` when an active scale != 100% (or to clear a scale
 *   previously applied by this module), preserving browser-level accessibility root font sizes.
 */
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';

export const DEVICE_SCALE_STORAGE_KEY = 'realmweaver-device-scale';

/** The rendered size of 1rem, including the text size setting. */
export function rootFontPx(): number {
  const size = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(size) && size > 0 ? size : 16;
}

/** A keyboard can cover the page without resizing it. Ignore pinch zoom and rounding. */
export function hasViewportOverlay(viewport: VisualViewport, layoutHeight: number): boolean {
  return (viewport.scale ?? 1) === 1 && viewport.height < layoutHeight - 1;
}

export const DEVICE_FORM_FACTORS = ['mobile', 'foldable', 'tablet', 'laptop'] as const;
export type DeviceFormFactor = (typeof DEVICE_FORM_FACTORS)[number];
export type DeviceFormFactorChoice = 'auto' | DeviceFormFactor;

export const UI_SCALE_PRESETS = [85, 92, 100, 108, 115] as const;
export type UiScalePreset = (typeof UI_SCALE_PRESETS)[number];

export const DEVICE_FORM_FACTOR_LABELS: Readonly<Record<DeviceFormFactor, string>> = Object.freeze({
  mobile: 'Mobile',
  foldable: 'Foldable',
  tablet: 'Tablet',
  laptop: 'Laptop',
});

export interface DeviceScalePrefs {
  /** `'auto'` detects from viewport dimensions; explicit value pins a device profile. */
  formFactorOverride: DeviceFormFactorChoice;
  /** Independent UI scale percentage (`85`..`115`, default `100`) remembered per form factor. */
  scales: Readonly<Record<DeviceFormFactor, number>>;
}

export interface ResolvedDeviceScaleState {
  detectedFormFactor: DeviceFormFactor;
  activeFormFactor: DeviceFormFactor;
  formFactorOverride: DeviceFormFactorChoice;
  effectiveScalePct: number;
  scales: Readonly<Record<DeviceFormFactor, number>>;
}

export const DEFAULT_DEVICE_SCALES: Readonly<Record<DeviceFormFactor, number>> = Object.freeze({
  mobile: 100,
  foldable: 100,
  tablet: 100,
  laptop: 100,
});

export const DEFAULT_DEVICE_SCALE_PREFS: DeviceScalePrefs = Object.freeze({
  formFactorOverride: 'auto',
  scales: DEFAULT_DEVICE_SCALES,
});

const MIN_UI_SCALE_PCT = 75;
const MAX_UI_SCALE_PCT = 130;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function isDeviceFormFactor(value: unknown): value is DeviceFormFactor {
  return (
    value === 'mobile' || value === 'foldable' || value === 'tablet' || value === 'laptop'
  );
}

export function isDeviceFormFactorChoice(value: unknown): value is DeviceFormFactorChoice {
  return value === 'auto' || isDeviceFormFactor(value);
}

function normalizeScalePct(value: unknown, fallback = 100): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const rounded = Math.round(value);
  if (rounded < MIN_UI_SCALE_PCT) return MIN_UI_SCALE_PCT;
  if (rounded > MAX_UI_SCALE_PCT) return MAX_UI_SCALE_PCT;
  return rounded;
}

/**
 * Classifies a viewport into one of the 4 explicit device form factors:
 * - `mobile`: `widthPx < 600` OR `(Math.min(widthPx, heightPx) < 500 && Math.max(widthPx, heightPx) <= 960)`
 *   (phones in portrait/landscape & folded outer cover screens, e.g. `360–430px`, `844x390`).
 * - `foldable`: `600 <= widthPx < 960 && 0.78 <= aspect <= 1.45`
 *   (near-square unfolded inner displays such as Galaxy Z Fold `673x841`, `717x841`, `717x512`,
 *   Pixel Fold `768x840`, `786x653`, `841x700`, Surface Duo).
 * - `tablet`: `(600 <= widthPx < 960 && outside foldable aspect)` OR `(960 <= widthPx < 1024)`
 *   (portrait/landscape tablets such as iPad `768x1024`, `820x1180`, `980x800`).
 * - `laptop`: `widthPx >= 1024` (laptops & desktop monitors from `1024x768` up to `2560x1440+`).
 */
export function detectDeviceFormFactor(widthPx: number, heightPx: number): DeviceFormFactor {
  if (!Number.isFinite(widthPx) || widthPx <= 0) return 'laptop';
  const safeHeight = Number.isFinite(heightPx) && heightPx > 0 ? heightPx : 900;
  if (Math.min(widthPx, safeHeight) < 500 && Math.max(widthPx, safeHeight) <= 960) {
    return 'mobile';
  }
  if (widthPx < 600) return 'mobile';
  const aspectRatio = widthPx / safeHeight;
  if (widthPx >= 600 && widthPx < 960) {
    return aspectRatio >= 0.78 && aspectRatio <= 1.45 ? 'foldable' : 'tablet';
  }
  if (widthPx < 1024) return 'tablet';
  return 'laptop';
}

export function readViewportDimensions(): { widthPx: number; heightPx: number } {
  if (typeof window === 'undefined') {
    return { widthPx: 1440, heightPx: 900 };
  }
  const widthPx =
    Number.isFinite(window.innerWidth) && window.innerWidth > 0 ? window.innerWidth : 1024;
  const heightPx =
    Number.isFinite(window.innerHeight) && window.innerHeight > 0 ? window.innerHeight : 768;
  return { widthPx, heightPx };
}

export function readViewportFormFactor(): DeviceFormFactor {
  const { widthPx, heightPx } = readViewportDimensions();
  return detectDeviceFormFactor(widthPx, heightPx);
}

function normalizeDeviceScalePrefs(raw: unknown): DeviceScalePrefs {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_DEVICE_SCALE_PREFS;
  const record = raw as Record<string, unknown>;
  const formFactorOverride: DeviceFormFactorChoice = isDeviceFormFactorChoice(
    record.formFactorOverride,
  )
    ? record.formFactorOverride
    : DEFAULT_DEVICE_SCALE_PREFS.formFactorOverride;

  const rawScales =
    typeof record.scales === 'object' && record.scales !== null
      ? (record.scales as Record<string, unknown>)
      : {};

  const scales: Readonly<Record<DeviceFormFactor, number>> = Object.freeze({
    mobile: normalizeScalePct(rawScales.mobile, DEFAULT_DEVICE_SCALES.mobile),
    foldable: normalizeScalePct(rawScales.foldable, DEFAULT_DEVICE_SCALES.foldable),
    tablet: normalizeScalePct(rawScales.tablet, DEFAULT_DEVICE_SCALES.tablet),
    laptop: normalizeScalePct(rawScales.laptop, DEFAULT_DEVICE_SCALES.laptop),
  });

  const normalized: DeviceScalePrefs = {
    formFactorOverride,
    scales,
  };
  if (countNonDefaultDeviceScalePrefs(normalized) === 0) {
    return DEFAULT_DEVICE_SCALE_PREFS;
  }
  return Object.freeze(normalized);
}

let cachedRaw: string | null = null;
let cachedSnapshot: DeviceScalePrefs = DEFAULT_DEVICE_SCALE_PREFS;
let memoryFallback: DeviceScalePrefs | null = null;

const listeners = new Set<() => void>();
let storageEventAttached = false;

function notifyListeners(): void {
  listeners.forEach((listener) => listener());
}

function handleWindowStorage(event: StorageEvent): void {
  if (event.key === null || event.key === DEVICE_SCALE_STORAGE_KEY) {
    memoryFallback = null;
    applyDeviceUiScaleToDocument();
    notifyListeners();
  }
}

function syncWindowStorageListener(): void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  if (listeners.size > 0 && !storageEventAttached) {
    window.addEventListener('storage', handleWindowStorage);
    storageEventAttached = true;
  } else if (listeners.size === 0 && storageEventAttached) {
    window.removeEventListener('storage', handleWindowStorage);
    storageEventAttached = false;
  }
}

/** Reads and normalizes device scale prefs directly from `localStorage` (referentially cached). */
export function readDeviceScalePrefs(): DeviceScalePrefs {
  try {
    const raw = storage()?.getItem(DEVICE_SCALE_STORAGE_KEY) ?? null;
    if (!raw) {
      cachedRaw = null;
      cachedSnapshot = DEFAULT_DEVICE_SCALE_PREFS;
      return DEFAULT_DEVICE_SCALE_PREFS;
    }
    if (raw === cachedRaw) return cachedSnapshot;
    const parsed: unknown = JSON.parse(raw);
    const next = normalizeDeviceScalePrefs(parsed);
    cachedRaw = raw;
    cachedSnapshot = next;
    return next;
  } catch {
    cachedRaw = null;
    cachedSnapshot = DEFAULT_DEVICE_SCALE_PREFS;
    return DEFAULT_DEVICE_SCALE_PREFS;
  }
}

/** Current device scale prefs for this page (including in-memory fallback if storage threw). */
export function deviceScalePrefs(): DeviceScalePrefs {
  if (memoryFallback !== null) return memoryFallback;
  return readDeviceScalePrefs();
}

export interface DeviceScalePatch {
  formFactorOverride?: DeviceFormFactorChoice;
  scales?: Partial<Record<DeviceFormFactor, number>>;
}

/** Updates device profile override and/or per-device scale percentages, applies to `<html>`, and notifies views. */
export function saveDeviceScalePrefs(patch: DeviceScalePatch): DeviceScalePrefs {
  const current = deviceScalePrefs();
  const next = normalizeDeviceScalePrefs({
    formFactorOverride: patch.formFactorOverride ?? current.formFactorOverride,
    scales: {
      ...current.scales,
      ...(patch.scales ?? {}),
    },
  });

  if (next === DEFAULT_DEVICE_SCALE_PREFS) {
    memoryFallback = null;
    cachedRaw = null;
    cachedSnapshot = DEFAULT_DEVICE_SCALE_PREFS;
    try {
      storage()?.removeItem(DEVICE_SCALE_STORAGE_KEY);
    } catch {
      // Blocked storage: in-memory defaults already restored.
    }
  } else {
    const serialized = JSON.stringify(next);
    try {
      const store = storage();
      if (!store) {
        memoryFallback = next;
      } else {
        store.setItem(DEVICE_SCALE_STORAGE_KEY, serialized);
        memoryFallback = null;
        cachedRaw = serialized;
        cachedSnapshot = next;
      }
    } catch {
      memoryFallback = next;
    }
  }

  applyDeviceUiScaleToDocument();
  notifyListeners();
  return next;
}

/** Sets UI scale percentage for a specific form factor (defaults to the currently active form factor). */
export function setDeviceUiScale(
  scalePct: number,
  targetFormFactor?: DeviceFormFactor,
): DeviceScalePrefs {
  const target = targetFormFactor ?? resolveDeviceScaleState().activeFormFactor;
  return saveDeviceScalePrefs({
    scales: { [target]: scalePct },
  });
}

/** Sets `'auto'` or an explicit form-factor profile (`'mobile' | 'foldable' | 'tablet' | 'laptop'`). */
export function setDeviceFormFactorOverride(
  formFactorOverride: DeviceFormFactorChoice,
): DeviceScalePrefs {
  return saveDeviceScalePrefs({ formFactorOverride });
}

/** Resets all device profile and per-device UI scale settings back to defaults and updates `<html>`. */
export function resetDeviceScalePrefs(): void {
  memoryFallback = null;
  cachedRaw = null;
  cachedSnapshot = DEFAULT_DEVICE_SCALE_PREFS;
  try {
    storage()?.removeItem(DEVICE_SCALE_STORAGE_KEY);
  } catch {
    // Blocked storage: in-memory state is already reset.
  }
  applyDeviceUiScaleToDocument();
  notifyListeners();
}

/** Counts how many device-scale preferences differ from `DEFAULT_DEVICE_SCALE_PREFS`. */
export function countNonDefaultDeviceScalePrefs(
  prefs: Pick<DeviceScalePrefs, 'formFactorOverride' | 'scales'> = deviceScalePrefs(),
): number {
  let count = prefs.formFactorOverride !== DEFAULT_DEVICE_SCALE_PREFS.formFactorOverride ? 1 : 0;
  for (const ff of DEVICE_FORM_FACTORS) {
    if (prefs.scales[ff] !== DEFAULT_DEVICE_SCALES[ff]) count += 1;
  }
  return count;
}

/** Resolves detected form factor, active form factor, and effective UI scale percentage. */
export function resolveDeviceScaleState(
  prefs: DeviceScalePrefs = deviceScalePrefs(),
  viewportWidth?: number,
  viewportHeight?: number,
): ResolvedDeviceScaleState {
  const dims =
    viewportWidth !== undefined && viewportHeight !== undefined
      ? { widthPx: viewportWidth, heightPx: viewportHeight }
      : readViewportDimensions();
  const detectedFormFactor = detectDeviceFormFactor(dims.widthPx, dims.heightPx);
  const activeFormFactor =
    prefs.formFactorOverride === 'auto' ? detectedFormFactor : prefs.formFactorOverride;
  const effectiveScalePct = normalizeScalePct(prefs.scales[activeFormFactor], 100);
  return {
    detectedFormFactor,
    activeFormFactor,
    formFactorOverride: prefs.formFactorOverride,
    effectiveScalePct,
    scales: prefs.scales,
  };
}

/** Applies `data-device-form`, `data-ui-scale`, and scaled root `fontSize` onto `<html>`. */
export function applyDeviceUiScaleToDocument(
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
): ResolvedDeviceScaleState {
  const resolved = resolveDeviceScaleState();
  const root = doc?.documentElement;
  if (!root) return resolved;

  root.dataset.deviceForm = resolved.activeFormFactor;
  root.dataset.uiScale = String(resolved.effectiveScalePct);

  if (resolved.effectiveScalePct !== 100) {
    const px = Number(((16 * resolved.effectiveScalePct) / 100).toFixed(2));
    root.style.fontSize = `${px}px`;
    root.dataset.uiScaleApplied = 'true';
  } else if (root.dataset.uiScaleApplied === 'true') {
    root.style.fontSize = '';
    delete root.dataset.uiScaleApplied;
  }

  return resolved;
}

/** Subscribes to device-scale store updates on this page and cross-tab `storage` events. */
export function subscribeDeviceScalePrefs(listener: () => void): () => void {
  listeners.add(listener);
  syncWindowStorageListener();
  return () => {
    listeners.delete(listener);
    syncWindowStorageListener();
  };
}

/** Installs global viewport resize + store synchronization for `index.tsx` boot. */
export function installDeviceUiScale(): () => void {
  applyDeviceUiScaleToDocument();
  const sync = () => {
    applyDeviceUiScaleToDocument();
  };
  const unsubscribeStore = subscribeDeviceScalePrefs(sync);
  if (typeof window === 'undefined') return unsubscribeStore;
  window.addEventListener('resize', sync);
  window.addEventListener('orientationchange', sync);
  window.visualViewport?.addEventListener('resize', sync);
  return () => {
    unsubscribeStore();
    window.removeEventListener('resize', sync);
    window.removeEventListener('orientationchange', sync);
    window.visualViewport?.removeEventListener('resize', sync);
  };
}

/** React hook returning reactive `DeviceScalePrefs` via `useSyncExternalStore`. */
export function useDeviceScalePrefs(): DeviceScalePrefs {
  return useSyncExternalStore(
    subscribeDeviceScalePrefs,
    deviceScalePrefs,
    () => DEFAULT_DEVICE_SCALE_PREFS,
  );
}

/**
 * React hook that keeps `<html>` synchronized (`data-device-form`, `data-ui-scale`, root `fontSize`)
 * and returns the live resolved form-factor + scale state across store and viewport resize events.
 */
export function useApplyDeviceUiScale(): ResolvedDeviceScaleState {
  const prefs = useDeviceScalePrefs();
  const [viewport, setViewport] = useState(() => readViewportDimensions());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      const next = readViewportDimensions();
      setViewport((current) =>
        current.widthPx === next.widthPx && current.heightPx === next.heightPx ? current : next,
      );
      applyDeviceUiScaleToDocument();
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
    };
  }, []);

  useLayoutEffect(() => {
    applyDeviceUiScaleToDocument();
  }, [prefs, viewport.widthPx, viewport.heightPx]);

  return resolveDeviceScaleState(prefs, viewport.widthPx, viewport.heightPx);
}

export const useDeviceScaleState = useApplyDeviceUiScale;
