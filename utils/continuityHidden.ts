/** The continuity findings a GM hid, for each campaign, on this device. A finding is known by its `issueKey`. */
const CONTINUITY_HIDDEN_STORAGE_KEY = 'realmweaver-continuity-hidden';

/** Everything stored, by campaign id; nothing when browser storage is unavailable or holds something else. */
function stored(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(CONTINUITY_HIDDEN_STORAGE_KEY) ?? '{}');
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

/** The findings hidden in a campaign. */
export function hiddenIssues(campaignId: string): ReadonlySet<string> {
  const keys = stored()[campaignId];
  return new Set(Array.isArray(keys) ? keys.filter((key): key is string => typeof key === 'string') : []);
}

/** Remembers the findings hidden in a campaign, in place of the ones before. */
export function saveHiddenIssues(campaignId: string, keys: ReadonlySet<string>): void {
  const all = stored();
  if (keys.size > 0) all[campaignId] = [...keys];
  else delete all[campaignId];
  try {
    window.localStorage.setItem(CONTINUITY_HIDDEN_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // The checker still hides them while it is open.
  }
}

/** Forgets the hidden findings a check no longer makes, so each is listed should its problem come back. */
export function forgetSolvedIssues(campaignId: string, found: ReadonlySet<string>): void {
  const hidden = hiddenIssues(campaignId);
  const still = new Set([...hidden].filter(key => found.has(key)));
  if (still.size < hidden.size) saveHiddenIssues(campaignId, still);
}
