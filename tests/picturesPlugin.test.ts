/** The pictures of places, kept as files on this computer (`vite-plugin-pictures.ts`). */
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { picturesPlugin } from '../vite-plugin-pictures';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
let folder: string;
let server: http.Server;
let base: string;

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'rw-pictures-'));
  vi.stubEnv('REALMWEAVER_PICTURES_DIR', folder);
  let handle: (req: http.IncomingMessage, res: http.ServerResponse) => void = () => {};
  const plugin = picturesPlugin() as unknown as { configureServer: (at: unknown) => void };
  plugin.configureServer({ middlewares: { use: (_route: string, take: typeof handle) => { handle = take; } } });
  server = http.createServer((req, res) => {
    req.url = req.url!.replace('/api/pictures', ''); // as the dev server hands it on
    handle(req, res);
  });
  await new Promise<void>((ready) => { server.listen(0, '127.0.0.1', ready); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await new Promise((done) => { server.close(done); });
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});

const post = (imageBase64: unknown, headers: Record<string, string> = {}) => fetch(`${base}/api/pictures`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...headers }, body: JSON.stringify({ imageBase64 }),
});

it('keeps a picture once, and gives it back at its link', async () => {
  const { url } = await (await post(PNG.toString('base64'))).json() as { url: string };
  expect(url).toMatch(/^\/api\/pictures\/[0-9a-f]{64}\.png$/);
  expect(await (await post(PNG.toString('base64'))).json()).toEqual({ url });
  expect(await readdir(folder)).toHaveLength(1);
  const shown = await fetch(base + url);
  expect(shown.headers.get('content-type')).toBe('image/png');
  expect(Buffer.from(await shown.arrayBuffer())).toEqual(PNG);
});

it('keeps one picture sent several times at once', async () => {
  const answers = await Promise.all(Array.from({ length: 8 }, () => post(PNG.toString('base64'))));
  expect(answers.map(({ status }) => status)).toEqual(Array(8).fill(200));
  expect(await readdir(folder)).toHaveLength(1);
});

it('keeps nothing that is not a picture', async () => {
  for (const words of [Buffer.from('<svg onload="x">').toString('base64'), '', null, 7]) expect((await post(words)).status).toBe(422);
  expect(await readdir(folder)).toEqual([]);
});

it('gives out nothing but its own pictures', async () => {
  for (const name of ['nope', '..%2Fpackage.json', `${'a'.repeat(64)}.png`, `${'a'.repeat(64)}.svg`]) {
    expect((await fetch(`${base}/api/pictures/${name}`)).status).toBe(404);
  }
});

it('refuses another site', async () => {
  expect((await post(PNG.toString('base64'), { Origin: 'https://example.com' })).status).toBe(403);
  expect(await readdir(folder)).toEqual([]);
});
