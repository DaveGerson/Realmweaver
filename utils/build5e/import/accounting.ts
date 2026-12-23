/**
 * utils/build5e/import/accounting.ts — the importer's line ledger.
 *
 * Step 1 spec, "Line accounting": every line of every page text ends up in exactly one of four
 * places: a build field, the story draft, recognised boilerplate, or a "could not place" issue.
 * A parser takes a `Ledger` for the page (or makes its own), claims each line it recognises
 * with where it went, and the lines nobody claimed are the page's `unplaced`. Claiming a line
 * twice is a parser bug and throws, so the four counts always add up to the number of lines.
 *
 * Also here: the `source` text (`p<page> l<line>`) and the deterministic line id every parser
 * mints, so a re-import of the same manifest keeps the same ids (and so the graph's line nodes).
 * A line id is never a record id: it starts with its list name and holds `-p<page>l<line>`.
 */

export type Disposition = 'build' | 'story' | 'boilerplate';

/** A line no parser placed: `page` and `line` are 1-based. */
export interface Unplaced {
  page: number;
  line: number;
  text: string;
}

export interface Claim {
  line: number;
  disposition: Disposition;
}

export interface LedgerCounts {
  build: number;
  story: number;
  boilerplate: number;
  unplaced: number;
}

export interface Ledger {
  readonly page: number;
  readonly lineCount: number;
  /** The text of a 1-based line. */
  textOf(line: number): string;
  /** Claim a line; a second claim, or a line outside the page, throws. */
  claim(line: number, disposition: Disposition): void;
  /** Claim lines `from`..`to`, both included. */
  claimRange(from: number, to: number, disposition: Disposition): void;
  /** Claim a line only if no one has; says whether it did. */
  claimIfFree(line: number, disposition: Disposition): boolean;
  isClaimed(line: number): boolean;
  dispositionOf(line: number): Disposition | undefined;
  /** Every claim, in line order. */
  claims(): Claim[];
  /** The unclaimed lines, in line order, within the 1-based inclusive window (default: the whole page). */
  unclaimed(from?: number, to?: number): Unplaced[];
  counts(): LedgerCounts;
}

export function createLedger(page: number, lines: readonly string[]): Ledger {
  const text = [...lines];
  const placed: (Disposition | undefined)[] = text.map(() => undefined);

  function index(line: number): number {
    if (!Number.isInteger(line) || line < 1 || line > text.length) {
      throw new RangeError(`line ${line} is outside page ${page} (1..${text.length})`);
    }
    return line - 1;
  }

  const ledger: Ledger = {
    page,
    lineCount: text.length,
    textOf: (line) => text[index(line)],
    claim(line, disposition) {
      const i = index(line);
      const earlier = placed[i];
      if (earlier !== undefined) {
        throw new Error(`${sourceOf(page, line)} claimed twice: ${earlier}, then ${disposition}`);
      }
      placed[i] = disposition;
    },
    claimRange(from, to, disposition) {
      for (let line = from; line <= to; line++) ledger.claim(line, disposition);
    },
    claimIfFree(line, disposition) {
      const i = index(line);
      if (placed[i] !== undefined) return false;
      placed[i] = disposition;
      return true;
    },
    isClaimed: (line) => placed[index(line)] !== undefined,
    dispositionOf: (line) => placed[index(line)],
    claims() {
      const out: Claim[] = [];
      placed.forEach((disposition, i) => {
        if (disposition !== undefined) out.push({ line: i + 1, disposition });
      });
      return out;
    },
    unclaimed(from = 1, to = text.length) {
      const out: Unplaced[] = [];
      for (let line = Math.max(1, from); line <= Math.min(text.length, to); line++) {
        if (placed[line - 1] === undefined) out.push({ page, line, text: text[line - 1] });
      }
      return out;
    },
    counts() {
      const counts: LedgerCounts = { build: 0, story: 0, boilerplate: 0, unplaced: 0 };
      for (const disposition of placed) {
        if (disposition === undefined) counts.unplaced++;
        else counts[disposition]++;
      }
      return counts;
    },
  };
  return ledger;
}

/** `p<page> l<line>`, the `source` of every build line. */
export function sourceOf(page: number, line: number): string {
  return `p${page} l${line}`;
}

/**
 * A deterministic line id: the list, the page and the line, plus a `~n` suffix on the second and
 * later ids minted for one source line (`n` is 1-based; 1 has no suffix).
 */
export function lineId(list: string, page: number, line: number, n = 1): string {
  return `${list}-p${page}l${line}${n > 1 ? `~${n}` : ''}`;
}
