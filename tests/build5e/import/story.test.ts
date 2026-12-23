/**
 * tests/build5e/import/story.test.ts — the story page (step 1, S7b).
 *
 * The spec's field mapping: personality traits, ideals, bonds and flaws go to their fields; the
 * appearance block and the labelled size, age, height, weight, eyes, hair, skin and gender lines
 * go to `appearance`; alignment and faith to `details`; allies, backstory and additional notes
 * to `allies`, `backstory` and `notes`. A line where the two printed columns are mixed, or that
 * cannot be sorted, is appended to `notes` and flagged; it is never an issue.
 *
 * The synthetic manifests give the headed layout the spec describes (the martial's page has the
 * one mixed-column line). A real D&D Beyond export prints every label first and the values after
 * them, in print order and with no label beside any of them, so nothing there can be sorted by
 * its heading: `POSITIONED_STORY_PAGE` is an invented page in that layout.
 */
import { describe, expect, it } from 'vitest';
import { createLedger } from '../../../utils/build5e/import/accounting';
import { pageKind, pageTexts, type PageText } from '../../../utils/build5e/import/pages';
import { parseStory } from '../../../utils/build5e/import/story';
import { readStoryProfile, STORY_FIELD_LIMITS } from '../../../utils/storyProfile';
import { COPYRIGHT, positionedStoryPage, positionedStoryValues, STORY_LABEL_ZONE } from './positionedPage';
import {
  SYNTHETIC_CASTER_EXPECTED,
  SYNTHETIC_CASTER_MANIFEST,
  SYNTHETIC_MARTIAL_EXPECTED,
  SYNTHETIC_MARTIAL_MANIFEST,
  type SyntheticExpected,
  type SyntheticManifest,
} from '../../fixtures/build5e/syntheticManifests';

function storyPageOf(manifest: SyntheticManifest, expected: SyntheticExpected): PageText {
  const read = pageTexts(manifest);
  if ('error' in read) throw new Error(read.error);
  const page = read.pages.find((p) => p.page === expected.storyPage);
  if (!page) throw new Error('no story page');
  return page;
}

const CASES: [string, SyntheticManifest, SyntheticExpected][] = [
  ['martial', SYNTHETIC_MARTIAL_MANIFEST, SYNTHETIC_MARTIAL_EXPECTED],
  ['caster', SYNTHETIC_CASTER_MANIFEST, SYNTHETIC_CASTER_EXPECTED],
];

describe.each(CASES)('the synthetic %s: headed story page', (_name, manifest, expected) => {
  const page = storyPageOf(manifest, expected);
  const ledger = createLedger(page.page, page.lines);
  const result = parseStory(page, { ledger, characterName: expected.identity.characterName });
  const want = expected.story;
  const joined = (lines: string[]): string => lines.join('\n');

  it('is the page the importer takes for the story page', () => {
    expect(pageKind(page)).toBe('story');
    expect(result.layout).toBe('headed');
  });

  it("maps each block to the spec's field", () => {
    expect(result.story.personality).toBe(joined(want.personality));
    expect(result.story.ideals).toBe(joined(want.ideals));
    expect(result.story.bonds).toBe(joined(want.bonds));
    expect(result.story.flaws).toBe(joined(want.flaws));
    expect(result.story.appearance).toBe(joined(want.appearance));
    expect(result.story.details).toBe(joined(want.details));
    expect(result.story.allies).toBe(joined(want.allies));
    expect(result.story.backstory).toBe(joined(want.backstory));
  });

  it('appends the lines that cannot be sorted to the notes, after the notes block', () => {
    expect(result.story.notes).toBe(joined([...want.notes, ...want.mixedLines]));
  });

  it('flags each mixed line once, naming its place on the page, and no other line', () => {
    expect(result.flags).toHaveLength(want.mixedLines.length);
    want.mixedLines.forEach((text, k) => {
      expect(result.flags[k]).toContain(`p${page.page} l${page.lines.indexOf(text) + 1}`);
      expect(result.flags[k]).toContain(text);
    });
  });

  it('is a story profile the page reads back unchanged, shared with the DM, with no tie', () => {
    expect(readStoryProfile(result.story)).toEqual(result.story);
    expect(result.story.sharedWithDm).toBe(true);
    expect(result.story.ties).toEqual([]);
    expect(result.story.version).toBe(1);
    expect(result.story.background).toBe('');
    expect(result.story.origin).toBe('');
  });

  it('accounts for every line: headings are boilerplate, the rest is story, nothing is left unplaced', () => {
    const counts = ledger.counts();
    expect(counts.unplaced).toBe(0);
    expect(result.unplaced).toEqual([]);
    expect(counts.build).toBe(0);
    expect(counts.boilerplate).toBe(8);
    expect(counts.story + counts.boilerplate).toBe(page.lines.length);
  });
});

describe('the headed layout, edge cases', () => {
  const heading = (...lines: string[]): PageText => ({ page: 4, text: lines.join('\n'), lines });

  it('leaves a field out of the profile when its block is empty', () => {
    const page = heading('CHARACTER APPEARANCE', 'PERSONALITY TRAITS', 'I hum while I count coins.', 'IDEALS', 'CHARACTER BACKSTORY', 'ADDITIONAL NOTES');
    const { story } = parseStory(page);
    expect(story.personality).toBe('I hum while I count coins.');
    for (const field of ['appearance', 'allies', 'backstory', 'notes', 'details'] as const) expect(field in story).toBe(false);
    expect(story.ideals).toBe('');
    expect(readStoryProfile(story)).toEqual(story);
  });

  it('keeps alignment and faith in the details only inside the appearance block', () => {
    const page = heading(
      'CHARACTER APPEARANCE',
      'EYES Green',
      'ALIGNMENT Chaotic Good',
      'FAITH Old Sparrow',
      'ADDITIONAL NOTES',
      'ALIGNMENT is a word I wrote on a note.',
    );
    const { story } = parseStory(page);
    expect(story.details).toBe('ALIGNMENT Chaotic Good\nFAITH Old Sparrow');
    expect(story.appearance).toBe('EYES Green');
    expect(story.notes).toBe('ALIGNMENT is a word I wrote on a note.');
  });

  it('puts a line before any heading in the notes and flags it', () => {
    const page = heading('A loose line nobody labelled.', 'CHARACTER APPEARANCE', 'Tall.', 'CHARACTER BACKSTORY');
    const { story, flags } = parseStory(page);
    expect(story.notes).toBe('A loose line nobody labelled.');
    expect(story.appearance).toBe('Tall.');
    expect(flags).toHaveLength(1);
    expect(flags[0]).toContain('p4 l1');
  });

  it('takes a mixed-column line from any block into the notes, not just the appearance block', () => {
    const page = heading('CHARACTER APPEARANCE', 'BONDS', 'My sister   She writes on the first of the month.', 'I owe her a letter.', 'CHARACTER BACKSTORY');
    const { story, flags } = parseStory(page);
    expect(story.bonds).toBe('I owe her a letter.');
    expect(story.notes).toBe('My sister   She writes on the first of the month.');
    expect(flags).toHaveLength(1);
  });

  it('drops the blank lines at the edges of a block and keeps the ones inside', () => {
    const page = heading('CHARACTER APPEARANCE', 'CHARACTER BACKSTORY', '', 'First part.', '', 'Second part.', '');
    const ledger = createLedger(4, page.lines);
    const { story } = parseStory(page, { ledger });
    expect(story.backstory).toBe('First part.\n\nSecond part.');
    expect(ledger.counts().unplaced).toBe(0);
  });

  it("keeps a line that is a label of another page (the owner typed it in their notes) as story, not boilerplate", () => {
    const page = heading('CHARACTER APPEARANCE', 'ADDITIONAL NOTES', 'EQUIPMENT', 'BACKGROUND', 'COIN', 'CP', 'CHARACTER BACKSTORY');
    const ledger = createLedger(4, page.lines);
    const { story, flags } = parseStory(page, { ledger });
    expect(story.notes).toBe('EQUIPMENT\nBACKGROUND\nCOIN\nCP');
    for (const line of [3, 4, 5, 6]) expect(ledger.dispositionOf(line), `line ${line}`).toBe('story');
    expect(flags).toEqual([]);
  });

  it('claims the page furniture as boilerplate wherever it falls', () => {
    const copyright = 'TM & © 2018 Wizards of the Coast LLC. ©2018 D&D Beyond | All Rights Reserved. Permission is granted to photo copy this document for personal use.';
    const page = heading(copyright, 'CHARACTER APPEARANCE', 'Tall.', 'CHARACTER BACKSTORY', 'Long ago.');
    const ledger = createLedger(4, page.lines);
    const { story, flags } = parseStory(page, { ledger });
    expect(ledger.dispositionOf(1)).toBe('boilerplate');
    expect(story.appearance).toBe('Tall.');
    expect(flags).toEqual([]);
  });
});

describe('a block too long for its field', () => {
  const longLine = (n: number): string => `${'word '.repeat(n)}end`;

  it('moves a block over its limit to the notes whole, flags it, and still reads as a profile', () => {
    // ideals holds 2,000 characters; two 1,500-character lines are 3,001.
    const tooLong = [longLine(300), longLine(300)];
    const page: PageText = {
      page: 4,
      text: '',
      lines: ['CHARACTER APPEARANCE', 'IDEALS', ...tooLong, 'BONDS', 'Short bond.', 'CHARACTER BACKSTORY'],
    };
    const { story, flags } = parseStory(page);
    expect(story.ideals).toBe('');
    expect(story.bonds).toBe('Short bond.');
    expect(story.notes).toBe(tooLong.join('\n'));
    expect(flags.some((flag) => flag.includes('IDEALS') || flag.toLowerCase().includes('ideals'))).toBe(true);
    expect(readStoryProfile(story)).toEqual(story);
  });

  it('leaves the lines that do not fit even the notes unplaced, so the sheet lists them', () => {
    const chunk = 'x'.repeat(4000);
    const lines = ['CHARACTER APPEARANCE', 'ADDITIONAL NOTES', chunk, chunk, chunk, 'CHARACTER BACKSTORY'];
    const page: PageText = { page: 4, text: '', lines };
    const ledger = createLedger(4, lines);
    const { story, unplaced, flags } = parseStory(page, { ledger });
    expect(story.notes).toBe([chunk, chunk].join('\n'));
    expect(unplaced.map((u) => u.line)).toEqual([5]);
    expect(ledger.counts().unplaced).toBe(1);
    expect(flags.length).toBeGreaterThan(0);
    expect(readStoryProfile(story)).toEqual(story);
  });
});

/**
 * An invented page in a real export's layout: D&D Beyond's copyright line and its fourteen labels
 * (two to a line where the form puts them in one row), then whatever the fields hold, in print
 * order, with no label beside any value. The page is the shared one (positionedPage.ts).
 */
const LABEL_ZONE = STORY_LABEL_ZONE;
const POSITIONED_VALUES = positionedStoryValues('Tamsin Quillfeather');
const POSITIONED_STORY_PAGE: PageText = positionedStoryPage(5, 'Tamsin Quillfeather');

describe("an invented page in a real export's layout (values with no labels)", () => {
  const ledger = createLedger(5, POSITIONED_STORY_PAGE.lines);
  const result = parseStory(POSITIONED_STORY_PAGE, { ledger, characterName: 'Tamsin Quillfeather' });

  it('is the page the importer takes for the story page', () => {
    expect(pageKind(POSITIONED_STORY_PAGE)).toBe('story');
    expect(result.layout).toBe('positioned');
  });

  it('claims the copyright line and the labels as boilerplate', () => {
    for (let line = 1; line <= LABEL_ZONE.length; line++) expect(ledger.dispositionOf(line), `line ${line}`).toBe('boilerplate');
  });

  it("claims the value that only repeats the character's name as boilerplate", () => {
    expect(ledger.dispositionOf(LABEL_ZONE.length + 1)).toBe('boilerplate');
  });

  it('puts every other value in the notes, in print order, and sorts nothing else', () => {
    expect(result.story.notes).toBe(POSITIONED_VALUES.slice(2).join('\n'));
    for (const field of ['personality', 'allies', 'backstory', 'details'] as const) expect(field in result.story).toBe(false);
    expect(result.story.ideals).toBe('');
    expect(result.story.bonds).toBe('');
    expect(result.story.flaws).toBe('');
  });

  it('takes a line that is only a creature size, among the first values, as the size of the appearance', () => {
    expect(result.story.appearance).toBe('SIZE Small');
    expect(ledger.dispositionOf(LABEL_ZONE.length + 2)).toBe('story');
  });

  it('says once that the values could not be sorted, with how many lines went to the notes', () => {
    expect(result.flags).toHaveLength(1);
    expect(result.flags[0]).toContain(String(POSITIONED_VALUES.length - 2));
    expect(result.flags[0].toLowerCase()).toContain('notes');
  });

  it('accounts for every line and leaves none unplaced', () => {
    const counts = ledger.counts();
    expect(counts.unplaced).toBe(0);
    expect(counts.boilerplate).toBe(LABEL_ZONE.length + 1);
    expect(counts.story).toBe(POSITIONED_VALUES.length - 1);
  });

  it('keeps a first value that is not the name as content, and still finds the size after it', () => {
    const page: PageText = { page: 5, text: '', lines: [...LABEL_ZONE, 'Called the Wren', 'Small', 'Female 34 Small'] };
    const kept = parseStory(page, { characterName: 'Tamsin Quillfeather' });
    expect(kept.story.notes).toBe('Called the Wren\nFemale 34 Small');
    expect(kept.story.appearance).toBe('SIZE Small');
  });

  it('does not take a size word far down the page, where it may be a word of the text', () => {
    const page: PageText = { page: 5, text: '', lines: [...LABEL_ZONE, 'Tamsin Quillfeather', 'One.', 'Two.', 'Three.', 'Small'] };
    const kept = parseStory(page, { characterName: 'Tamsin Quillfeather' });
    expect(kept.story.notes).toBe('One.\nTwo.\nThree.\nSmall');
    expect('appearance' in kept.story).toBe(false);
  });

  it('takes only the first size line, and only a whole line that is a size', () => {
    const page: PageText = { page: 5, text: '', lines: [...LABEL_ZONE, 'Large', 'Large', 'Large creatures roam here.'] };
    const kept = parseStory(page);
    expect(kept.story.appearance).toBe('SIZE Large');
    expect(kept.story.notes).toBe('Large\nLarge creatures roam here.');
  });

  it('matches the name without caring about case or spacing', () => {
    const page: PageText = { page: 5, text: '', lines: [...LABEL_ZONE, '  tamsin  QUILLFEATHER ', 'Small'] };
    const ledger2 = createLedger(5, page.lines);
    parseStory(page, { ledger: ledger2, characterName: 'Tamsin Quillfeather' });
    expect(ledger2.dispositionOf(LABEL_ZONE.length + 1)).toBe('boilerplate');
  });

  it("keeps a typed line that is a label of another page, first value or later, as story in the notes", () => {
    const lines = [...LABEL_ZONE, 'BACKGROUND', 'Small', 'A note about the coin.', 'COIN', 'INVENTORY'];
    const ledger3 = createLedger(5, lines);
    const kept = parseStory({ page: 5, text: '', lines }, { ledger: ledger3 });
    expect(kept.story.notes).toBe('BACKGROUND\nA note about the coin.\nCOIN\nINVENTORY');
    expect(kept.story.appearance).toBe('SIZE Small');
    expect(ledger3.counts().unplaced).toBe(0);
    for (const line of [LABEL_ZONE.length + 1, LABEL_ZONE.length + 3, LABEL_ZONE.length + 4, LABEL_ZONE.length + 5]) {
      expect(ledger3.dispositionOf(line), `line ${line}`).toBe('story');
    }
  });

  it('still claims the copyright line wherever it falls', () => {
    const lines = [...LABEL_ZONE, 'Called the Wren', COPYRIGHT];
    const ledger3 = createLedger(5, lines);
    const kept = parseStory({ page: 5, text: '', lines }, { ledger: ledger3 });
    expect(ledger3.dispositionOf(lines.length)).toBe('boilerplate');
    expect(kept.story.notes).toBe('Called the Wren');
  });

  it('is a profile the page reads back unchanged', () => {
    expect(readStoryProfile(result.story)).toEqual(result.story);
  });

  it('reads a page with labels and no values as an empty story and flags nothing', () => {
    const page: PageText = { page: 5, text: '', lines: [...LABEL_ZONE] };
    const empty = parseStory(page);
    expect(empty.story.notes).toBeUndefined();
    expect(empty.flags).toEqual([]);
  });
});

describe('a second story page', () => {
  const headed = (page: number, ...lines: string[]): PageText => ({ page, text: lines.join('\n'), lines });
  const first = headed(5, 'CHARACTER APPEARANCE', 'Tall.', 'CHARACTER BACKSTORY', 'Long ago.', 'ADDITIONAL NOTES', 'First page note.');
  const second = headed(6, 'CHARACTER APPEARANCE', 'Wears a green scarf.', 'CHARACTER BACKSTORY', 'The rest of the tale.', '', 'ADDITIONAL NOTES', 'Second page note.');

  it("appends the later page's text to the notes, in page order, and flags it", () => {
    const ledgers = [createLedger(5, first.lines), createLedger(6, second.lines)];
    const { story, flags, unplaced } = parseStory(first, { ledger: ledgers[0], later: [{ page: second, ledger: ledgers[1] }] });
    expect(story.appearance).toBe('Tall.');
    expect(story.backstory).toBe('Long ago.');
    expect(story.notes).toBe('First page note.\nWears a green scarf.\nThe rest of the tale.\n\nSecond page note.');
    expect(unplaced).toEqual([]);
    expect(flags.filter((flag) => flag.includes('Page 6'))).toHaveLength(1);
    expect(flags[flags.length - 1]).toMatch(/notes/i);
    expect(readStoryProfile(story)).toEqual(story);
  });

  it("accounts for every line of the later page on its own ledger: the headings are boilerplate, the text story", () => {
    const ledgers = [createLedger(5, first.lines), createLedger(6, second.lines)];
    parseStory(first, { ledger: ledgers[0], later: [{ page: second, ledger: ledgers[1] }] });
    expect(ledgers[1].counts()).toEqual({ build: 0, story: 4, boilerplate: 3, unplaced: 0 });
    expect(ledgers[0].counts().unplaced).toBe(0);
  });

  it('takes a later page in the real export layout too: the labels are boilerplate and the values go to the notes', () => {
    const lines = [...LABEL_ZONE, 'Overflow of the backstory.'];
    const later: PageText = { page: 6, text: lines.join('\n'), lines };
    const ledger2 = createLedger(6, lines);
    const ledger1 = createLedger(5, first.lines);
    const { story } = parseStory(first, { ledger: ledger1, later: [{ page: later, ledger: ledger2 }] });
    expect(story.notes).toBe('First page note.\nOverflow of the backstory.');
    expect(ledger2.counts()).toEqual({ build: 0, story: 1, boilerplate: LABEL_ZONE.length, unplaced: 0 });
  });

  it('leaves a later-page line unplaced when even the notes are full, so the sheet lists it', () => {
    const chunk = 'x'.repeat(4000);
    const big = headed(6, 'CHARACTER APPEARANCE', 'CHARACTER BACKSTORY', 'ADDITIONAL NOTES', chunk, chunk, chunk);
    const ledgerFirst = createLedger(5, first.lines);
    const ledgerBig = createLedger(6, big.lines);
    const { story, unplaced } = parseStory(first, { ledger: ledgerFirst, later: [{ page: big, ledger: ledgerBig }] });
    expect(unplaced.map((u) => [u.page, u.line])).toEqual([[6, 6]]);
    expect(Array.from(story.notes ?? '').length).toBeLessThanOrEqual(10_000);
    expect(readStoryProfile(story)).toEqual(story);
  });
});

describe("the story fields' limits the importer fits a block to", () => {
  const blank = { version: 1, background: '', origin: '', ideals: '', bonds: '', flaws: '', sharedWithDm: true, ties: [] };

  it('are the profile\'s story fields and no tie field', () => {
    expect(Object.keys(STORY_FIELD_LIMITS).sort()).toEqual(
      ['allies', 'appearance', 'background', 'backstory', 'bonds', 'details', 'flaws', 'ideals', 'notes', 'origin', 'personality'],
    );
    for (const tieOnly of ['label', 'relationship', 'note', 'reference']) expect(tieOnly in STORY_FIELD_LIMITS).toBe(false);
  });

  it.each(Object.entries(STORY_FIELD_LIMITS))('%s: a profile holds exactly that many characters, not one more', (field, limit) => {
    expect(readStoryProfile({ ...blank, [field]: 'x'.repeat(limit) })).toBeDefined();
    expect(readStoryProfile({ ...blank, [field]: 'x'.repeat(limit + 1) })).toBeUndefined();
  });
});
