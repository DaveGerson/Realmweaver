/**
 * The page's text against what lies behind it, measured in the browser: 4.5:1 or better in every light.
 *
 * What it measures, under `root`, in the state the page is in when it is called:
 * - every element that holds words of its own (direct text nodes) and is shown: its computed
 *   colour, over the background colours of its ancestors (each laid over the one behind it, alpha
 *   and all), with any opacity on the way;
 * - a gradient behind the words (a gilded button's gold): the words against each of its colour
 *   stops, and the worst of them must clear the bar, since the words may sit over any part of it;
 * - text painted with a gradient (text-gilded), checked at every stop;
 * - the placeholder of an empty text field, by its own colour (`::placeholder`);
 * - text drawn in an SVG (`<text>`), by its fill.
 * WCAG's two bars apply, with no slack: 4.5:1, or 3:1 for large text (24 px, or 18.66 px bold).
 *
 * What it does not measure, so a pass says nothing about these:
 * - any state the page is not in: hover, focus, a pressed or open control, another light;
 * - a background that is an image (the colour under it is read instead), and anything drawn inside an image or a canvas;
 * - an icon or any drawing without words (an SVG with no `<text>`);
 * - a disabled control (WCAG leaves it out);
 * - words that are not shown (`sr-only`, hidden, zero-sized);
 * - anything inert: the page behind an open dialog is not read. To check a dialog, pass a `root`
 *   inside it; to check the page, call this with no dialog open.
 * A call that finds nothing to measure fails: it can never pass on an empty or inert root.
 */
import { expect, type Page } from '@playwright/test';

/** Waits until nothing on the page is still moving (an animation that never ends is not waited for). */
async function animationsSettled(page: Page, where: string): Promise<void> {
  await expect.poll(
    () => page.evaluate(() => document.getAnimations().every(animation =>
      animation.playState !== 'running' || animation.effect?.getComputedTiming().endTime === Infinity,
    )),
    { message: `${where} has stopped moving` },
  ).toBe(true);
}

export interface LowContrast {
  words: string;
  ratio: number;
  needs: number;
  color: string;
  behind: string;
  where: string;
}

export interface ContrastReading {
  /** How many pieces of shown text were measured. */
  measured: number;
  /** Those below their bar. */
  low: LowContrast[];
}

/** Every piece of shown text under `root`, measured: how many, and which are below their bar. */
export async function readContrast(page: Page, root: string): Promise<ContrastReading> {
  return page.evaluate((selector) => {
    const failed = (words: string): ContrastReading => ({
      measured: 0,
      low: [{ words, ratio: 0, needs: 0, color: '', behind: '', where: '' }],
    });
    const top = document.querySelector(selector);
    if (!top) return failed(`no element matches ${selector}`);
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return failed('no canvas to read colours with');
    /** Any CSS colour (oklab, color-mix, a name) as r, g, b in 0..255 and alpha in 0..1. */
    const rgba = (css: string): [number, number, number, number] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (
      front: [number, number, number, number],
      back: [number, number, number],
    ): [number, number, number] => [
      front[0] * front[3] + back[0] * (1 - front[3]),
      front[1] * front[3] + back[1] * (1 - front[3]),
      front[2] * front[3] + back[2] * (1 - front[3]),
    ];
    const luminance = ([r, g, b]: [number, number, number]) => {
      const lin = (c: number) => {
        const v = c / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    };
    const hex = (c: [number, number, number]) =>
      `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
    /** `text` split at its top-level spaces or commas (not inside a colour's own brackets). */
    const split = (text: string, at: RegExp): string[] => {
      const parts: string[] = [];
      let depth = 0;
      let part = '';
      for (const ch of text) {
        if (ch === '(') depth += 1;
        if (ch === ')') depth -= 1;
        if (depth === 0 && at.test(ch)) {
          if (part.trim()) parts.push(part.trim());
          part = '';
          continue;
        }
        part += ch;
      }
      if (part.trim()) parts.push(part.trim());
      return parts;
    };
    /** The colour stops of each gradient in a computed `background-image`, the topmost layer first. */
    const gradients = (image: string, current: string): string[][] =>
      split(image, /,/)
        .map((layer) => /^(?:repeating-)?(?:linear|radial|conic)-gradient\((.*)\)$/s.exec(layer)?.[1])
        .filter((inner): inner is string => inner !== undefined)
        .map((inner) =>
          split(inner, /,/)
            .flatMap((stop) => split(stop, /\s/))
            .filter((word) => CSS.supports('color', word))
            .map((word) => (word.toLowerCase() === 'currentcolor' ? current : word)),
        )
        .filter((stops) => stops.length > 0);

    let measured = 0;
    const low: LowContrast[] = [];
    for (const el of Array.from(top.querySelectorAll<HTMLElement | SVGElement>('*'))) {
      const field = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
      const placeholder =
        field && !field.value ? (field.getAttribute('placeholder') ?? '').trim() : '';
      const words =
        placeholder ||
        Array.from(el.childNodes)
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent ?? '')
          .join('')
          .trim();
      if (!words) continue;
      if (el.closest(':disabled, [aria-disabled="true"], [inert]')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) continue;
      const style = getComputedStyle(el);
      if (style.visibility !== 'visible' || style.display === 'none') continue;
      const chain: Element[] = [];
      for (let node: Element | null = el; node; node = node.parentElement) chain.unshift(node);
      // Everything the words may sit on: one colour, or one per stop of a gradient behind them.
      let behinds: [number, number, number][] = [[255, 255, 255]];
      let opacity = 1;
      let shown = true;
      for (const node of chain) {
        const s = getComputedStyle(node);
        if (s.display === 'none' || s.visibility === 'hidden') shown = false;
        const fill = rgba(s.backgroundColor);
        if (fill[3] > 0) behinds = behinds.map((back) => over(fill, back));
        if (!/\btext\b/.test(s.backgroundClip)) {
          for (const stops of gradients(s.backgroundImage, s.color).reverse()) {
            const laid = stops.flatMap((stop) => behinds.map((back) => over(rgba(stop), back)));
            behinds = Array.from(new Map(laid.map((c) => [hex(c), c])).values());
          }
        }
        opacity *= parseFloat(s.opacity || '1');
      }
      if (!shown || opacity === 0) continue;
      const inSvg = el instanceof SVGElement && el.tagName.toLowerCase() !== 'svg';
      const colour = placeholder
        ? getComputedStyle(el, '::placeholder').color
        : inSvg
          ? style.fill
          : style.color;
      // With background-clip: text the transparent foreground lets the gradient through.
      const stops = /\btext\b/.test(style.backgroundClip) ? gradients(style.backgroundImage, style.color).flat() : [];
      const inks = stops.length && rgba(colour)[3] === 0 ? stops.map(stop => rgba(stop)) : [rgba(colour)];
      const against = (back: [number, number, number], ink: ReturnType<typeof rgba>) => {
        const drawn = over([ink[0], ink[1], ink[2], ink[3] * opacity], back);
        const [light, dark] = [luminance(drawn), luminance(back)].sort((a, b) => b - a);
        return { drawn, back, ratio: (light + 0.05) / (dark + 0.05) };
      };
      const { drawn, back: behind, ratio } = behinds
        .flatMap(back => inks.map(ink => against(back, ink)))
        .reduce((worst, next) => (next.ratio < worst.ratio ? next : worst));
      const size = parseFloat(style.fontSize);
      const bold = Number(style.fontWeight) >= 700;
      const needs = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
      measured += 1;
      if (ratio < needs) {
        low.push({
          words: `${placeholder ? '(placeholder) ' : ''}${words.slice(0, 60)}`,
          ratio: Math.round(ratio * 100) / 100,
          needs,
          color: hex(drawn),
          behind: hex(behind),
          where: `${el.tagName.toLowerCase()}.${String(el.getAttribute('class') ?? '').slice(0, 90)}`,
        });
      }
    }
    return { measured, low };
  }, root);
}

/** Every piece of shown text under `root` whose contrast is below its bar. */
export async function lowContrast(page: Page, root: string): Promise<LowContrast[]> {
  return (await readContrast(page, root)).low;
}

/**
 * No shown text under `root` is below its contrast bar, and there was text to measure. The page is
 * read once it has stopped moving: a fade-in or a colour on its way from one light to the other
 * is not a state anyone reads.
 */
export async function expectReadable(
  page: Page,
  where: string,
  root = 'body',
): Promise<void> {
  await animationsSettled(page, where);
  const reading = await readContrast(page, root);
  expect(
    reading.low,
    `${where}: every shown word has 4.5:1 against what is behind it (3:1 when large)`,
  ).toEqual([]);
  expect(
    reading.measured,
    `${where}: there were shown words to measure under ${root} (an inert or empty root measures nothing)`,
  ).toBeGreaterThan(0);
}
