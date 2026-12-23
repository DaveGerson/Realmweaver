/**
 * Local routes for importing character sheets, with no AI:
 *
 *   POST /api/sheets/ddb        {characterId} -> a public D&D Beyond character as JSON
 *   POST /api/sheets/pdf-pages  {pdfBase64}   -> {pages, sha256}: each page's text from `pdftotext -raw`
 *
 * Both share the AI proxy's local-request check. The lookup takes only a numeric id and follows no redirect,
 * so no page can point it at another address. The PDF lives in a private temp folder that is deleted when the
 * request ends. Nothing is stored or logged. A refusal is `{error, code, reason?}` with a sentence for the GM.
 */
import type { IncomingMessage, ServerResponse } from 'http';
import type { Plugin, ViteDevServer } from 'vite';
import { spawn } from 'child_process';
import { createHash } from 'crypto';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { isLocalRequest, readBody } from './vite-plugin-ai-proxy';

const DDB_URL = 'https://character-service.dndbeyond.com/character/v5/character/';
const DDB_TIMEOUT_MS = 15_000;
const MAX_DDB_BYTES = 8 * 1024 * 1024;

const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_PDF_BODY = Math.ceil(MAX_PDF_BYTES / 3) * 4 + 64 * 1024;
const MAX_PAGES = 40;
const MAX_PAGE_TEXT_BYTES = 2 * 1024 * 1024;
const PDF_DEADLINE_MS = 60_000;

class Refusal extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly reason?: string) {
    super(message);
  }
}

const unavailable = (message = "D&D Beyond didn't return a usable sheet. Try a saved JSON file or export a PDF.") =>
  new Refusal(502, 'ddb_unavailable', message);
const unreadable = (reason: string, message: string) => new Refusal(422, 'pdf_unreadable', message, reason);

/** A public sheet, checked to be the character that was asked for. */
export async function fetchPublicSheet(characterId: unknown, fetchImpl: typeof fetch = fetch): Promise<unknown> {
  if (typeof characterId !== 'string' || !/^[1-9]\d{0,14}$/.test(characterId)) {
    throw new Refusal(400, 'bad_request', 'Send a numeric D&D Beyond character ID.');
  }
  let response: Response;
  let text: string;
  try {
    response = await fetchImpl(`${DDB_URL}${characterId}?includeCustomItems=true`, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(DDB_TIMEOUT_MS),
    });
    if ([401, 403, 404, 410].includes(response.status)) {
      throw unavailable('Check the character link and public visibility, or use a PDF.');
    }
    if (response.status === 429) throw unavailable('D&D Beyond is busy. Try later or import a saved file.');
    if (!response.ok) throw unavailable();
    text = await textWithin(response, MAX_DDB_BYTES);
  } catch (error) {
    if (error instanceof Refusal) throw error;
    throw unavailable();
  }
  try {
    const sheet = JSON.parse(text) as { data?: { id?: unknown; name?: unknown; classes?: unknown } } | null;
    const row = sheet?.data;
    if (String(row?.id) === characterId && typeof row?.name === 'string' && row.name.trim() && Array.isArray(row.classes)) {
      return sheet;
    }
  } catch {
    // Not JSON: the same answer as JSON that is not a sheet.
  }
  throw unavailable();
}

async function textWithin(response: Response, limit: number): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of (response.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > limit) throw unavailable('The sheet exceeds 8 MB. Use a PDF instead.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** One `pdftotext` run without a shell, stopped at the deadline or once it prints more than `limit` bytes. */
function pdftotext(args: string[], deadline: number, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn('pdftotext', args, { stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks: Buffer[] = [];
    let size = 0;
    const stop = (refusal: Refusal) => {
      clearTimeout(timer);
      child.kill('SIGKILL');
      reject(refusal);
    };
    const timer = setTimeout(
      () => stop(unreadable('too_slow', 'Reading the text of this PDF took too long.')),
      Math.max(0, deadline - Date.now()),
    );
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) stop(unreadable('too_much_text', 'This PDF holds far more text than a character sheet.'));
      else chunks.push(chunk);
    });
    child.on('error', () => stop(new Refusal(
      503, 'pdftotext_missing', 'Install poppler-utils (pdftotext) to import D&D Beyond PDFs as 5.5e sheets.',
    )));
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve(Buffer.concat(chunks));
      else reject(unreadable('unreadable', "The text of this PDF couldn't be read."));
    });
  });
}

/** Each page's text as `pdftotext -raw` prints it, without the form feed and newline that close a page. */
export async function readPdfPages(pdfBase64: unknown): Promise<{ pages: string[]; sha256: string }> {
  if (typeof pdfBase64 !== 'string' || !pdfBase64) {
    throw new Refusal(400, 'bad_request', 'Send the PDF as pdfBase64: its bytes in base64.');
  }
  const data = Buffer.from(pdfBase64, 'base64');
  if (data.length > MAX_PDF_BYTES) throw new Refusal(413, 'too_large', 'A character sheet PDF is at most 20 MB; this one is larger.');
  if (!data.subarray(0, 1024).includes('%PDF-')) throw unreadable('not_a_pdf', "This file isn't a PDF.");
  const folder = await mkdtemp(path.join(tmpdir(), 'rw-pdf-'));
  try {
    const file = path.join(folder, 'sheet.pdf');
    await writeFile(file, data, { mode: 0o600 });
    // One more page than the cap is enough to know that the PDF is over it.
    const printed = await pdftotext(
      ['-raw', '-l', String(MAX_PAGES + 1), file, '-'], Date.now() + PDF_DEADLINE_MS, (MAX_PAGES + 1) * MAX_PAGE_TEXT_BYTES,
    );
    const pages = printed.toString('utf8').split('\f').slice(0, -1).map(page => page.replace(/\n$/, ''));
    if (pages.length === 0) throw unreadable('no_pages', 'This PDF has no pages.');
    if (pages.length > MAX_PAGES) {
      throw new Refusal(413, 'too_large', `A character sheet PDF is at most ${MAX_PAGES} pages; this one has more.`);
    }
    return { pages, sha256: createHash('sha256').update(data).digest('hex') };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

function answer(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function route(maxBody: number, read: (body: Record<string, unknown>) => Promise<unknown>) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== 'POST') return answer(res, 405, { error: 'Method not allowed', code: 'bad_request' });
    if (!isLocalRequest(req)) return answer(res, 403, { error: 'Origin not allowed', code: 'forbidden' });
    try {
      const body: unknown = JSON.parse(await readBody(req, maxBody));
      answer(res, 200, await read(body && typeof body === 'object' ? body as Record<string, unknown> : {}));
    } catch (error) {
      if (error instanceof Refusal) return answer(res, error.status, { error: error.message, code: error.code, reason: error.reason });
      const status = (error as { status?: number }).status ?? (error instanceof SyntaxError ? 400 : 500);
      if (status === 413) res.on('finish', () => req.destroy());
      answer(res, status, status === 413
        ? { error: 'A character sheet PDF is at most 20 MB; this one is larger.', code: 'too_large' }
        : { error: 'The character sheet could not be read.', code: 'failed' });
    }
  };
}

function registerSheetRoutes(server: { middlewares: { use: ViteDevServer['middlewares']['use'] } }) {
  server.middlewares.use('/api/sheets/ddb', route(1024, body => fetchPublicSheet(body.characterId)));
  server.middlewares.use('/api/sheets/pdf-pages', route(MAX_PDF_BODY, body => readPdfPages(body.pdfBase64)));
}

export function sheetReaderPlugin(): Plugin {
  return {
    name: 'realmweaver-sheet-reader',
    apply: 'serve',
    configureServer: registerSheetRoutes,
    configurePreviewServer: registerSheetRoutes,
  };
}
