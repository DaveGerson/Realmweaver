import type { Campaign } from '../types/index';

/** When each campaign was last open on this device. It orders the library; losing it loses nothing else. */
const LAST_OPENED_KEY = 'realmweaver-last-opened';
const LIBRARY_SORT_KEY = 'realmweaver-library-sort';

export type LibrarySort = 'opened' | 'name';

export const LIBRARY_SORT_OPTIONS: ReadonlyArray<{ value: LibrarySort; label: string }> = [
  { value: 'opened', label: 'Recently opened first' },
  { value: 'name', label: 'By name' },
];

export function readLastOpened(): Record<string, number> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(LAST_OPENED_KEY) ?? '{}');
    if (!saved || typeof saved !== 'object') return {};
    return Object.fromEntries(Object.entries(saved).filter(([, at]) => typeof at === 'number' && Number.isFinite(at)));
  } catch {
    return {};
  }
}

export function noteOpened(id: string, at: number = Date.now()): void {
  try {
    localStorage.setItem(LAST_OPENED_KEY, JSON.stringify({ ...readLastOpened(), [id]: at }));
  } catch {
    // Without storage the library falls back to names.
  }
}

export function readLibrarySort(): LibrarySort {
  try {
    return localStorage.getItem(LIBRARY_SORT_KEY) === 'name' ? 'name' : 'opened';
  } catch {
    return 'opened';
  }
}

export function saveLibrarySort(sort: LibrarySort): void {
  try {
    localStorage.setItem(LIBRARY_SORT_KEY, sort);
  } catch {
    // The choice still holds for this visit.
  }
}

/** Newest opened first when asked, then by name. */
export function sortCampaigns(campaigns: Campaign[], sort: LibrarySort, opened: Record<string, number>): Campaign[] {
  return [...campaigns].sort((a, b) =>
    (sort === 'opened' ? (opened[b.id] ?? 0) - (opened[a.id] ?? 0) : 0) ||
    a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id));
}
