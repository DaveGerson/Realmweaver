/**
 * tests/statBlock5e/readStatBlockParity.test.ts — both apps read a stored stat block the same way.
 *
 * The AI DM app has a Python twin of `utils/statBlock5e/readStatBlock.ts`. Both readers are held to one list of cases, `tests/fixtures/readerCases/statBlock5e.json`:
 * a raw stored value (today's builder blobs on both paths, a GM-edited blob, the compiler's alias keys, a typed block,
 * a 2014 block with lair actions, a homebrew block with unknown keys, junk) and the value `readStatBlock` makes of it.
 * The AI DM app checks its twin against the same file.
 *
 *   UPDATE_READER_CASES=1 npx vitest run tests/statBlock5e/readStatBlockParity.test.ts   # rewrites `expected`
 *
 * The reader is imported when the file runs, so a missing reader fails each test with what is missing.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { NPC } from '../../types/NPC';
import type { StatBlock5e } from '../../types/StatBlock5e';

const CASES_FILE = fileURLToPath(new URL('../fixtures/readerCases/statBlock5e.json', import.meta.url));

interface Cases {
  about: string;
  cases: Array<{ name: string; raw: unknown; expected: unknown }>;
}

type Reader = (raw: unknown) => StatBlock5e | null;

const loaded: unknown = await import('../../utils/statBlock5e/readStatBlock').catch((error: unknown) => error);
const readStatBlock: Reader | null =
  typeof loaded === 'object' && loaded !== null && typeof (loaded as { readStatBlock?: unknown }).readStatBlock === 'function'
    ? (loaded as { readStatBlock: Reader }).readStatBlock
    : null;
const MISSING = `utils/statBlock5e/readStatBlock.ts has no readStatBlock(raw): StatBlock5e | null: ${String(
  loaded instanceof Error ? loaded.message : '',
).slice(0, 200)}`;

function reader(): Reader {
  expect(readStatBlock, MISSING).toBeTypeOf('function');
  return readStatBlock as Reader;
}

// an NPC record holds a typed block or an old untyped one (`types/NPC.ts`). `npm run typecheck`
// checks these two lines; they do nothing at run time.
const typedOnRecord: NPC['statBlock'] = {} as StatBlock5e;
const untypedOnRecord: NPC['statBlock'] = {} as Record<string, unknown>;

const file = JSON.parse(readFileSync(CASES_FILE, 'utf8')) as Cases;

if (process.env.UPDATE_READER_CASES === '1' && readStatBlock) {
  const read = readStatBlock;
  const rewritten: Cases = {
    ...file,
    cases: file.cases.map((entry) => ({ ...entry, expected: JSON.parse(JSON.stringify(read(entry.raw))) })),
  };
  writeFileSync(CASES_FILE, `${JSON.stringify(rewritten, null, 1)}\n`);
}

describe('readStatBlock against the shared reader cases', () => {
  const current = JSON.parse(readFileSync(CASES_FILE, 'utf8')) as Cases;

  it('reads every case the card names, each with a distinct name', () => {
    reader();
    expect(new Set(current.cases.map((entry) => entry.name)).size).toBe(current.cases.length);
    for (const part of [
      'world.json npc-dray',
      'world.json npc-vesk',
      'world.json npc-quill',
      "compiler's alias keys",
      'a typed block',
      '2014 block with lair actions',
      'homebrew block with unknown keys',
      'junk:',
    ]) {
      expect(current.cases.some((entry) => entry.name.includes(part)), part).toBe(true);
    }
  });

  it.each(current.cases.map((entry) => [entry.name, entry] as const))('%s', (_name, entry) => {
    const raw: unknown = JSON.parse(JSON.stringify(entry.raw));
    const saved = JSON.parse(JSON.stringify(reader()(raw)));
    expect(saved).toEqual(entry.expected);
    if (saved !== null) expect(reader()(saved)).toEqual(saved);
    expect(raw, 'reading changed its input').toEqual(entry.raw);
  });

  it('reads some cases as a block and some as null', () => {
    const read = reader();
    const blocks = current.cases.filter((entry) => entry.expected !== null);
    expect(blocks.length).toBeGreaterThan(7);
    expect(current.cases.length - blocks.length).toBeGreaterThan(5);
    for (const entry of blocks) expect(read(entry.raw)?.format, entry.name).toBe('rw.stat-block-5e/1');
  });
});
