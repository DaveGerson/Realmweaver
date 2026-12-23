/**
 * tests/build5e/readBuildParity.test.ts — both apps read a stored build the same way.
 *
 * The AI DM app has a Python twin of `utils/build5e/readBuild.ts`, so a character means the same in both. Both readers are held
 * to one list of cases, `tests/fixtures/readerCases/build5e.json`: a raw stored value and the
 * value `readBuild` makes of it. The AI DM app checks its twin against the same file.
 *
 *   UPDATE_READER_CASES=1 npx vitest run tests/build5e/readBuildParity.test.ts   # rewrites `expected`
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readBuild } from '../../utils/build5e/readBuild';

const CASES_FILE = fileURLToPath(new URL('../fixtures/readerCases/build5e.json', import.meta.url));

interface Cases {
  about: string;
  cases: Array<{ name: string; raw: unknown; expected: unknown }>;
}

const file = JSON.parse(readFileSync(CASES_FILE, 'utf8')) as Cases;

if (process.env.UPDATE_READER_CASES === '1') {
  const rewritten: Cases = {
    ...file,
    cases: file.cases.map((entry) => ({ ...entry, expected: JSON.parse(JSON.stringify(readBuild(entry.raw))) })),
  };
  writeFileSync(CASES_FILE, `${JSON.stringify(rewritten, null, 1)}\n`);
}

describe('readBuild against the shared reader cases', () => {
  const current = JSON.parse(readFileSync(CASES_FILE, 'utf8')) as Cases;

  it('has more than a few cases, each with a distinct name', () => {
    expect(current.cases.length).toBeGreaterThan(30);
    expect(new Set(current.cases.map((entry) => entry.name)).size).toBe(current.cases.length);
  });

  it.each(current.cases.map((entry) => [entry.name, entry] as const))('%s', (_name, entry) => {
    expect(JSON.parse(JSON.stringify(readBuild(entry.raw)))).toEqual(entry.expected);
  });

  it('reads some cases as a build and some as null', () => {
    const builds = current.cases.filter((entry) => entry.expected !== null);
    expect(builds.length).toBeGreaterThan(10);
    expect(current.cases.length - builds.length).toBeGreaterThan(8);
  });
});
