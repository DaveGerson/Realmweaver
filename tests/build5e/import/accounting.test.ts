/**
 * tests/build5e/import/accounting.test.ts — the line ledger (step 1, S6).
 *
 * Plan S6, "Line accounting": every line of every page text ends up in exactly one of four
 * places: a build field, the story draft, recognised boilerplate, or a "could not place" issue.
 * The ledger is how the parsers say which; a line claimed twice is a parser bug and throws.
 */
import { describe, expect, it } from 'vitest';
import { createLedger, lineId, sourceOf } from '../../../utils/build5e/import/accounting';

const LINES = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'];

describe('createLedger', () => {
  it('starts with every line unclaimed, numbered from 1, carrying its page and text', () => {
    const ledger = createLedger(2, LINES);
    expect(ledger.unclaimed()).toEqual([
      { page: 2, line: 1, text: 'alpha' },
      { page: 2, line: 2, text: 'beta' },
      { page: 2, line: 3, text: 'gamma' },
      { page: 2, line: 4, text: 'delta' },
      { page: 2, line: 5, text: 'epsilon' },
    ]);
    expect(ledger.counts()).toEqual({ build: 0, story: 0, boilerplate: 0, unplaced: 5 });
  });

  it('counts a claimed line in its place and leaves the rest unplaced', () => {
    const ledger = createLedger(1, LINES);
    ledger.claim(1, 'build');
    ledger.claim(2, 'story');
    ledger.claim(4, 'boilerplate');
    expect(ledger.counts()).toEqual({ build: 1, story: 1, boilerplate: 1, unplaced: 2 });
    expect(ledger.unclaimed().map((u) => u.line)).toEqual([3, 5]);
    expect(ledger.dispositionOf(2)).toBe('story');
    expect(ledger.dispositionOf(3)).toBeUndefined();
    expect(ledger.isClaimed(4)).toBe(true);
    expect(ledger.isClaimed(5)).toBe(false);
  });

  it('claims a range, ends included', () => {
    const ledger = createLedger(1, LINES);
    ledger.claimRange(2, 4, 'build');
    expect(ledger.claims()).toEqual([
      { line: 2, disposition: 'build' },
      { line: 3, disposition: 'build' },
      { line: 4, disposition: 'build' },
    ]);
  });

  it('refuses to claim a line twice, naming the page, the line and both places', () => {
    const ledger = createLedger(3, LINES);
    ledger.claim(2, 'build');
    expect(() => ledger.claim(2, 'boilerplate')).toThrow(/p3 l2.*build.*boilerplate/);
    expect(() => ledger.claim(2, 'build')).toThrow(/claimed twice/);
  });

  it('refuses a line number outside the page', () => {
    const ledger = createLedger(1, LINES);
    expect(() => ledger.claim(0, 'build')).toThrow(RangeError);
    expect(() => ledger.claim(6, 'build')).toThrow(RangeError);
    expect(() => ledger.claim(1.5, 'build')).toThrow(RangeError);
  });

  it('claimIfFree takes only a free line and says whether it did', () => {
    const ledger = createLedger(1, LINES);
    ledger.claim(1, 'build');
    expect(ledger.claimIfFree(1, 'boilerplate')).toBe(false);
    expect(ledger.claimIfFree(2, 'boilerplate')).toBe(true);
    expect(ledger.dispositionOf(1)).toBe('build');
    expect(ledger.dispositionOf(2)).toBe('boilerplate');
  });

  it('limits unclaimed() to a 1-based inclusive window', () => {
    const ledger = createLedger(1, LINES);
    ledger.claim(3, 'build');
    expect(ledger.unclaimed(2, 4).map((u) => u.line)).toEqual([2, 4]);
    expect(ledger.unclaimed(5).map((u) => u.line)).toEqual([5]);
  });

  it('keeps counts that add up to the number of lines', () => {
    const ledger = createLedger(1, LINES);
    ledger.claim(1, 'story');
    ledger.claim(5, 'build');
    const c = ledger.counts();
    expect(c.build + c.story + c.boilerplate + c.unplaced).toBe(LINES.length);
  });

  it('does not alias the lines it was given', () => {
    const lines = ['one', 'two'];
    const ledger = createLedger(1, lines);
    lines[0] = 'changed';
    expect(ledger.unclaimed()[0].text).toBe('one');
  });
});

describe('sourceOf and lineId', () => {
  it('writes a source as p<page> l<line>', () => {
    expect(sourceOf(2, 22)).toBe('p2 l22');
  });

  it('mints a deterministic id from the list, page and line', () => {
    expect(lineId('feature', 2, 22)).toBe('feature-p2l22');
    expect(lineId('feature', 2, 22)).toBe(lineId('feature', 2, 22));
  });

  it('gives two lines of one list on different lines different ids (the same name printed twice)', () => {
    expect(lineId('attack', 1, 91)).not.toBe(lineId('attack', 1, 92));
    expect(lineId('attack', 1, 91)).not.toBe(lineId('item', 1, 91));
  });

  it('adds a suffix for the second and later ids minted for one line', () => {
    expect(lineId('resource', 3, 30, 1)).toBe('resource-p3l30');
    expect(lineId('resource', 3, 30, 2)).toBe('resource-p3l30~2');
  });
});
