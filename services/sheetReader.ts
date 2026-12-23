/**
 * The page's side of `vite-plugin-sheet-reader.ts`: a public D&D Beyond character and a PDF's page texts, read
 * on this computer with no AI. An abort rejects as `fetch` does; every other failure is a `SheetReaderError`.
 */

/** The text of each page, and the PDF's own hash. */
export interface PdfPages {
  pages: string[];
  sha256: string;
}

export class SheetReaderError extends Error {
  constructor(
    message: string,
    /** The route's code, or `unreachable` when no local server answered. */
    readonly code: string,
    readonly reason?: string,
  ) {
    super(message);
    this.name = 'SheetReaderError';
  }
}

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const away = () => new SheetReaderError("Realmweaver's local server isn't answering.", 'unreachable');
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw away();
  }
  // A static host answers these paths with a page or a 404, not JSON.
  if (!response.headers.get('content-type')?.includes('application/json')) throw away();
  const answer = await response.json();
  if (!response.ok) throw new SheetReaderError(answer.error, answer.code, answer.reason);
  return answer as T;
}

/** Only the numeric id leaves the page. */
export const fetchDdbCharacter = (characterId: string, signal?: AbortSignal) =>
  post<unknown>('/api/sheets/ddb', { characterId }, signal);

export const readPdfPages = (pdfBase64: string, signal?: AbortSignal) =>
  post<PdfPages>('/api/sheets/pdf-pages', { pdfBase64 }, signal);
