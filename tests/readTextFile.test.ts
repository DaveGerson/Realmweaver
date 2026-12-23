// @vitest-environment jsdom
/** A GM's text file comes in as it was written, whatever wrote it. */
import { expect, it } from 'vitest';
import { readTextFile } from '../utils/readTextFile';

const WORDS = '“We take the café door,” she said. Ilsa’s ledger – gone.';
const utf8 = [...new TextEncoder().encode(WORDS)];
/** The letters Windows-1252 keeps at places of its own. */
const WINDOWS: Record<string, number> = { '“': 0x93, '”': 0x94, '’': 0x92, '–': 0x96 };
const windows = [...WORDS].map((letter) => WINDOWS[letter] ?? letter.charCodeAt(0));

it.each([
  ['a UTF-8 file', utf8],
  ['a UTF-8 file with a byte order mark', [0xef, 0xbb, 0xbf, ...utf8]],
  ['an older Windows file', windows],
])('reads %s with its quotes and accents', async (_kind, bytes) => {
  expect(await readTextFile(new File([new Uint8Array(bytes)], 'night.txt'))).toBe(WORDS);
});
