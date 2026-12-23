/**
 * A portrait or a crest is a small picture kept inside the campaign itself, so it travels with an export and no other
 * site learns who opens the page. A place's picture is larger: the campaign holds a link to its file on this computer
 * (`vite-plugin-pictures.ts`).
 */
const KEPT = /^\/api\/pictures\/[0-9a-f]{64}\.(?:png|jpg|webp)$/;
const PICTURE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
/** A saved portrait is at most this long, so a party's pictures do not fill the browser's storage. */
const MAX_URL_CHARS = 120_000;
/** Large enough for the head of a person's page. */
const EDGE = 480;

/** `raw` when it is a picture a portrait may have, else null. */
export function safePortraitUrl(raw: unknown): string | null {
  return typeof raw === 'string' && raw.length <= MAX_URL_CHARS && (PICTURE.test(raw) || KEPT.test(raw)) ? raw : null;
}

/** Whether a link names a file on this computer, which an exported campaign leaves behind. */
export const isKeptPicture = (raw: unknown): raw is string => typeof raw === 'string' && KEPT.test(raw);

/** A picked picture as a small square portrait, cropped toward the top, where a face usually is. */
export async function portraitFromFile(file: File): Promise<string> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file);
  } catch {
    throw new Error('This picture could not be read. Choose a PNG, JPEG or WebP image.');
  }
  const side = Math.min(picture.width, picture.height);
  const canvas = document.createElement('canvas');
  canvas.width = EDGE;
  canvas.height = EDGE;
  canvas.getContext('2d')!.drawImage(
    picture, (picture.width - side) / 2, (picture.height - side) * 0.2, side, side, 0, 0, EDGE, EDGE,
  );
  picture.close();
  const url = safePortraitUrl(canvas.toDataURL('image/jpeg', 0.82));
  if (!url) throw new Error('This picture could not be made small enough to save. Choose another.');
  return url;
}
