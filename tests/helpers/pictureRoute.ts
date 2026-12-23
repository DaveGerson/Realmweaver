/** Plays what keeping a place's picture needs and jsdom lacks: a canvas, and the app's own `/api/pictures` route. */
import { vi } from 'vitest';

const SMALLER = btoa('smaller');

/** Each picture sent is answered with `link(n)`, n counting from 1. Undo with `vi.unstubAllGlobals` and `vi.restoreAllMocks`. */
export function playPictureRoute(link: (n: number) => string): { url: string; body: Record<string, unknown> }[] {
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('createImageBitmap', async () => ({ width: 640, height: 400, close: () => {} }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => {} } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(`data:image/webp;base64,${SMALLER}`);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body ?? '{}')) });
    return new Response(JSON.stringify({ url: link(sent.length) }), { status: 200 });
  }));
  return sent;
}
/** What the route is sent for any picture here. */
export const SENT_PICTURE = { url: '/api/pictures', body: { imageBase64: SMALLER } };
