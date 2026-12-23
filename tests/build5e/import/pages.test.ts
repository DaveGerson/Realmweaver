/**
 * tests/build5e/import/pages.test.ts — the page texts a manifest carries (step 1, S6).
 *
 * Spec, "What the manifests are": page 1 is `sheet.printed_computed_and_live_state`, page 2
 * `inventory.page_2.printed_evidence`, page N >= 3 `evidence.page_N.complete_text`. The
 * line-level observed fields and `inventory.page_N` (N >= 3) repeat those pages and are only a
 * cross-check, so they are not page texts. A file that is not a manifest gets a plain error
 * (review focus 1; the file picker and `importManifest` build on it).
 *
 * The page structure helpers (`pageKind`, the coin and block regions, the furniture a page
 * repeats) are tested on short invented pages; the synthetic manifests give the end-to-end cases.
 */
import { describe, expect, it } from 'vitest';
import { createLedger } from '../../../utils/build5e/import/accounting';
import {
  MANIFEST_FORMAT,
  additionalEquipmentFrom,
  blocksRegion,
  claimFurniture,
  echoRange,
  findCoins,
  pageKind,
  pageTexts,
  splitItemRows,
  splitLines,
  type PageText,
} from '../../../utils/build5e/import/pages';
import {
  cloneManifest,
  SYNTHETIC_CASTER_EXPECTED,
  SYNTHETIC_CASTER_MANIFEST,
  SYNTHETIC_MARTIAL_EXPECTED,
  SYNTHETIC_MARTIAL_MANIFEST,
} from '../../fixtures/build5e/syntheticManifests';

const page = (n: number, text: string): PageText => ({ page: n, text, lines: splitLines(text) });

describe('splitLines', () => {
  it('splits on newlines and drops a carriage return', () => {
    expect(splitLines('a\nb\r\nc')).toEqual(['a', 'b', 'c']);
  });
  it('keeps an empty line, so line numbers stay true', () => {
    expect(splitLines('a\n\nb')).toEqual(['a', '', 'b']);
  });
  it('drops trailing spaces and tabs and a byte order mark on the first line, and keeps leading spaces', () => {
    expect(splitLines('\uFEFFSPECIES  \n  indented \t\nb ')).toEqual(['SPECIES', '  indented', 'b']);
    expect(splitLines('a\n\uFEFFb')).toEqual(['a', '\uFEFFb']);
  });
  it('reads a spell page that starts with a byte order mark as a spell page', () => {
    expect(pageKind(page(3, '\uFEFFSPELLCASTING\nCLASS'))).toBe('spells');
  });
});

describe('pageTexts', () => {
  it('reads the martial manifest as four pages, in order, equal to the page texts', () => {
    const result = pageTexts(SYNTHETIC_MARTIAL_MANIFEST);
    if ('error' in result) throw new Error(result.error);
    expect(result.pages.map((p) => p.page)).toEqual([1, 2, 3, 4]);
    expect(result.pages.map((p) => p.text)).toEqual([...SYNTHETIC_MARTIAL_EXPECTED.pages]);
    expect(result.pages[0].lines).toEqual(SYNTHETIC_MARTIAL_EXPECTED.pages[0].split('\n'));
  });

  it('reads the caster manifest as five pages', () => {
    const result = pageTexts(SYNTHETIC_CASTER_MANIFEST);
    if ('error' in result) throw new Error(result.error);
    expect(result.pages.map((p) => p.text)).toEqual([...SYNTHETIC_CASTER_EXPECTED.pages]);
  });

  it('accepts the manifest as JSON text', () => {
    const result = pageTexts(JSON.stringify(SYNTHETIC_MARTIAL_MANIFEST));
    if ('error' in result) throw new Error(result.error);
    expect(result.pages).toHaveLength(4);
  });

  it('ignores inventory.page_N (N >= 3) and the line-level observed fields: they only repeat the pages', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    manifest.observed_fields.push({
      field_path: 'inventory.page_3.printed_evidence',
      kind: 'inventory',
      source_handle: 'sheet',
      locator: 'page 3',
      value: 'a different text',
    });
    const result = pageTexts(manifest);
    if ('error' in result) throw new Error(result.error);
    expect(result.pages.map((p) => p.text)).toEqual([...SYNTHETIC_MARTIAL_EXPECTED.pages]);
  });

  it('orders pages by number, not by name (page 10 after page 9)', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    for (const n of [10, 9]) {
      manifest.observed_fields.push({
        field_path: `evidence.page_${n}.complete_text`,
        kind: 'other',
        source_handle: 'sheet',
        locator: `page ${n}`,
        value: `text of ${n}`,
      });
    }
    const result = pageTexts(manifest);
    if ('error' in result) throw new Error(result.error);
    expect(result.pages.map((p) => p.page)).toEqual([1, 2, 3, 4, 9, 10]);
  });

  it('keeps the printed page numbers when a page is missing', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    manifest.observed_fields = manifest.observed_fields.filter((f) => f.field_path !== 'evidence.page_3.complete_text');
    const result = pageTexts(manifest);
    if ('error' in result) throw new Error(result.error);
    expect(result.pages.map((p) => p.page)).toEqual([1, 2, 4]);
  });

  it.each([
    ['null', null],
    ['a number', 7],
    ['a list', []],
    ['an empty object', {}],
  ])('says plainly that %s is not a manifest', (_name, raw) => {
    const result = pageTexts(raw);
    expect(result).toHaveProperty('error');
    expect((result as { error: string }).error).toMatch(/manifest/i);
  });

  it('says plainly that text that is not JSON is not a manifest', () => {
    const result = pageTexts('{ not json');
    expect((result as { error: string }).error).toMatch(/JSON/);
  });

  it('refuses a wrong format and names the format it wants', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST) as unknown as Record<string, unknown>;
    manifest.format = 'rw.something-else/2';
    const result = pageTexts(manifest);
    expect((result as { error: string }).error).toContain(MANIFEST_FORMAT);
  });

  it('refuses a manifest with no observed fields', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST) as unknown as Record<string, unknown>;
    delete manifest.observed_fields;
    expect((pageTexts(manifest) as { error: string }).error).toMatch(/page text/i);
  });

  it('refuses a manifest with no page 1 text', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    manifest.observed_fields = manifest.observed_fields.filter((f) => f.field_path !== 'sheet.printed_computed_and_live_state');
    expect((pageTexts(manifest) as { error: string }).error).toMatch(/page 1/);
  });

  it('refuses a page 1 text that is empty', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    const field = manifest.observed_fields.find((f) => f.field_path === 'sheet.printed_computed_and_live_state');
    if (field) field.value = '';
    expect((pageTexts(manifest) as { error: string }).error).toMatch(/page 1/);
  });

  it('does not change the manifest it reads', () => {
    const manifest = cloneManifest(SYNTHETIC_MARTIAL_MANIFEST);
    const before = JSON.stringify(manifest);
    pageTexts(manifest);
    expect(JSON.stringify(manifest)).toBe(before);
  });
});

describe('pageKind', () => {
  it('calls page 1 the sheet', () => {
    expect(pageKind(page(1, 'anything'))).toBe('sheet');
  });

  it('knows the synthetic pages: inventory and features are features pages, the spell page and the story page are their own', () => {
    const kinds = (pages: readonly string[]) => pages.map((text, i) => pageKind(page(i + 1, text)));
    expect(kinds(SYNTHETIC_MARTIAL_EXPECTED.pages)).toEqual(['sheet', 'features', 'features', 'story']);
    expect(kinds(SYNTHETIC_CASTER_EXPECTED.pages)).toEqual(['sheet', 'features', 'features', 'spells', 'story']);
  });

  it('recognises a spell page by its heading even without the title line', () => {
    expect(pageKind(page(6, 'x\n=== 3rd LEVEL === 2 Slots OO\nO Shield Wizard'))).toBe('spells');
    expect(pageKind(page(6, 'SPELLCASTING\nCLASS'))).toBe('spells');
  });

  it('recognises a story page by CHARACTER APPEARANCE and CHARACTER BACKSTORY, labels sharing a line or not', () => {
    expect(pageKind(page(4, 'CHARACTER APPEARANCE ALLIES & ORGANIZATIONS\nCHARACTER BACKSTORY ADDITIONAL NOTES'))).toBe('story');
    expect(pageKind(page(5, 'CHARACTER APPEARANCE\nx\nCHARACTER BACKSTORY\ny'))).toBe('story');
  });

  it('does not take a features page that merely mentions a backstory for the story page', () => {
    expect(pageKind(page(3, '=== FEATS ===\n* Lucky • PHB-2024 34\nSee your character backstory.'))).toBe('features');
  });
});

describe('findCoins', () => {
  it('finds the coin labels in their printed order and the first of the five values after them', () => {
    const lines = ['x', 'CP', 'EP', 'PP', 'GP', 'SP', 'y', '=== FEATS ===', '5', '0', '0', '190', '9', '27 lb.'];
    expect(findCoins(lines)).toEqual({
      order: ['cp', 'ep', 'pp', 'gp', 'sp'],
      labelLines: [2, 3, 4, 5, 6],
      valuesFrom: 9,
    });
  });

  it('finds fixture-style labels with a COIN heading and the values right after', () => {
    const lines = ['COIN', 'PP', 'GP', 'EP', 'SP', 'CP', '1', '87', '0', '40', '12', 'EQUIPPED NAME QTY WEIGHT'];
    expect(findCoins(lines)).toEqual({ order: ['pp', 'gp', 'ep', 'sp', 'cp'], labelLines: [2, 3, 4, 5, 6], valuesFrom: 7 });
  });

  it('accepts a value with a thousands comma', () => {
    const lines = ['CP', 'SP', 'EP', 'GP', 'PP', '0', '0', '0', '2,610', '0'];
    expect(findCoins(lines)?.valuesFrom).toBe(6);
  });

  it('is null when a page has no coin labels, or no run of five values after them', () => {
    expect(findCoins(['=== FEATS ===', '* Lucky • PHB-2024 34', '7', '8', '9', '10', '11'])).toBeNull();
    expect(findCoins(['CP', 'SP', 'EP', 'GP', 'PP', '1', '2', 'x', '4', '5'])).toBeNull();
  });

  it('is null when a coin label is missing', () => {
    expect(findCoins(['CP', 'SP', 'EP', 'GP', '1', '2', '3', '4', '5'])).toBeNull();
  });
});

describe('blocksRegion', () => {
  it('starts at the first section heading or star block and runs to the page end', () => {
    const lines = ['FEATURES & TRAITS', 'SPECIES', '=== BARD FEATURES ===', '* Bardic Verse • PHB-2024 19', 'You hum a verse.'];
    expect(blocksRegion(lines)).toEqual({ from: 3, to: 5 });
  });

  it('starts at a star block when a page continues a section with no heading', () => {
    expect(blocksRegion(['ADDITIONAL FEATURES & TRAITS', '* Keen Edge • PHB-2024 35', 'text'])).toEqual({ from: 2, to: 3 });
  });

  it('stops before the coin values when the page carries the inventory', () => {
    const lines = ['CP', 'EP', 'PP', 'GP', 'SP', '=== FEATS ===', '* Lucky • PHB-2024 34', 'text', '5', '0', '0', '190', '9', '27 lb.'];
    expect(blocksRegion(lines)).toEqual({ from: 6, to: 8 });
  });

  it('is null when the page has no heading or star block', () => {
    expect(blocksRegion(['INVENTORY', 'COIN'])).toBeNull();
  });

  it('stops before the first item row after an ADDITIONAL EQUIPMENT label on a page with no coin block', () => {
    const lines = ['ADDITIONAL EQUIPMENT', '* Lucky • PHB-2024 34', 'text', 'Lantern, Hooded 1 2 lb.', 'Tinderbox 1 1 lb.'];
    expect(blocksRegion(lines)).toEqual({ from: 2, to: 3 });
  });

  it('runs to the page end when a row-shaped line sits on a page with no such label', () => {
    expect(blocksRegion(['* Lucky • PHB-2024 34', 'text', 'Lantern, Hooded 1 2 lb.'])).toEqual({ from: 1, to: 3 });
  });
});

describe('additionalEquipmentFrom', () => {
  it('is the first row-shaped line after the label, skipping furniture', () => {
    const lines = ['ADDITIONAL EQUIPMENT', 'NAME QTY WEIGHT NAME QTY WEIGHT', 'ATTUNED MAGIC ITEMS QTY WEIGHT', 'prose', 'Torch 5 --'];
    expect(additionalEquipmentFrom(lines)).toBe(5);
  });

  it('is null without the label, or without a row after it', () => {
    expect(additionalEquipmentFrom(['Torch 5 --'])).toBeNull();
    expect(additionalEquipmentFrom(['ADDITIONAL EQUIPMENT', 'prose only'])).toBeNull();
  });
});

describe('splitItemRows', () => {
  it('splits a line holding two rows at the first quantity and weight that ends a cell', () => {
    expect(splitItemRows('Dagger 2 2 lb. Rope, Hempen (50 feet) 1 10 lb.')).toEqual([
      { name: 'Dagger', quantity: 2, weight: '2 lb.' },
      { name: 'Rope, Hempen (50 feet)', quantity: 1, weight: '10 lb.' },
    ]);
  });

  it('keeps a single row whole when its name holds digits, brackets or commas', () => {
    expect(splitItemRows('Ink (1 ounce bottle) 1 --')).toEqual([{ name: 'Ink (1 ounce bottle)', quantity: 1, weight: '--' }]);
    expect(splitItemRows('Parchment (one sheet) 10 --')).toEqual([{ name: 'Parchment (one sheet)', quantity: 10, weight: '--' }]);
    expect(splitItemRows('Rope, Hempen (50 feet) 1 10 lb.')).toEqual([{ name: 'Rope, Hempen (50 feet)', quantity: 1, weight: '10 lb.' }]);
  });

  it('is null for a line with words after its last row, or for no row at all', () => {
    expect(splitItemRows('Dagger 2 2 lb. and more')).toBeNull();
    expect(splitItemRows('Hello there')).toBeNull();
    expect(splitItemRows('')).toBeNull();
  });
});

describe('claimFurniture', () => {
  const COPYRIGHT =
    'TM & © 2018 Wizards of the Coast LLC. ©2018 D&D Beyond | All Rights Reserved. Permission is granted to photo copy this document for personal use.';

  it('claims the labels and the copyright line a features page repeats, as boilerplate', () => {
    const lines = ['FEATURES & TRAITS', 'SPECIES', 'CLASS & LEVEL PLAYER NAME', 'CHARACTER NAME EXPERIENCE POINTS', 'BACKGROUND', COPYRIGHT, '=== FEATS ===', '* Lucky • PHB-2024 34'];
    const ledger = createLedger(2, lines);
    claimFurniture(ledger);
    expect(ledger.claims()).toEqual([1, 2, 3, 4, 5, 6].map((line) => ({ line, disposition: 'boilerplate' })));
  });

  it('claims the header the page repeats when the sheet header is given as the echo', () => {
    const lines = ['SPECIES', COPYRIGHT, 'Aldous Vane', 'Wizard 3 Pat Quill', 'Gnome Sage (Milestone)', '=== FEATS ==='];
    const ledger = createLedger(2, lines);
    claimFurniture(ledger, ['Aldous Vane', 'Wizard 3 Pat Quill', 'Gnome Sage (Milestone)']);
    expect(ledger.dispositionOf(3)).toBe('boilerplate');
    expect(ledger.dispositionOf(4)).toBe('boilerplate');
    expect(ledger.dispositionOf(5)).toBe('boilerplate');
    expect(ledger.isClaimed(6)).toBe(false);
  });

  it('leaves the echo alone unless all of it is there, in order', () => {
    const lines = ['SPECIES', 'Aldous Vane', 'something else', '=== FEATS ==='];
    const ledger = createLedger(2, lines);
    claimFurniture(ledger, ['Aldous Vane', 'Wizard 3 Pat Quill']);
    expect(ledger.isClaimed(2)).toBe(false);
  });

  it('claims a header that this page wraps differently from page 1 (the XP on its own line on one)', () => {
    const echo = ['Aldous Vane', 'Wizard 3 Pat Quill', 'Gnome Sage', '(Milestone)']; // page 1 wrapped the XP
    const lines = ['SPECIES', 'Aldous Vane', 'Wizard 3 Pat Quill', 'Gnome Sage (Milestone)', '=== FEATS ==='];
    const ledger = createLedger(2, lines);
    claimFurniture(ledger, echo);
    expect([2, 3, 4].map((line) => ledger.dispositionOf(line))).toEqual(['boilerplate', 'boilerplate', 'boilerplate']);
    expect(ledger.isClaimed(5)).toBe(false);
  });

  it('never takes a line a parser already claimed, and leaves prose alone', () => {
    const lines = ['BACKGROUND', 'BACKGROUND', 'a line of prose'];
    const ledger = createLedger(2, lines);
    ledger.claim(1, 'build');
    claimFurniture(ledger);
    expect(ledger.dispositionOf(1)).toBe('build');
    expect(ledger.dispositionOf(2)).toBe('boilerplate');
    expect(ledger.isClaimed(3)).toBe(false);
  });

  it('claims the synthetic inventory page labels (the fixture layout) too', () => {
    const lines = ['INVENTORY', 'ATTUNED ITEMS 1 / 3', 'WEIGHT CARRIED 127.5 lb.', 'COIN', 'PP', 'GP', 'EP', 'SP', 'CP', 'EQUIPPED NAME QTY WEIGHT'];
    const ledger = createLedger(2, lines);
    claimFurniture(ledger);
    expect(ledger.counts().boilerplate).toBe(lines.length);
  });
});

describe('echoRange', () => {
  it('finds the lines that repeat the header, all of it in a row', () => {
    expect(echoRange(['x', 'Aldous Vane', 'Wizard 3 Pat Quill', 'y'], ['Aldous Vane', 'Wizard 3 Pat Quill'])).toEqual({ from: 2, to: 3 });
  });

  it('finds them when the page wraps the header into more lines than page 1 did, or fewer', () => {
    const joined = ['Aldous Vane', 'Wizard 3 Pat Quill', 'Gnome Sage (Milestone)'];
    const wrapped = ['Aldous Vane', 'Wizard 3 Pat Quill', 'Gnome Sage', '(Milestone)'];
    expect(echoRange(['x', ...wrapped, 'y'], joined)).toEqual({ from: 2, to: 5 });
    expect(echoRange(['x', ...joined, 'y'], wrapped)).toEqual({ from: 2, to: 4 });
  });

  it('is null when the text differs, when only part of it is there, and when there is no header', () => {
    expect(echoRange(['Aldous Vane', 'Wizard 4 Pat Quill'], ['Aldous Vane', 'Wizard 3 Pat Quill'])).toBeNull();
    expect(echoRange(['Aldous Vane', 'something else'], ['Aldous Vane', 'Wizard 3 Pat Quill'])).toBeNull();
    expect(echoRange(['Aldous Vane'], undefined)).toBeNull();
    expect(echoRange(['Aldous Vane'], [])).toBeNull();
  });
});
