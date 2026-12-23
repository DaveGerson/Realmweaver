/**
 * The illustrated page's colours. A mood is one block in
 * index.css: a name, six hex values and at most one background layer. These checks run over
 * every mood the stylesheet defines, so a mood added there is checked the day it is added,
 * with nothing to edit here.
 *
 *  1. Every mood sets exactly the six colours, as hex, and nothing but an optional
 *     `--rw-backdrop` and `color-scheme`.
 *  2. Text contrast (WCAG 2): ink, soft ink and rubric on the page; the page's colour on ink
 *     (the filled button); ink on the picture ground (the drawn placeholders).
 *  3. The first two moods hold the design's own values.
 *  4. The design system keeps to its one marked block, every rule in it applies only inside
 *     `.rw-page`, and no shared part names a mood or reads a colour outside the six.
 *  5. The reader these checks stand on (tests/helpers/pageMoods.ts) finds a set however the
 *     decided names write it (`data-light`, `data-mood`, both, grouped), and throws on a rule
 *     that sets a page colour in a shape it cannot read, so no set goes unchecked.
 *  6. No file of a page draws a dotted, dashed or wavy line under words, however it is written.
 *
 * That an older screen is unchanged is checked on the compiled stylesheet, in
 * tests/pageScope.test.ts.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PAGE_COLOURS,
  contrast,
  designSystemBlock,
  hexToRgb,
  leafRules,
  luminance,
  mixSrgb,
  readIndexCss,
  readPageColours,
  splitSelectors,
  type PageMood,
  type Rgb,
} from './helpers/pageMoods';
import { oldLinksMounted, scopedToPage, sourceLinesUnderWords } from './helpers/pageRules';

const css = readIndexCss();
const { moods, adjustments } = readPageColours(css);
const partsDir = `${resolve(process.cwd(), 'components/common/page')}/`;
const TWELVE_MOODS = ['paper', 'candle', 'noir', 'forest', 'water', 'frost', 'ember', 'arcane', 'stone', 'storm', 'dust', 'court'] as const;

/** A mood's six colours as channels; a value that is not hex fails in its own test below. */
function rgbOf(mood: PageMood): Record<(typeof PAGE_COLOURS)[number], Rgb> {
  const entries = PAGE_COLOURS.map((colour) => [colour, hexToRgb(mood.colours[colour] ?? '') ?? [0, 0, 0]] as const);
  return Object.fromEntries(entries) as Record<(typeof PAGE_COLOURS)[number], Rgb>;
}

describe('the page moods index.css defines', () => {
  it('defines all twenty-four colour sets (twelve moods in light and dark), light-paper first (the default)', () => {
    expect(moods).toHaveLength(24);
    expect(moods.map((mood) => mood.name).slice(0, 2)).toEqual(['light-paper', 'dark-paper']);
    expect(moods.map((mood) => mood.name)).toEqual(
      TWELVE_MOODS.flatMap((mood) => [`light-${mood}`, `dark-${mood}`])
    );
    // Enforce the data-light rule: data-light holds ONLY "light" or "dark", never a mood name.
    for (const mood of moods) {
      expect(['light', 'dark']).toContain(mood.light);
      expect(TWELVE_MOODS as readonly string[]).toContain(mood.mood);
    }
    expect(designSystemBlock(css)).toMatch(
      /\.rw-page:where\(:not\(\.rw-page \.rw-page\)\),\s*\.rw-page\[data-light="light"\],\s*\.rw-page\[data-mood="paper"\],\s*\.rw-page\[data-light="light"\]\[data-mood="paper"\]\s*\{/
    );
  });

  it('names each mood once', () => {
    const names = moods.map((mood) => mood.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('has one default, the first set: what a page with no attribute shows', () => {
    expect(moods.map((mood) => mood.isDefault)).toEqual(moods.map((_, index) => index === 0));
  });

  it('holds the exact twenty-four palettes matching data/scene-catalogue/catalogue.json', () => {
    const byName = Object.fromEntries(moods.map((mood) => [mood.name, mood.colours]));
    expect(byName['light-paper']).toEqual({
      paper: '#f3ecde',
      plate: '#eae0cc',
      ink: '#241d17',
      soft: '#5d5349',
      rule: '#d6cab3',
      // A bronze.
      rubric: '#7c4f1e',
    });
    expect(byName['dark-paper']).toEqual({
      paper: '#141419',
      plate: '#1c1c23',
      ink: '#ece7dc',
      soft: '#a9a49c',
      rule: '#33333c',
      rubric: '#efc05b',
    });
  });
});

describe.each(moods)('mood "$name"', (mood) => {
  const c = rgbOf(mood);

  it('sets the six colours as hex, and nothing else but a backdrop and a colour scheme', () => {
    for (const colour of PAGE_COLOURS) {
      expect(mood.colours[colour], `--rw-${colour} must be a hex colour such as #f3ecde`).toMatch(/^#[0-9a-f]{6}$/i);
    }
    const allowed = new Set<string>([...PAGE_COLOURS.map((colour) => `--rw-${colour}`), '--rw-backdrop', 'color-scheme']);
    expect(Object.keys(mood.declarations).filter((property) => !allowed.has(property))).toEqual([]);
  });

  it('keeps text at 4.5:1 or better, ink >= 10:1, and soft ink >= 5.9:1 on the page', () => {
    const pairs: Array<[what: string, ratio: number, floor: number]> = [
      ['ink on the page', contrast(c.ink, c.paper), 10],
      ['soft ink on the page (5.9:1 or better)', contrast(c.soft, c.paper), 5.9],
      ['rubric on the page (names, lead-ins, the focus ring)', contrast(c.rubric, c.paper), 4.5],
      ["the page's colour on ink (the filled button's words)", contrast(c.paper, c.ink), 4.5],
      ['ink on the picture ground (the drawn placeholders)', contrast(c.ink, c.plate), 4.5],
      // An opened secret lies on the picture ground, with its lead-ins in the accent or in soft ink.
      ['rubric on the picture ground (a lead-in in an opened secret)', contrast(c.rubric, c.plate), 4.5],
      ['soft ink on the picture ground (a quiet lead-in in an opened secret)', contrast(c.soft, c.plate), 4.5],
    ];
    for (const [what, ratio, floor] of pairs) {
      expect(ratio, `${mood.name}: ${what} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(floor);
    }
  });

  it('keeps the hairline rule quieter than the soft ink', () => {
    expect(contrast(c.rule, c.paper)).toBeLessThan(contrast(c.soft, c.paper));
  });

  it('says color-scheme: dark exactly when its page is darker than its ink', () => {
    const dark = luminance(c.paper) < luminance(c.ink);
    expect(mood.scheme ?? 'light', `${mood.name} is a ${dark ? 'dark' : 'light'} mood`).toBe(dark ? 'dark' : 'light');
  });

  it('paints a backdrop, if it has one, from this origin only', () => {
    // The page's CSP allows images from this origin and data: addresses, nothing remote.
    for (const [, address] of (mood.backdrop ?? '').matchAll(/url\(\s*["']?([^"')]+)/g)) {
      expect(address.startsWith('data:') || address.startsWith('/'), `backdrop address ${address.slice(0, 40)}`).toBe(true);
    }
  });

  it('reaches 7:1 for soft ink and 3:1 for hairlines when the reader asks for more contrast', () => {
    // index.css, part e: the one adjustment, for every set at once.
    expect(adjustments).toEqual([
      {
        when: '@media (prefers-contrast: more)',
        selector: '.rw-page',
        declarations: {
          '--rw-soft': 'color-mix(in srgb, var(--rw-ink) 92%, var(--rw-paper))',
          '--rw-rule': 'color-mix(in srgb, var(--rw-ink) 60%, var(--rw-paper))',
        },
      },
    ]);
    const soft = mixSrgb(c.ink, c.paper, 0.92);
    const rule = mixSrgb(c.ink, c.paper, 0.6);
    expect(contrast(soft, c.paper)).toBeGreaterThanOrEqual(7);
    expect(contrast(rule, c.paper)).toBeGreaterThanOrEqual(3);
    // Soft ink is then read on the page and on the picture ground, never on the firmer rule,
    // which it is too close to (about 2:1; computed below).
    expect(contrast(soft, c.plate)).toBeGreaterThanOrEqual(7);
    expect(contrast(soft, rule)).toBeLessThan(3);
  });

  it('keeps the words of a disabled button at 4.5:1 or better, as drawn and under more contrast', () => {
    // Both buttons draw "not now" as soft ink on the page (the filled one as an outline with no
    // fill: FilledButton.tsx and TextButton.tsx, read below), never faded and never on the rule.
    const softMore = mixSrgb(c.ink, c.paper, 0.92);
    const pairs: Array<[what: string, ratio: number, floor: number]> = [
      ['a disabled text button: soft ink on the page', contrast(c.soft, c.paper), 4.5],
      ['a disabled filled button: soft ink on the page, inside its outline', contrast(c.soft, c.paper), 4.5],
      ["a disabled filled button's outline on the page", contrast(c.soft, c.paper), 3],
      ['either, under more contrast', contrast(softMore, c.paper), 4.5],
      ['a disabled text button in an opened secret, on the picture ground', contrast(c.soft, c.plate), 4.5],
    ];
    for (const [what, ratio, floor] of pairs) {
      expect(ratio, `${mood.name}: ${what} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(floor);
    }
  });
});

describe('how the page draws a disabled button', () => {
  const part = (file: string) => readFileSync(`${partsDir}${file}`, 'utf8');

  it('is what the contrast above is computed for: soft ink on the page, never faded and never on the rule', () => {
    // The pairs the colour sets are checked for are only true while the parts draw it so.
    for (const file of ['TextButton.tsx', 'FilledButton.tsx']) {
      const source = part(file);
      for (const state of ['disabled', 'aria-disabled']) {
        expect(source, `${file}: ${state}`).toContain(`${state}:text-rw-soft`);
        expect(source, `${file}: ${state}`).toContain(`${state}:cursor-not-allowed`);
      }
      // Never faded: the one opacity named is the full one, which overrules a caller's fade.
      expect(source).not.toMatch(/disabled:(opacity-(?!100\b)|bg-rw-rule|text-rw-rule)/);
      expect(source).toContain('disabled:opacity-100 aria-disabled:opacity-100');
    }
    // The filled one loses its fill: its words are read on the page, inside an outline.
    expect(part('FilledButton.tsx')).toMatch(/disabled:border disabled:border-rw-soft disabled:bg-transparent/);
    // The text one says it by more than colour, since a quiet action is soft ink already.
    expect(part('TextButton.tsx')).toMatch(/disabled:italic disabled:text-rw-soft disabled:no-underline/);
  });
});

describe('the design system block in index.css', () => {
  const block = designSystemBlock(css);
  const code = block.replace(/\/\*[\s\S]*?\*\//g, '');

  it('is the only place that sets the six colours or names a mood', () => {
    // Another block may style its own screen inside .rw-page and read the colours; it may
    // not give them values, rename them for Tailwind or branch on the mood.
    const outside = css.replace(block, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(outside).not.toMatch(/--rw-(paper|plate|ink|soft|rule|rubric|backdrop)\s*:|--color-rw-|\[data-(light|mood)/);
  });

  it('gives the six colours Tailwind names that read the page\'s own variable', () => {
    for (const colour of PAGE_COLOURS) {
      expect(code).toContain(`--color-rw-${colour}: var(--rw-${colour});`);
    }
    expect(code).toMatch(/@theme inline\s*\{/);
  });

  it('applies every plain rule only inside .rw-page', () => {
    // Every rule that is not a theme name or a type utility (a class a screen opts into),
    // wherever it sits. Its every selector must start at the page and stay inside it.
    // (tests/pageScope.test.ts checks the same on what the build makes of the block.)
    const rules = leafRules(block).filter((rule) => ![...rule.context, rule.selector].some((head) => /^@(theme|utility)\b/.test(head)));
    const selectors = rules.flatMap((rule) => splitSelectors(rule.selector));
    expect(selectors.length).toBeGreaterThan(8);
    for (const rule of rules) {
      // The only wrappers a page rule sits in.
      expect(rule.context.filter((at) => !/^@(layer base|media \((prefers-contrast: more|forced-colors: active)\))$/.test(at))).toEqual([]);
    }
    for (const selector of selectors) {
      expect(scopedToPage(selector), `"${selector}" must be scoped to .rw-page`).toBe(true);
    }
  });

  it.each([
    ['.rw-page ~ *', false],
    ['.rw-page + footer', false],
    [':where(.rw-page:not(.x), body)', false],
    [':where(.rw-page) ~ aside', false],
    ['.rw-pager a', false],
    ['body .rw-page', false],
    ['a', false],
    ['.rw-page', true],
    ['.rw-page ::selection', true],
    ['.rw-page[data-light="candle"]', true],
    [':where(.rw-page .rw-page)', true],
    [':where(.rw-page:not(.rw-page .rw-page), .rw-page[data-light])', true],
    ['.rw-page :where(a, button):focus-visible:not(:where([data-rw-ink], [data-rw-ink] *))', true],
    ['.rw-page :nth-child(2n+1)', true],
  ])('reads "%s" as inside a page: %s', (selector, inside) => {
    expect(scopedToPage(selector)).toBe(inside);
  });

  it('draws the focus ring in the rubric, which every mood keeps at 4.5:1 on the page', () => {
    expect(code).toMatch(/\.rw-page :where\([^)]*button[^)]*\):focus-visible\s*\{\s*outline: 2px solid var\(--rw-rubric\);/);
  });

  it('gives words at text size the accent through one class, the hook for a mood with no accent colour', () => {
    // The styles that carry the accent: the one class for words at text size, the link, and
    // display type, which a mood leaves alone. A new one must be a decision, not a slip.
    const accented = [...code.matchAll(/@utility ([\w-]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)]
      .filter(([, , body]) => /var\(--rw-rubric\)/.test(body))
      .map(([, name]) => name);
    expect(accented.sort()).toEqual(['rw-accent', 'rw-heading', 'rw-link', 'rw-quote', 'rw-story-opening']);
    expect(code).toMatch(/@utility rw-accent\s*\{\s*color: var\(--rw-rubric\);\s*\}/);
  });

  it('has one link style: heavier letters in the accent over a plain solid line, thicker under the pointer or the keyboard', () => {
    const links = [...code.matchAll(/@utility (rw-link[\w-]*)\s*\{/g)].map(([, name]) => name);
    expect(links).toEqual(['rw-link']);
    const rule = /@utility rw-link\s*\{((?:[^{}]|\{[^{}]*\})*)\}/.exec(code)?.[1] ?? '';
    const [atRest, underPointer = ''] = rule.split(/&:hover,\s*&:focus-visible\s*\{/);
    for (const line of [
      'color: var(--rw-rubric);',
      'font-weight: 600;',
      'text-decoration-line: underline;',
      'text-decoration-style: solid;',
      'text-decoration-thickness: 1px;',
      'text-underline-offset: 0.2em;',
    ]) {
      expect(atRest).toContain(line);
    }
    expect(underPointer.replace(/\s+/g, ' ').trim()).toBe('text-decoration-thickness: 2px; }');
  });

  it('draws no dotted, dashed or wavy line: the owner reads one under words as a spelling mark', () => {
    expect(code).not.toMatch(/\b(dotted|dashed|wavy)\b/);
    expect(sourceLinesUnderWords(code)).toEqual([]);
  });

  it('gives a mood one background layer, under the page\'s content and out of the pointer\'s way', () => {
    // The page stacks its own content, so a layer at z-index -1 lies on the page colour and
    // under everything printed on it. The browser test checks the same in a real page.
    expect(code).toMatch(/:where\(\.rw-page:not\(\.rw-page \.rw-page\), \.rw-page\[data-light\], \.rw-page\[data-mood\]\)\s*\{\s*--rw-backdrop: none;\s*color-scheme: light;/);
    expect(code).toMatch(/:where\(\.rw-page\)\s*\{[^}]*position: relative;\s*isolation: isolate;/);
    const layer = /\.rw-page::before\s*\{([^}]*)\}/.exec(code)?.[1] ?? '';
    for (const line of ['content: "";', 'position: absolute;', 'inset: 0;', 'z-index: -1;', 'pointer-events: none;', 'background: var(--rw-backdrop);']) {
      expect(layer).toContain(line);
    }
  });

  it('gives a page inside a page the colours, but no second ground and no second effect', () => {
    expect(code).toMatch(/:where\(\.rw-page \.rw-page\)\s*\{\s*background-color: transparent;\s*\}/);
    expect(code).toMatch(/\.rw-page \.rw-page::before\s*\{\s*content: none;\s*\}/);
  });
});

describe('the shared parts in components/common/page/', () => {
  const files = readdirSync(partsDir, { recursive: true })
    .map(String)
    .filter((file) => /\.tsx?$/.test(file));
  const sources = files.map((file) => [file, readFileSync(`${partsDir}${file}`, 'utf8')] as const);

  it('are all read', () => {
    expect(files.length).toBeGreaterThan(15);
  });

  it.each(sources)('%s names no mood and does not ask which one is on', (file, source) => {
    for (const mood of moods) {
      expect(source, `the mood "${mood.name}" as a value`).not.toMatch(new RegExp(`['"\`]${mood.name}['"\`]`));
      if (mood.mood) {
        expect(source, `the mood "${mood.mood}" as a value`).not.toMatch(new RegExp(`['"\`]${mood.mood}['"\`]`));
      }
    }
    // Only the page scope writes the attributes, from the values it is handed.
    if (file !== 'Page.tsx') expect(source).not.toMatch(/data-(light|mood|still)|dataset\.(light|mood|still)/);
    expect(source).not.toMatch(/\[data-(light|mood|still)/);
  });

  it.each(sources)('%s takes its colours from the six page colours only', (_file, source) => {
    // No ink-and-gold ramp, no raw colour, no colour function: nothing a mood could not restyle.
    expect(source).not.toMatch(/\b(slate|amber|stone|indigo|gray|zinc|neutral|red|yellow|emerald|violet|sky|rose)-\d{2,3}\b/);
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|hsl|oklch)a?\(/);
    expect(source).not.toMatch(/\b(text|bg|border|fill|stroke|decoration|outline|ring)-(white|black)\b/);
    for (const [, name] of source.matchAll(/\b(?:text|bg|border|fill|stroke|decoration|outline)-rw-([a-z]+)/g)) {
      expect(PAGE_COLOURS as readonly string[]).toContain(name);
    }
  });

  it.each(sources)('%s marks words at text size with rw-accent', (file, source) => {
    // Display type in the accent keeps the colour itself: a break line's words and
    // an initial in its circle.
    const displayType = ['BreakLine.tsx', 'Initial.tsx'];
    const written = source.match(/\btext-rw-rubric\b/g)?.length ?? 0;
    expect(written).toBe(displayType.includes(file.replace(/\\/g, '/')) ? 1 : 0);
    expect(source).not.toMatch(/\bdecoration-rw-/);
  });

  it.each(sources)('%s keeps what it draws as a ground when a forced palette repaints grounds', (file, source) => {
    // A Windows contrast theme paints every ground as the page's. A mark drawn as a ground in
    // ink, soft ink, a rule or the accent (a filled dot, a spoiler's bar) would vanish, so the
    // string that draws it also says what it is in a forced palette. A hairline or a divider is
    // a border instead, which a forced palette keeps. The filled button is the one counted
    // exception: its fill may go, and an edge (forced-colors:border) keeps it a button.
    const literals = [...source.matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)].map(([, , text]) => text);
    const drawn = literals.filter((text) => /(^|\s)bg-rw-(ink|soft|rule|rubric)(\/\d+)?(?=\s|$)/.test(text));
    if (file === 'FilledButton.tsx') {
      expect(drawn).toHaveLength(1);
      expect(source).toContain("'forced-colors:border'");
      return;
    }
    for (const text of drawn) {
      expect(text, `${file}: "${text}" vanishes in a forced palette`).toMatch(/forced-colors:bg-\[CanvasText\]/);
      expect(text).toContain('forced-color-adjust-none');
    }
  });

  it.each(sources)('%s points at nothing by a hash address', (_file, source) => {
    expect(source).not.toMatch(/href=["'{`]*#/);
  });

  it.each(sources)('%s builds no class name at run time and uses no icon', (_file, source) => {
    // (The type of a `data-` attribute's name is not a class name.)
    expect(source.replace(/`data-\$\{string\}`/g, '')).not.toMatch(/-\$\{/);
    expect(source).not.toMatch(/lucide-react|\/Icons'|from '\.\.\/Button'/);
  });
});

describe('reading the colour sets (tests/helpers/pageMoods.ts)', () => {
  const SIX = '--rw-paper: #101010; --rw-plate: #181818; --rw-ink: #eeeeee; --rw-soft: #aaaaaa; --rw-rule: #333333; --rw-rubric: #dddddd;';
  const inBlock = (rules: string): string =>
    `/* >>> illustrated page: design system (start) */\n@layer base {\n${rules}\n}\n/* <<< illustrated page: design system (end) */`;
  const read = (rules: string) => readPageColours(inBlock(rules)).moods.map(({ name, light, mood, isDefault }) => ({ name, light, mood, isDefault }));

  it('finds a set named by a light ("light"|"dark"), by a mood, or by both in either order', () => {
    expect(read(`.rw-page[data-light="dark"] { ${SIX} }`)).toEqual([{ name: 'dark', light: 'dark', mood: undefined, isDefault: false }]);
    expect(read(`.rw-page[data-mood="frost"] { ${SIX} }`)).toEqual([{ name: 'frost', light: undefined, mood: 'frost', isDefault: false }]);
    expect(read(`.rw-page[data-light="dark"][data-mood="storm"] { ${SIX} }`)).toEqual([
      { name: 'dark-storm', light: 'dark', mood: 'storm', isDefault: false },
    ]);
    expect(read(`.rw-page[data-mood="storm"][data-light="dark"] { ${SIX} }`)).toEqual([
      { name: 'dark-storm', light: 'dark', mood: 'storm', isDefault: false },
    ]);
  });

  it('deduplicates shorthand selectors inside a grouped rule while keeping distinct sets', () => {
    expect(
      read(`.rw-page:where(:not(.rw-page .rw-page)),\n.rw-page[data-light="light"],\n.rw-page[data-mood="paper"],\n.rw-page[data-light="light"][data-mood="paper"] { ${SIX} }`)
    ).toEqual([
      { name: 'light-paper', light: 'light', mood: 'paper', isDefault: true },
    ]);
    expect(
      read(`.rw-page:where(:not(.rw-page .rw-page)),\n.rw-page[data-light="light"][data-mood="paper"],\n.rw-page[data-light="light"][data-mood="dust"] { ${SIX} }`)
    ).toEqual([
      { name: 'light-paper', light: 'light', mood: 'paper', isDefault: true },
      { name: 'light-dust', light: 'light', mood: 'dust', isDefault: true },
    ]);
  });

  it('counts twenty-four sets when twelve moods are each written in two lights', () => {
    const twelve = ['paper', 'candle', 'noir', 'forest', 'water', 'frost', 'ember', 'arcane', 'stone', 'storm', 'dust', 'court'];
    const rules = twelve.flatMap((mood) => ['light', 'dark'].map((light) => `.rw-page[data-light="${light}"][data-mood="${mood}"] { ${SIX} }`));
    expect(read(rules.join('\n'))).toHaveLength(24);
  });

  it.each([
    ['a mood name inside data-light', `.rw-page[data-light="candle"] { ${SIX} }`],
    ['storm inside data-light', `.rw-page[data-light="storm"] { ${SIX} }`],
    ['a class on the page', `.rw-page.storm { ${SIX} }`],
    ['a part inside the page', `.rw-page [data-mood="storm"] { ${SIX} }`],
    ['a negated attribute', `.rw-page[data-light="dark"]:not([data-mood]) { ${SIX} }`],
    ['an attribute without a value', `.rw-page[data-mood] { --rw-ink: #000000; }`],
    ['one colour for an element that is not the page', `.candle { --rw-rubric: #ffffff; }`],
    ['the same attribute twice', `.rw-page[data-mood="a"][data-mood="b"] { ${SIX} }`],
    ['a set in the reader\'s own dark scheme', `@media (prefers-color-scheme: dark) { .rw-page { ${SIX} } }`],
    ['an adjustment on something other than the page', `@media (prefers-contrast: more) { .rw-page aside { --rw-soft: #000000; } }`],
  ])('throws on a rule that sets a page colour and cannot be read: %s', (_what, rule) => {
    expect(() => readPageColours(inBlock(rule))).toThrow(/sets a page colour/);
  });

  it('leaves alone a rule that only reads the colours', () => {
    expect(read(`.rw-page ::selection { color: var(--rw-ink); }\n.rw-page[data-light="dark"][data-mood="candle"] { ${SIX} }`)).toHaveLength(1);
  });
});

describe('no dotted, dashed or wavy line under words', () => {
  // The files of a page: the shared parts, and every component that puts a page on screen or
  // builds from the parts. A screen that moves to the page is read here from that day.
  const componentsDir = resolve(process.cwd(), 'components');
  const pageFiles = readdirSync(componentsDir, { recursive: true })
    .map(String)
    .map((file) => file.replace(/\\/g, '/'))
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => [file, readFileSync(join(componentsDir, file), 'utf8')] as const)
    .filter(([file, source]) => file.startsWith('common/page/') || /components\/common\/page['"]|['"`\s]rw-page\b|<Page[\s>]/.test(source));

  /** The lines that are not under words, and the files that may draw them, each a counted decision. */
  const ALLOWED: Record<string, Record<string, number>> = {
    // The dots of a leader run between a name and its value.
    'common/page/LeaderRow.tsx': { 'border-dotted': 1 },
    // The frame round a clicked line is round it, on rules that hold no words.
    'common/page/EditableLine.tsx': { 'border-dashed': 1 },
  };

  it('reads the shared parts and the record pages at least', () => {
    expect(pageFiles.length).toBeGreaterThan(15);
    expect(pageFiles.map(([file]) => file)).toContain('editors/record/RecordPage.tsx');
  });

  it.each(pageFiles)('%s writes none', (file, source) => {
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const found = sourceLinesUnderWords(code);
    const allowed = ALLOWED[file] ?? {};
    expect(found.filter((shape) => !(shape in allowed))).toEqual([]);
    for (const [shape, times] of Object.entries(allowed)) {
      expect(code.split(shape).length - 1, `${file}: ${shape}`).toBe(times);
    }
    // An older link drawn as it is would bring its dotted or wavy underline onto the page.
    expect(oldLinksMounted(code)).toEqual([]);
  });

  it.each([
    ['decoration-dotted', '<span className="underline decoration-dotted">x</span>'],
    ['a variant of it', '<span className="underline hover:decoration-wavy">x</span>'],
    ['decoration-[dotted]', '<span className="underline decoration-[dotted]">x</span>'],
    ['an arbitrary property', '<span className="underline [text-decoration-style:dotted]">x</span>'],
    ['an arbitrary shorthand', '<span className="[text-decoration:underline_wavy]">x</span>'],
    ['an inline style', "<span style={{ textDecorationStyle: 'dotted' }}>x</span>"],
    ['an inline shorthand', "<span style={{ textDecoration: 'underline wavy' }}>x</span>"],
    ['a dotted border under a word', '<span className="border-b border-dotted">x</span>'],
    ['a dashed border', '<span className="border-b-2 border-dashed">x</span>'],
    ['an inline border', "<span style={{ borderBottom: '1px dotted' }}>x</span>"],
    ['plain CSS', '.name { text-decoration: underline dotted; }'],
    ['plain CSS, the long way', '.name { border-bottom-style: dashed; }'],
  ])('the check finds %s', (_what, source) => {
    expect(sourceLinesUnderWords(source)).not.toEqual([]);
  });

  it('the check passes a solid underline and a solid rule', () => {
    expect(sourceLinesUnderWords('<span className="underline underline-offset-4 border-b border-rw-rule">x</span>')).toEqual([]);
    expect(sourceLinesUnderWords("<span style={{ textDecoration: 'underline solid 1px' }}>x</span>")).toEqual([]);
  });

  it('the older links are what it is there to catch', () => {
    // Mounted on a page as they are, each would draw the line the owner turned down.
    const old = (file: string) => readFileSync(join(componentsDir, file), 'utf8');
    expect(sourceLinesUnderWords(old('common/EntityLink.tsx'))).toContain('decoration-dotted');
    expect(sourceLinesUnderWords(old('common/LinkedText.tsx'))).toContain('decoration-wavy');
    expect(oldLinksMounted('<p><EntityLink entityType="npc" entityId="a" label="Ilsa" /></p>')).toHaveLength(1);
    expect(oldLinksMounted('<LinkedText text={value} onNavigate={(type, id) => go(type, id)} />')).toHaveLength(1);
    expect(oldLinksMounted('<LinkedText text={value} onNavigate={(type, id) => go(type, id)} linkClassName="rw-link" />')).toEqual([]);
  });
});
