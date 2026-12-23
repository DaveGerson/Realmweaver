/**
 * The illustrated page's colour sets, read from index.css's "illustrated page: design system"
 * block, and the colour arithmetic to check them. index.css is the only place a set is named,
 * so every check that runs "over each mood" (tests/pageMoods.test.ts, the specimen's browser
 * test) reads the list from here: a set added to the stylesheet is checked the same day, with
 * no test to edit.
 *
 * What counts as a set: any rule in the block that gives one of the six colours a value. Its
 * selectors may ask the page for a light, a mood, or both, in any grouping:
 *
 *   .rw-page[data-light="candle"]
 *   .rw-page[data-mood="frost"]
 *   .rw-page[data-light="dark"][data-mood="storm"], .rw-page[data-mood="storm"][data-light="dim"]
 *   .rw-page:where(:not(.rw-page .rw-page))        (the page with no attribute: the default)
 *
 * A rule that sets a page colour and cannot be read this way is an error here, not a set that
 * goes unchecked: `readPageMoods` throws and says which rule. The one known adjustment (soft
 * ink and hairlines under `prefers-contrast: more`) is returned apart, as `adjustments`.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const PAGE_COLOURS = ['paper', 'plate', 'ink', 'soft', 'rule', 'rubric'] as const;
export type PageColour = (typeof PAGE_COLOURS)[number];

export interface PageMood {
  /** A name for test titles and picture files: the light, the mood, or both ("candle", "dark-storm"). */
  name: string;
  /** The `data-light` its selector asks for, when it asks. */
  light?: string;
  /** The `data-mood` its selector asks for, when it asks. */
  mood?: string;
  /** True for the set a page with neither attribute shows. */
  isDefault: boolean;
  /** Every `--rw-*` colour the rule sets, as written. */
  colours: Partial<Record<PageColour, string>>;
  /** The set's `--rw-backdrop`, when it has one. */
  backdrop?: string;
  /** The rule's `color-scheme`, when it says one (a page is light unless its set says dark). */
  scheme?: string;
  /** Every declaration of the rule, property to value, for checks on what else it holds. */
  declarations: Record<string, string>;
}

/** A rule that changes some of a set's colours for a reader's setting, without being a set. */
export interface PageAdjustment {
  /** The at-rule it sits in ("@media (prefers-contrast: more)"). */
  when: string;
  selector: string;
  declarations: Record<string, string>;
}

const START = '>>> illustrated page: design system (start)';
const END = '<<< illustrated page: design system (end)';

export function readIndexCss(): string {
  // From the checkout's root, where Vitest and Playwright both run (a jsdom test file has no
  // file: address of its own to work from).
  return readFileSync(resolve(process.cwd(), 'index.css'), 'utf8');
}

/** Where the design system's marked block starts and ends in a stylesheet. */
function blockSpan(css: string): [from: number, to: number] {
  const starts = css.split(START).length - 1;
  const ends = css.split(END).length - 1;
  if (starts !== 1 || ends !== 1) {
    throw new Error(`index.css must hold exactly one design system block (found ${starts} start and ${ends} end lines)`);
  }
  return [css.lastIndexOf('/*', css.indexOf(START)), css.indexOf('*/', css.indexOf(END)) + 2];
}

/** The design system's marked block: from the comment that opens it to the comment that closes it. */
export function designSystemBlock(css: string = readIndexCss()): string {
  const [from, to] = blockSpan(css);
  return css.slice(from, to);
}

/** The stylesheet with the design system's block taken out: what the app was before it. */
export function withoutDesignSystemBlock(css: string = readIndexCss()): string {
  const [from, to] = blockSpan(css);
  return css.slice(0, from) + css.slice(to);
}

/** The stylesheet with more CSS written at the end of the block, just inside its closing mark. */
export function withInDesignSystemBlock(extra: string, css: string = readIndexCss()): string {
  const at = css.lastIndexOf('/*', css.indexOf(END));
  return `${css.slice(0, at)}${extra}\n${css.slice(at)}`;
}

export const withoutComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

export interface LeafRule {
  /** The at-rules it sits in, outermost first ("@layer base", "@media (prefers-contrast: more)"). */
  context: string[];
  /** Its selector list, or the at-rule's own head for a leaf at-rule ("@property --x"). */
  selector: string;
  body: string;
}

/**
 * Every rule of a stylesheet that holds declarations and no rule of its own, in the order
 * written. A rule with nested rules (`&:hover { ... }`) is a context for them, and its own
 * declarations are a rule too.
 */
export function leafRules(css: string): LeafRule[] {
  const text = withoutComments(css);
  const out: LeafRule[] = [];
  const walk = (from: number, to: number, context: string[]): void => {
    let i = from;
    let head = '';
    let own = '';
    while (i < to) {
      const char = text[i];
      if (char === '{') {
        const close = matching(text, i);
        const selector = head.trim();
        const inner = text.slice(i + 1, close);
        if (inner.includes('{')) {
          walk(i + 1, close, [...context, selector]);
        } else {
          out.push({ context, selector, body: inner });
        }
        head = '';
        i = close + 1;
      } else if (char === ';') {
        own += `${head};`;
        head = '';
        i += 1;
      } else {
        head += char;
        i += 1;
      }
    }
    own += head;
    // Declarations written beside nested rules belong to the rule that holds them.
    if (context.length > 0 && own.trim() && /:/.test(own)) {
      out.push({ context: context.slice(0, -1), selector: context[context.length - 1], body: own });
    }
  };
  walk(0, text.length, []);
  return out;
}

/** The index of the brace that closes the one at `open`, strings and all. */
function matching(text: string, open: number): number {
  let depth = 0;
  let quote = '';
  for (let i = open; i < text.length; i += 1) {
    const char = text[i];
    if (quote) {
      if (char === '\\') i += 1;
      else if (char === quote) quote = '';
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  throw new Error('index.css: a brace is never closed');
}

/** A block's declarations, split at the semicolons that end them (not the one inside `url(data:image/svg+xml;...)`). */
function splitDeclarations(body: string): string[] {
  const lines: string[] = [];
  let depth = 0;
  let quote = '';
  let current = '';
  for (const char of body) {
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '(') {
      depth += 1;
    } else if (char === ')') {
      depth -= 1;
    }
    if (char === ';' && depth === 0 && !quote) {
      lines.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  return [...lines, current];
}

function declarationsOf(body: string): Record<string, string> {
  const declarations: Record<string, string> = {};
  for (const line of splitDeclarations(body)) {
    const at = line.indexOf(':');
    if (at < 0) continue;
    declarations[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return declarations;
}

/** A selector list split at its top-level commas (not the ones inside `:where(a, button)`). */
export function splitSelectors(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of list) {
    if (char === '(' || char === '[') depth += 1;
    if (char === ')' || char === ']') depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  return [...parts, current].map((part) => part.trim()).filter(Boolean);
}

const SETS_A_COLOUR = new RegExp(`^--rw-(${PAGE_COLOURS.join('|')})$`);
const DEFAULT_PAGE = ':where(:not(.rw-page .rw-page))';
const VALID_LIGHTS = new Set(['light', 'dark']);
/** The adjustments the tests know how to check. Another one must be taught here, with its check. */
const KNOWN_ADJUSTMENTS = ['@media (prefers-contrast: more)'];

/** What one selector of a set asks of the page, or null when it is not a shape these tests read. */
function readSetSelector(selector: string): { light?: string; mood?: string; isDefault: boolean } | null {
  if (!selector.startsWith('.rw-page')) return null;
  let rest = selector.slice('.rw-page'.length);
  const asks: { light?: string; mood?: string; isDefault: boolean } = { isDefault: false };
  while (rest) {
    if (rest.startsWith(DEFAULT_PAGE)) {
      asks.isDefault = true;
      rest = rest.slice(DEFAULT_PAGE.length);
      continue;
    }
    const attribute = /^\[data-(light|mood)="([a-z][a-z0-9-]*)"\]/.exec(rest);
    if (!attribute) return null;
    const [whole, which, value] = attribute;
    // Enforce the data-light rule: data-light holds ONLY "light" or "dark", never a mood name.
    if (which === 'light' && !VALID_LIGHTS.has(value)) return null;
    if (asks[which as 'light' | 'mood'] !== undefined) return null;
    asks[which as 'light' | 'mood'] = value;
    rest = rest.slice(whole.length);
  }
  // The default is the page with no attribute; a light or a mood on the same selector contradicts it.
  if (asks.isDefault && (asks.light || asks.mood)) return null;
  return asks;
}

/** True when `shorthand` is a strict attribute subset of `full` within the same grouped CSS rule. */
function isShorthandSubsetOf(
  shorthand: { light?: string; mood?: string },
  full: { light?: string; mood?: string }
): boolean {
  if (shorthand.light === full.light && shorthand.mood === full.mood) return false;
  const lightMatches = shorthand.light === undefined || shorthand.light === full.light;
  const moodMatches = shorthand.mood === undefined || shorthand.mood === full.mood;
  return lightMatches && moodMatches;
}

/** Every colour set and every adjustment the block holds, in the order written. Throws on a rule it cannot read. */
export function readPageColours(css: string = readIndexCss()): { moods: PageMood[]; adjustments: PageAdjustment[] } {
  const moods: PageMood[] = [];
  const adjustments: PageAdjustment[] = [];
  for (const rule of leafRules(designSystemBlock(css))) {
    const declarations = declarationsOf(rule.body);
    if (!Object.keys(declarations).some((property) => SETS_A_COLOUR.test(property))) continue;
    const where = `${[...rule.context, rule.selector].join(' { ')}`;
    const outside = rule.context.filter((at) => at !== '@layer base');
    if (outside.length > 0) {
      if (outside.length !== 1 || !KNOWN_ADJUSTMENTS.includes(outside[0]) || rule.selector !== '.rw-page') {
        throw new Error(
          `index.css: "${where}" sets a page colour where the mood tests cannot read it. ` +
            'Teach tests/helpers/pageMoods.ts this shape, and add its contrast check, before adding the rule.'
        );
      }
      adjustments.push({ when: outside[0], selector: rule.selector, declarations });
      continue;
    }
    const selectors = splitSelectors(rule.selector);
    const asks = selectors.map(readSetSelector);
    if (asks.some((ask) => ask === null)) {
      throw new Error(
        `index.css: "${where}" sets a page colour with a selector the mood tests cannot read. A set's selector is ` +
          '`.rw-page` with `[data-light="light"|"dark"]`, `[data-mood="..."]` or both (`data-light` never holds a mood name); ' +
          `the default adds \`.rw-page${DEFAULT_PAGE}\`.`
      );
    }
    const colours: Partial<Record<PageColour, string>> = {};
    for (const colour of PAGE_COLOURS) {
      const value = declarations[`--rw-${colour}`];
      if (value !== undefined) colours[colour] = value;
    }
    const read = asks as Array<{ light?: string; mood?: string; isDefault: boolean }>;
    const isDefault = read.some((ask) => ask.isDefault);
    const nonDefault = read.filter((ask) => !ask.isDefault);
    const named = nonDefault.filter(
      (candidate) => !nonDefault.some((other) => isShorthandSubsetOf(candidate, other))
    );
    // A rule that is only the default still is a set: it is checked under the name "default".
    for (const ask of named.length > 0 ? named : [{ light: undefined, mood: undefined }]) {
      moods.push({
        name: [ask.light, ask.mood].filter(Boolean).join('-') || 'default',
        light: ask.light,
        mood: ask.mood,
        isDefault,
        colours,
        backdrop: declarations['--rw-backdrop'],
        scheme: declarations['color-scheme'],
        declarations,
      });
    }
  }
  return { moods, adjustments };
}

/** Every colour set the block defines, in the order written. */
export function readPageMoods(css: string = readIndexCss()): PageMood[] {
  return readPageColours(css).moods;
}

export type Rgb = readonly [number, number, number];

/** `#rgb` or `#rrggbb` to its three channels; anything else is null. */
export function hexToRgb(hex: string): Rgb | null {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(hex);
  if (short) return [short[1], short[2], short[3]].map((c) => parseInt(c + c, 16)) as unknown as Rgb;
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return long ? ([long[1], long[2], long[3]].map((c) => parseInt(c, 16)) as unknown as Rgb) : null;
}

/** WCAG 2 relative luminance. */
export function luminance([r, g, b]: Rgb): number {
  const linear = (channel: number): number => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** WCAG 2 contrast ratio of two colours, 1 to 21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** What CSS `color-mix(in srgb, a <share>, b)` gives: `share` of `a`, the rest `b`. */
export function mixSrgb(a: Rgb, b: Rgb, share: number): Rgb {
  return [0, 1, 2].map((i) => Math.round(a[i] * share + b[i] * (1 - share))) as unknown as Rgb;
}
