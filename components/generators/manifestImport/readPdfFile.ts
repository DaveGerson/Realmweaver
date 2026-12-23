/**
 * A picked PDF into a 5.5e draft, or what to do instead ("Import PDF").
 *
 * The local server reads the PDF's text (`services/sheetReader`, no AI) and `importPages` turns it into a draft.
 * This step saves nothing. A D&D Beyond PDF never reaches the AI unasked, so only what is plainly no D&D Beyond
 * sheet falls back on its own:
 *
 * - `draft`: a D&D Beyond export, read as a 5.5e sheet, for the review;
 * - `not-ddb`: no PDF, no pages, or text with no D&D Beyond copyright line: the AI reader may have it;
 * - `unread`: it may be a D&D Beyond sheet but could not be read; the GM chooses, with `message` saying why;
 * - `no-pdftotext`: this computer has no `pdftotext`;
 * - `server-away`: no local server answered;
 * - `server-error`: it answered something else, with its plain sentence.
 *
 * The caller's `signal` stops the read, which rejects with an `AbortError`.
 */
import { SheetReaderError, type PdfPages } from '../../../services/sheetReader';
import { createAbortError, untilAborted } from '../../../utils/abort';
import { importPages, type ManifestDraft } from '../../../utils/build5e/import';
import { isCopyright, splitLines } from '../../../utils/build5e/import/pages';

/** The local server's own limit: a D&D Beyond export is about 0.8-2.5 MB. */
export const MAX_PDF_BYTES = 20 * 1024 * 1024;
/** How long the page waits: the server's own deadline is 60 s, plus the upload. */
export const PDF_READ_TIMEOUT_MS = 90_000;

const TOO_LARGE = 'A character sheet PDF is at most 20 MB; this one is larger.';
const TOO_SLOW = 'Reading the text of this PDF took too long.';

/** The `pdf_unreadable` reasons that mean "no D&D Beyond sheet here": the AI reader may have it unasked. */
const NOT_A_SHEET = new Set(['not_a_pdf', 'no_pages']);

export type ReadPdfPages = (pdfBase64: string, signal?: AbortSignal) => Promise<PdfPages>;

export type PdfOutcome =
  | { kind: 'draft'; draft: ManifestDraft }
  | { kind: 'not-ddb' }
  | { kind: 'unread'; message: string }
  | { kind: 'no-pdftotext'; message: string }
  | { kind: 'server-away' }
  | { kind: 'server-error'; message: string };

export interface ReadPdfOptions {
  /** Stops the read: the request aborts and the answer rejects with an `AbortError`. */
  signal?: AbortSignal;
  /** The client timeout ({@link PDF_READ_TIMEOUT_MS} by default). */
  timeoutMs?: number;
}

/** The file's bytes in base64, in chunks small enough for `String.fromCharCode`. */
async function base64Of(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

/** True when any page prints D&D Beyond's copyright line, the one line every page of an export carries. */
function hasDdbMarkings(pages: readonly string[]): boolean {
  return pages.some((page) => splitLines(page).some(isCopyright));
}

/** The PDF's page texts, stopped by the caller's signal or the client timeout (which answers `'timeout'`). */
async function pagesWithin(
  encoded: string,
  readPages: ReadPdfPages,
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<PdfPages | 'timeout'> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const stop = () => controller.abort();
  signal?.addEventListener('abort', stop, { once: true });
  try {
    return await untilAborted(readPages(encoded, controller.signal), controller.signal);
  } catch (error) {
    if (signal?.aborted) throw createAbortError();
    if (timedOut) return 'timeout';
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

export async function readPdfAs55e(file: File, readPages: ReadPdfPages, options: ReadPdfOptions = {}): Promise<PdfOutcome> {
  const { signal, timeoutMs = PDF_READ_TIMEOUT_MS } = options;
  if (signal?.aborted) throw createAbortError();
  if (file.size > MAX_PDF_BYTES) return { kind: 'unread', message: TOO_LARGE };
  const encoded = await base64Of(file);
  if (signal?.aborted) throw createAbortError();
  let read: PdfPages | 'timeout';
  try {
    read = await pagesWithin(encoded, readPages, signal, timeoutMs);
  } catch (error) {
    if (!(error instanceof SheetReaderError)) throw error;
    if (error.code === 'pdftotext_missing') return { kind: 'no-pdftotext', message: error.message };
    if (error.code === 'unreachable') return { kind: 'server-away' };
    if (error.code === 'pdf_unreadable' && NOT_A_SHEET.has(error.reason ?? '')) return { kind: 'not-ddb' };
    if (error.code === 'pdf_unreadable' || error.code === 'too_large') return { kind: 'unread', message: error.message };
    return { kind: 'server-error', message: error.message };
  }
  if (read === 'timeout') return { kind: 'unread', message: TOO_SLOW };
  const result = importPages(read.pages, { fileName: file.name, sha256: read.sha256 });
  if (!('error' in result)) return { kind: 'draft', draft: result };
  if (!hasDdbMarkings(read.pages)) return { kind: 'not-ddb' };
  return { kind: 'unread', message: `This PDF looks like a D&D Beyond export, but it wasn’t read as a 5.5e sheet. ${result.error}` };
}
