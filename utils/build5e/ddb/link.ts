/** Use only the numeric character ID. The browser never follows a supplied URL. */
const DIGITS_ONLY = /^[1-9]\d{0,14}$/;
const SHEET_PATH = /^\/characters\/([1-9]\d{0,14})\/?$/;
const PROFILE_PATH = /^\/profile\/[^/]+\/characters\/([1-9]\d{0,14})\/?$/;
const API_PATH = /^\/character\/v5\/character\/([1-9]\d{0,14})\/?$/;

function fromPath(url: URL): string | null {
  if (url.hostname === 'ddb.ac') return SHEET_PATH.exec(url.pathname)?.[1] ?? null;
  if (url.hostname === 'character-service.dndbeyond.com') return API_PATH.exec(url.pathname)?.[1] ?? null;
  if (url.hostname !== 'dndbeyond.com' && url.hostname !== 'www.dndbeyond.com') return null;
  return SHEET_PATH.exec(url.pathname)?.[1] ?? PROFILE_PATH.exec(url.pathname)?.[1] ?? null;
}

/** Accept a numeric ID or a supported HTTPS character link. */
export function parseDdbCharacterId(raw: string): string | null {
  const trimmed = raw.trim();
  if (DIGITS_ONLY.test(trimmed)) return trimmed;
  if (!/^https:\/\//i.test(trimmed) || /\.\.|\\|%2e/i.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    if (url.username || url.password || url.port) return null;
    return fromPath(url);
  } catch {
    return null;
  }
}
