/**
 * Checks on the illustrated page's rules that read a stylesheet or a source file
 *. Used by tests/pageScope.test.ts and tests/pageMoods.test.ts.
 *
 *  - `compileIndexCss` builds a stylesheet the way the app's build does (Tailwind's own
 *    compiler over the checkout's sources), so a claim about "what the app is given" is
 *    checked on the compiled rules, not on the text of index.css.
 *  - `pageScopeViolations` compares the app's stylesheet without the design system's block
 *    with the same stylesheet with it: an older screen is unchanged exactly when nothing is
 *    listed.
 *  - `sourceLinesUnderWords` finds, in a source file, every way of writing a dotted, dashed or
 *    wavy line. The DOM's side of that check is tests/helpers/linesUnderWords.ts.
 */
import { join } from 'node:path';
import { compile } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';
import { leafRules, splitSelectors, type LeafRule } from './pageMoods';

/** Compiles a stylesheet as index.css, over every source file the app's build scans. */
export async function compileIndexCss(css: string, root: string = process.cwd()): Promise<string> {
  const compiler = await compile(css, { base: root, from: join(root, 'index.css'), onDependency() {} });
  const own =
    compiler.root === 'none'
      ? []
      : compiler.root === null
        ? [{ base: root, pattern: '**/*', negated: false }]
        : [{ ...compiler.root, negated: false }];
  const scanner = new Scanner({ sources: [...own, ...compiler.sources] });
  return compiler.build(scanner.scan());
}

const isAtRule = (head: string): boolean => head.startsWith('@');

/** One rule as a line of text: where it sits, what it selects and what it declares. */
const written = (rule: LeafRule): string =>
  `${[...rule.context, rule.selector].join(' > ')} {${rule.body.replace(/\s+/g, ' ').trim()}}`;

/** The style rule a (possibly nested) rule hangs from: the first selector on its way down that is not an at-rule. */
const anchorOf = (rule: LeafRule): string | null => [...rule.context, rule.selector].find((head) => !isAtRule(head)) ?? null;

/** True when a `~` or a `+` combinator stands outside every bracket: it reaches an element's siblings. */
function reachesSiblings(selector: string): boolean {
  let depth = 0;
  for (let i = 0; i < selector.length; i += 1) {
    const char = selector[i];
    if (char === '\\') i += 1;
    else if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
    else if ((char === '~' || char === '+') && depth === 0) return true;
  }
  return false;
}

/** Where the bracket opened at `open` closes. */
function closing(selector: string, open: number): number {
  let depth = 0;
  for (let i = open; i < selector.length; i += 1) {
    if (selector[i] === '\\') i += 1;
    else if (selector[i] === '(') depth += 1;
    else if (selector[i] === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** `.rw-page`, then anything that is not more of the same class name, with no way out to a sibling. */
const startsAtPage = (selector: string): boolean =>
  selector.startsWith('.rw-page') && !/^[\w-]/.test(selector.slice('.rw-page'.length)) && !reachesSiblings(selector);

/**
 * True when one selector can only match a page or something inside one: it starts at
 * `.rw-page` (or at a `:where()` / `:is()` every branch of which does) and never steps
 * sideways to a sibling, which may be outside the page.
 */
export function scopedToPage(selector: string): boolean {
  const s = selector.trim();
  const lead = /^:(where|is)\(/.exec(s);
  if (!lead) return startsAtPage(s);
  const close = closing(s, lead[0].length - 1);
  if (close < 0) return false;
  const branches = splitSelectors(s.slice(lead[0].length, close));
  return branches.length > 0 && branches.every(startsAtPage) && !reachesSiblings(s.slice(close + 1));
}

/** True when a combinator stands outside every bracket: the selector reaches past the element it starts at. */
function reachesOtherElements(selector: string): boolean {
  let depth = 0;
  for (let i = 0; i < selector.length; i += 1) {
    const char = selector[i];
    if (char === '\\') i += 1;
    else if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
    else if (depth === 0 && /[\s>~+]/.test(char)) return true;
  }
  return false;
}

/**
 * True when one selector is a class a screen has to write to get it, with `rw-` in its name
 * (`.rw-story`, `.bg-rw-paper`, `.rw-link:hover`), and it styles that element alone. `.rw-page`
 * is not such a class: a rule that starts there must pass `scopedToPage`.
 */
export function optInClass(selector: string): boolean {
  const s = selector.trim();
  const first = /^\.((?:\\.|[\w-])+)/.exec(s);
  if (first === null) return false;
  const name = first[1].replace(/\\/g, '');
  return name.includes('rw-') && name !== 'rw-page' && !reachesOtherElements(s);
}

/**
 * What the design system's block does to a screen that is not a page. `without` and `withBlock`
 * are the compiled stylesheet without and with the block. Empty when every older rule is still
 * there, unchanged and in its place, and everything the block adds can only apply inside
 * `.rw-page` or through a class with `rw-` in its name.
 */
export function pageScopeViolations(without: string, withBlock: string): string[] {
  const before = leafRules(without).map(written);
  const afterRules = leafRules(withBlock);
  const after = afterRules.map(written);
  const violations: string[] = [];

  const old = new Map<string, number>();
  for (const rule of before) old.set(rule, (old.get(rule) ?? 0) + 1);
  const seen = new Map<string, number>();
  const kept: string[] = [];
  afterRules.forEach((rule, index) => {
    const text = after[index];
    const count = seen.get(text) ?? 0;
    if (count < (old.get(text) ?? 0)) {
      seen.set(text, count + 1);
      kept.push(text);
      return;
    }
    // A rule the block adds.
    const anchor = anchorOf(rule);
    const selectors = anchor === null ? [] : splitSelectors(anchor);
    if (selectors.length === 0 || !selectors.every((selector) => scopedToPage(selector) || optInClass(selector))) {
      violations.push(`added outside a page: ${text.slice(0, 200)}`);
    }
  });
  for (const [rule, count] of old) {
    if ((seen.get(rule) ?? 0) < count) violations.push(`an older rule is gone or changed: ${rule.slice(0, 200)}`);
  }
  if (violations.length === 0 && kept.join('\n') !== before.join('\n')) {
    violations.push('the older rules are no longer in the order they were in');
  }
  return violations;
}

/**
 * Every way a source file writes a dotted, dashed or wavy line, as the snippets found.
 * It reads class names (Tailwind's `decoration-*` and `border-*` styles, arbitrary properties
 * and values), inline styles and plain CSS. A leader's dots and a clicked line's frame are
 * such lines too: the caller decides which files may hold how many of them.
 */
export function sourceLinesUnderWords(source: string): string[] {
  const shapes = [
    // decoration-dotted, hover:decoration-wavy, decoration-[dashed]
    /(?<![\w-])(?:[\w-]+:)*decoration-\[?(?:dotted|dashed|wavy)\]?(?![\w-])/g,
    // border-dotted, border-b-dashed is not a class; border-dashed with any variant; outline-dashed
    /(?<![\w-])(?:[\w-]+:)*(?:border|outline|divide)-(?:dotted|dashed)(?![\w-])/g,
    // [text-decoration-style:dotted], [text-decoration:underline_wavy], [border-bottom:1px_dotted]
    /\[[\w-]*(?:decoration|border|outline)[\w-]*:[^\]]*(?:dotted|dashed|wavy)[^\]]*\]/g,
    // textDecorationStyle: 'dotted', textDecoration: 'underline wavy', borderBottomStyle: "dashed", borderBottom: '1px dotted'
    /(?:textDecoration\w*|border\w*|outline\w*)\s*:\s*[`'"][^`'"]*(?:dotted|dashed|wavy)[^`'"]*[`'"]/g,
    // text-decoration: underline dotted; border-bottom-style: dashed (CSS, or a style attribute)
    /(?:text-decoration[\w-]*|border[\w-]*|outline[\w-]*)\s*:\s*[^;{}"'`]*(?:dotted|dashed|wavy)/g,
  ];
  const found = new Set<string>();
  for (const shape of shapes) {
    for (const match of source.matchAll(shape)) found.add(match[0]);
  }
  return [...found];
}

/**
 * Old-look links a page file mounts as they are. `EntityLink` draws a dotted underline and
 * `LinkedText` a dotted one (a wavy one for a name two records share); on a page a name is
 * `rw-link`, so a page file hands `LinkedText` the page's link class and does not mount
 * `EntityLink` itself.
 */
export function oldLinksMounted(source: string): string[] {
  /** A JSX opening tag from its `<` to the `>` that ends it, past any `{...}` in its attributes. */
  const tagAt = (from: number): string => {
    let depth = 0;
    for (let i = from; i < source.length; i += 1) {
      if (source[i] === '{') depth += 1;
      else if (source[i] === '}') depth -= 1;
      else if (source[i] === '>' && depth === 0) return source.slice(from, i + 1);
    }
    return source.slice(from);
  };
  const found: string[] = [];
  for (const match of source.matchAll(/<EntityLink\b/g)) found.push(tagAt(match.index).replace(/\s+/g, ' ').slice(0, 80));
  for (const match of source.matchAll(/<LinkedText\b/g)) {
    const tag = tagAt(match.index);
    if (!/\blinkClassName=/.test(tag)) found.push(tag.replace(/\s+/g, ' ').slice(0, 80));
  }
  return found;
}
