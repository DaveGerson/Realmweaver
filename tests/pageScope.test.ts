/**
 * "A screen that has not moved to the page looks exactly as it did", checked on what the
 * build makes of index.css.
 *
 * The app's stylesheet is compiled twice by Tailwind's own compiler, over every source file
 * the build scans: once with the design system's block taken out, once as it is. The older
 * screens are unchanged exactly when
 *
 *  - every rule of the first is in the second, word for word and in the same order, and
 *  - every rule the block adds either starts at `.rw-page` and stays inside it, or hangs from
 *    a class with `rw-` in its name, which only a page's own markup writes.
 *
 * A check of index.css's text cannot see this (the first version of this test was one, and a
 * rule inside another at-rule, a redefined theme colour or utility, a sibling selector and a
 * `:where()` with a second branch all passed it). So each of those is written into the block
 * here and must be found.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readIndexCss, withInDesignSystemBlock, withoutDesignSystemBlock } from './helpers/pageMoods';
import { compileIndexCss, pageScopeViolations } from './helpers/pageRules';

const css = readIndexCss();
let before = '';
let after = '';

beforeAll(async () => {
  before = await compileIndexCss(withoutDesignSystemBlock(css));
  after = await compileIndexCss(css);
}, 120_000);

describe('the design system block and the screens that are not pages', () => {
  it('compiles to a real stylesheet, with and without the block', () => {
    // The older app's own rules, and the page's.
    expect(before).toContain('.bg-gilded');
    expect(before).not.toContain('.rw-page');
    expect(after).toContain('.rw-page');
    expect(after).toContain('.rw-link');
    expect(after.length).toBeGreaterThan(before.length);
  });

  it('leaves every older rule as it was, and adds only what applies inside a page or through an rw- class', () => {
    expect(pageScopeViolations(before, after)).toEqual([]);
  });

  it.each([
    ['a rule inside another at-rule', '@supports (display: grid) { a { color: red; } }'],
    ['a plain rule', 'button { letter-spacing: 1px; }'],
    ['a redefined theme colour', '@theme inline { --color-slate-900: #ffffff; }'],
    ['a redefined utility', '@utility font-serif { font-family: Georgia; }'],
    ['a sibling of the page', '.rw-page ~ * { color: red; }'],
    ['the element after the page', '.rw-page + footer { color: red; }'],
    ['a second branch in :where()', ':where(.rw-page:not(.x), body) { color: red; }'],
    ['a rule in the utilities layer for an older class', '@layer utilities { .surface-card { border-radius: 0; } }'],
    ['a base rule for a bare element inside a media query', '@media (min-width: 1px) { h1 { font-style: italic; } }'],
    ['what stands beside an rw- class', '.rw-link ~ * { color: red; }'],
    ['what stands inside an rw- class', '.rw-note p { color: red; }'],
    ['keyframes with no rw- name', '@keyframes drift { to { opacity: 0; } }'],
  ])('finds %s written into the block', async (_what, rule) => {
    const changed = await compileIndexCss(withInDesignSystemBlock(rule, css));
    expect(pageScopeViolations(before, changed)).not.toEqual([]);
  });

  it.each([
    ['a rule for something inside a page', '.rw-page aside { color: red; }'],
    ['a rule for the page in a media query', '@media (min-width: 1px) { .rw-page { letter-spacing: 0; } }'],
    ['a new type style', '@utility rw-probe { letter-spacing: 1px; }'],
  ])('passes %s', async (_what, rule) => {
    const changed = await compileIndexCss(withInDesignSystemBlock(rule, css));
    expect(pageScopeViolations(before, changed)).toEqual([]);
  });
});
