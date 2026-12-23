import { spawnSync } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchPublicSheet, readPdfPages as readPages } from '../vite-plugin-sheet-reader';
import { fetchDdbCharacter, SheetReaderError } from '../services/sheetReader';

const json = (body: unknown, status = 200) => Response.json(body, { status });
const sheet = { data: { id: 1234, name: 'Kess', classes: [] } };
afterEach(() => vi.unstubAllGlobals());

describe('looking up a public D&D Beyond character', () => {
  it('asks only the character service, by number, and follows no redirect', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init: RequestInit) => json(sheet));
    await expect(fetchPublicSheet('1234', fetchImpl as unknown as typeof fetch)).resolves.toEqual(sheet);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(new URL(url).origin).toBe('https://character-service.dndbeyond.com');
    expect(init.redirect).toBe('error');
  });

  it.each(['../admin', '12?x=1', '', '0', 1234, null])('refuses %s without asking anyone', async id => {
    const fetchImpl = vi.fn();
    await expect(fetchPublicSheet(id, fetchImpl)).rejects.toMatchObject({ status: 400 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    ['a private character', () => json({}, 403)],
    ['another character', () => json({ data: { ...sheet.data, id: 99 } })],
    ['a page that is not a sheet', () => new Response('<html>')],
  ])('refuses %s with something the GM can do', async (_name, respond) => {
    await expect(fetchPublicSheet('1234', (async () => respond()) as typeof fetch)).rejects.toMatchObject({ code: 'ddb_unavailable' });
  });
});

/** The smallest PDF `pdftotext` reads: one page per line of text. */
function pdf(...lines: string[]): string {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${lines.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${lines.length} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  lines.forEach((line, i) => {
    const stream = `BT /F1 12 Tf 72 700 Td (${line}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  let text = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => { const at = text.length; text += `${i + 1} 0 obj\n${object}\nendobj\n`; return at; });
  const xref = text.length;
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(at => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(text).toString('base64');
}

describe('reading a PDF sheet', () => {
  it('refuses a file that is not a PDF', async () => {
    await expect(readPages(Buffer.from('hello').toString('base64'))).rejects.toMatchObject({ code: 'pdf_unreadable', reason: 'not_a_pdf' });
    await expect(readPages(undefined)).rejects.toMatchObject({ status: 400 });
  });

  it.skipIf(spawnSync('pdftotext', ['-v']).error)('gives the text of each page', async () => {
    const { pages, sha256 } = await readPages(pdf('Kess', 'Wizard 3'));
    expect(pages.map(page => page.trim())).toEqual(['Kess', 'Wizard 3']);
    expect(sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('the page asking its local server', () => {
  it('passes on the server’s sentence and code', async () => {
    vi.stubGlobal('fetch', async () => json({ error: 'Check the character link.', code: 'ddb_unavailable' }, 502));
    await expect(fetchDdbCharacter('1234')).rejects.toMatchObject({ message: 'Check the character link.', code: 'ddb_unavailable' });
  });

  it('says so when no local server answers, as on a static host', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>', { headers: { 'content-type': 'text/html' } }));
    await expect(fetchDdbCharacter('1234')).rejects.toBeInstanceOf(SheetReaderError);
    await expect(fetchDdbCharacter('1234')).rejects.toMatchObject({ code: 'unreachable' });
  });

  it('lets a cancel through as a cancel', async () => {
    const stop = new AbortController();
    stop.abort();
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => { init.signal!.throwIfAborted(); return json({}); });
    await expect(fetchDdbCharacter('1234', stop.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
