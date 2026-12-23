/**
 * The pictures of places a GM uploads (views and maps), kept as files on this computer:
 *
 *   POST /api/pictures          {imageBase64} -> {url}
 *   GET  /api/pictures/<name>   the picture
 *
 * A campaign holds only the link. A picture is named by what it shows, so the same one uploaded twice is one file, and
 * a link that has lost its file works again once the picture is uploaded again. Only PNG, JPEG and WebP bytes are kept,
 * and only this computer may use the routes. The folder is `~/.realmweaver/pictures`, or
 * `REALMWEAVER_PICTURES_DIR`.
 */
import type { IncomingMessage, ServerResponse } from 'http';
import type { Plugin, ViteDevServer } from 'vite';
import { createHash, randomUUID } from 'crypto';
import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import { homedir } from 'os';
import path from 'path';
import { isLocalRead, isLocalRequest, readBody } from './vite-plugin-ai-proxy';

const MAX_PICTURE_BYTES = 8 * 1024 * 1024;
const MAX_BODY = Math.ceil(MAX_PICTURE_BYTES / 3) * 4 + 1024;
const NAME = /^[0-9a-f]{64}\.(png|jpg|webp)$/;
const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

export const picturesFolder = (): string => process.env.REALMWEAVER_PICTURES_DIR || path.join(homedir(), '.realmweaver', 'pictures');

/** The kind of picture by its own bytes, never by a name. */
function kindOf(bytes: Buffer): string | null {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  return bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null;
}

/** Keeps a picture and answers its link, or null when the bytes are not one. */
export async function keepPicture(imageBase64: unknown, folder = picturesFolder()): Promise<string | null> {
  const bytes = Buffer.from(typeof imageBase64 === 'string' ? imageBase64 : '', 'base64');
  const kind = kindOf(bytes);
  if (!kind || bytes.length > MAX_PICTURE_BYTES) return null;
  const name = `${createHash('sha256').update(bytes).digest('hex')}.${kind}`;
  await mkdir(folder, { recursive: true, mode: 0o700 });
  // Written beside its place first, so a stopped write never leaves half a picture under its name.
  const partial = path.join(folder, `${name}.${randomUUID()}.partial`);
  await writeFile(partial, bytes, { mode: 0o600 });
  await rename(partial, path.join(folder, name));
  return `/api/pictures/${name}`;
}

function answer(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function servePicture(name: string, res: ServerResponse) {
  const kind = NAME.exec(name)?.[1];
  const bytes = kind && await readFile(path.join(picturesFolder(), name)).catch(() => null);
  if (!kind || !bytes) return answer(res, 404, { error: 'No such picture' });
  res.writeHead(200, {
    'Content-Type': TYPES[kind], 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff',
  });
  res.end(bytes);
}

async function takePicture(req: IncomingMessage, res: ServerResponse) {
  try {
    const body = JSON.parse(await readBody(req, MAX_BODY)) as { imageBase64?: unknown } | null;
    const url = await keepPicture(body?.imageBase64);
    if (url) answer(res, 200, { url });
    else answer(res, 422, { error: 'Pick a PNG, JPEG or WebP picture.' });
  } catch (error) {
    const status = (error as { status?: number }).status ?? (error instanceof SyntaxError ? 400 : 500);
    if (status === 413) res.on('finish', () => req.destroy());
    answer(res, status, { error: status === 413 ? 'That picture is larger than 8 MB. Pick a smaller one.' : 'The picture could not be saved. Try again.' });
  }
}

function registerPictureRoutes(server: { middlewares: { use: ViteDevServer['middlewares']['use'] } }) {
  server.middlewares.use('/api/pictures', (req, res) => {
    const reading = req.method === 'GET';
    if (!(reading ? isLocalRead(req) : isLocalRequest(req))) return answer(res, 403, { error: 'Origin not allowed' });
    if (reading) return void servePicture((req.url ?? '').replace(/^\//, '').split('?')[0], res);
    if (req.method === 'POST') return void takePicture(req, res);
    answer(res, 405, { error: 'Method not allowed' });
  });
}

export function picturesPlugin(): Plugin {
  return {
    name: 'realmweaver-pictures',
    apply: 'serve',
    configureServer: registerPictureRoutes,
    configurePreviewServer: registerPictureRoutes,
  };
}
