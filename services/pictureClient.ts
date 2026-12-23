/**
 * Keeps a picture a GM picked, and answers the link a record holds. A portrait or a crest is small and stays inside the
 * campaign, so it travels with an export. A place's picture is large: it is made smaller in the browser, which also
 * drops where and when a photo was taken, then saved on this computer by `vite-plugin-pictures.ts`.
 */
import { portraitFromFile, safePortraitUrl } from '@/utils/portraitUrl';

/** The longest side kept: enough for the small words on a map. */
const PLACE_EDGE = 3000;
const NOT_SAVED = 'The picture could not be saved. Try again.';

async function smaller(file: File): Promise<string> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file);
  } catch {
    throw new Error('Pick a PNG, JPEG or WebP picture.');
  }
  const scale = Math.min(1, PLACE_EDGE / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return canvas.toDataURL('image/webp', 0.88).split(',')[1];
}

async function keep(imageBase64: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch('/api/pictures', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imageBase64 }), signal,
  });
  const answer = await response.json().catch(() => null) as { url?: unknown; error?: unknown } | null;
  const url = safePortraitUrl(answer?.url);
  if (response.ok && url) return url;
  throw new Error(typeof answer?.error === 'string' ? answer.error : NOT_SAVED);
}

export const pictures = {
  keepPortrait: (file: File): Promise<string> => portraitFromFile(file),
  keepPlacePicture: async (file: File, signal?: AbortSignal): Promise<string> => keep(await smaller(file), signal),
};
