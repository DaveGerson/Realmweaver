/**
 * utils/newId.ts — the page's one fresh random id: a lower-case RFC 4122 version 4 UUID.
 *
 * `crypto.randomUUID` exists only in a secure context (https, or http on 127.0.0.1 /
 * localhost). The page opened from a phone at `http://192.168.x.y` (trusted network mode) is
 * not one, and there a bare `crypto.randomUUID()` throws. So when it is missing the id is built
 * from `crypto.getRandomValues`, which every context has, in exactly the same format. Page
 * code never calls `crypto.randomUUID` itself (tests/secureContextApis.test.ts).
 */

/** A fresh lower-case v4 UUID, e.g. `3b241101-e2bb-4255-8caf-4136c566a962`. */
export function newId(): string {
  const api = globalThis.crypto;
  if (typeof api?.randomUUID === 'function') return api.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof api?.getRandomValues === 'function') api.getRandomValues(bytes);
  // Not reached in any browser the app supports (getRandomValues exists outside a secure
  // context too); kept so a page or test with no `crypto` at all still gets a well-formed id.
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10xx (RFC 4122)
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
