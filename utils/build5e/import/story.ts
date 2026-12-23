/**
 * utils/build5e/import/story.ts — the story page: its blocks into a `StoryProfile`.
 *
 * Step 1 spec, "Identity and story": the page that is headed `CHARACTER APPEARANCE ... CHARACTER
 * BACKSTORY` goes into the character's `storyProfile`, shared with the DM, and each block goes
 * to the field the spec's table names:
 *
 * | Story page block                                          | Field         |
 * | Personality traits / Ideals / Bonds / Flaws               | the same name |
 * | Character appearance, and the labelled size, age, height, weight, eyes, hair, skin, gender | `appearance` |
 * | Alignment, faith                                          | `details`     |
 * | Allies & organizations                                    | `allies`      |
 * | Character backstory                                       | `backstory`   |
 * | Additional notes                                          | `notes`       |
 *
 * A line where the two printed columns are mixed, or that cannot be sorted, is appended to `notes`
 * and flagged on the draft (`flags`); it is never an issue. Every line of the page ends up in a
 * place: a field, the boilerplate (the headings, the labels, the copyright line, a repeat of the
 * character's name) or, only when even `notes` is full, unplaced. Only the story form's own labels
 * and D&D Beyond's copyright line are boilerplate here: the owner types their own notes on this
 * page, and a line that reads like a label of another page (`EQUIPMENT`, `BACKGROUND`) is theirs.
 *
 * A second story page (a backstory that overflowed) is read on its own ledger and is not sorted:
 * its boilerplate is claimed and every other line is appended to `notes` after the first page's,
 * with one flag that says so.
 *
 * Two layouts read here, told apart by the label lines.
 *
 * - **Headed** (the spec's, and the synthetic manifests'): `CHARACTER APPEARANCE`, `PERSONALITY
 *   TRAITS` and the rest are headings on a line of their own, and each block's lines follow its
 *   heading. Alignment and faith are `ALIGNMENT x` and `FAITH x` lines inside the appearance block.
 *   A line with a run of three spaces in it is two columns of the printed page read as one.
 * - **Positioned** (a real D&D Beyond export): the copyright line and the form's fourteen labels
 *   come first, two to a line where the form puts them in one row, then the values of the fields in
 *   print order. No value has a label beside it, and the printed order is not the order of the
 *   labels, so a value cannot be told from another by its place: nothing is sorted. The label
 *   lines are boilerplate, a first value that only repeats the character's name is boilerplate, a
 *   line among the first three that is only a creature size is the size of the `appearance`, and
 *   every other line goes to `notes` in print order, with one flag that says so.
 *
 * A block that is longer than its field holds goes to `notes` whole, flagged, so nothing is cut;
 * the lines that do not fit even there are left unplaced, which the sheet lists. Pure.
 */
import type { StoryProfile } from '../../../types/index';
import { STORY_FIELD_LIMITS } from '../../storyProfile';
import { createLedger, sourceOf, type Ledger, type Unplaced } from './accounting';
import { isCopyright, type PageText } from './pages';

type Field = 'personality' | 'ideals' | 'bonds' | 'flaws' | 'appearance' | 'allies' | 'backstory' | 'notes' | 'details';

const HEADINGS: Readonly<Record<string, Field>> = {
  'CHARACTER APPEARANCE': 'appearance',
  'PERSONALITY TRAITS': 'personality',
  IDEALS: 'ideals',
  BONDS: 'bonds',
  FLAWS: 'flaws',
  'ALLIES & ORGANIZATIONS': 'allies',
  'CHARACTER BACKSTORY': 'backstory',
  'ADDITIONAL NOTES': 'notes',
};

// The labels of a real export's story page, two to a line where the form has them in one row.
const MERGED_LABELS = new Set([
  'CHARACTER NAME ALIGNMENT',
  'GENDER WEIGHT',
  'CHARACTER APPEARANCE ALLIES & ORGANIZATIONS',
  'CHARACTER BACKSTORY ADDITIONAL NOTES',
  'AGE HEIGHT',
]);
const SINGLE_LABELS = new Set(['SIZE', 'HAIR', 'SKIN', 'EYES', 'FAITH', 'IDEALS', 'BONDS', 'FLAWS', 'PERSONALITY TRAITS']);

/** The blocks a profile keeps only when they have text, in the order `readStoryProfile` writes them. */
const OPTIONAL_FIELDS = ['personality', 'appearance', 'allies', 'backstory', 'notes', 'details'] as const;

const SIZE_WORD = /^(?:Tiny|Small|Medium|Large|Huge|Gargantuan)$/;
// How many lines after the labels may hold the size: the name, perhaps an alias, then the size.
const SIZE_WINDOW = 3;
const ALIGNMENT_OR_FAITH = /^(?:ALIGNMENT|FAITH)\b/;
// Three or more spaces between two words: a left-column label and a right-column line printed on one row.
const TWO_COLUMNS = /\S {3,}\S/;

const FIELD_NAME: Record<Field, string> = {
  personality: 'Personality traits',
  ideals: 'Ideals',
  bonds: 'Bonds',
  flaws: 'Flaws',
  appearance: 'Appearance',
  allies: 'Allies and organizations',
  backstory: 'Backstory',
  notes: 'Notes',
  details: 'Alignment and faith',
};

export interface StoryOptions {
  /** Share the page's ledger with the importer; one is made when absent. */
  ledger?: Ledger;
  /** The character's name from page 1: a first value that only repeats it is boilerplate. */
  characterName?: string;
  /** The story pages after the first, each with its own ledger (one is made when absent): their text goes to the notes. */
  later?: { page: PageText; ledger?: Ledger }[];
}

export interface StoryResult {
  layout: 'headed' | 'positioned';
  story: StoryProfile;
  /** Plain-language notes on the draft: what was put in the notes, and why. */
  flags: string[];
  /** Lines of the page that no rule placed (only those that do not fit even in the notes). */
  unplaced: Unplaced[];
}

interface Entry {
  page: number;
  line: number;
  text: string;
}

/** A line of a story page; a second story page has its own ledger, so the page goes with the line. */
interface Spot {
  page: number;
  line: number;
}

const chars = (text: string): number => Array.from(text).length;
const isBlank = (text: string): boolean => text.trim() === '';
const norm = (text: string): string => text.replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;
const quote = (text: string): string => (chars(text) > 120 ? `${Array.from(text).slice(0, 120).join('')}…` : text);

interface Plan {
  fields: Record<Field, Entry[]>;
  /** The 1-based lines of the page that are boilerplate. */
  boilerplate: number[];
  /** Lines for the notes that no heading sorted, in page order. */
  unsorted: Entry[];
  flags: string[];
}

function emptyPlan(): Plan {
  return {
    fields: { personality: [], ideals: [], bonds: [], flaws: [], appearance: [], allies: [], backstory: [], notes: [], details: [] },
    boilerplate: [],
    unsorted: [],
    flags: [],
  };
}

function planHeaded(page: PageText): Plan {
  const plan = emptyPlan();
  let current: Field | null = null;
  page.lines.forEach((text, i) => {
    const line = i + 1;
    if (isCopyright(text)) plan.boilerplate.push(line);
    else if (Object.prototype.hasOwnProperty.call(HEADINGS, text)) {
      current = HEADINGS[text];
      plan.boilerplate.push(line);
    } else if (isBlank(text)) {
      if (current === null) plan.boilerplate.push(line);
      else plan.fields[current].push({ page: page.page, line, text });
    } else if (TWO_COLUMNS.test(text)) {
      plan.unsorted.push({ page: page.page, line, text });
      plan.flags.push(`${sourceOf(page.page, line)} mixes two printed columns, so it was added to Notes unsorted: "${quote(text)}"`);
    } else if (current === null) {
      plan.unsorted.push({ page: page.page, line, text });
      plan.flags.push(`${sourceOf(page.page, line)} is not under any heading, so it was added to Notes: "${quote(text)}"`);
    } else if (current === 'appearance' && ALIGNMENT_OR_FAITH.test(text)) {
      plan.fields.details.push({ page: page.page, line, text });
    } else {
      plan.fields[current].push({ page: page.page, line, text });
    }
  });
  return plan;
}

function planPositioned(page: PageText, characterName: string | undefined): Plan {
  const plan = emptyPlan();
  const { lines } = page;
  let i = 0;
  while (i < lines.length && (MERGED_LABELS.has(lines[i]) || SINGLE_LABELS.has(lines[i]) || isCopyright(lines[i]) || isBlank(lines[i]))) {
    plan.boilerplate.push(i + 1);
    i++;
  }
  const valuesFrom = i;
  if (i < lines.length && characterName && norm(lines[i]) === norm(characterName)) {
    plan.boilerplate.push(i + 1);
    i++;
  }
  // A line that is only a creature size, among the first values, is the size field: nothing else it could be.
  let sizeAt = -1;
  for (let k = i; k < Math.min(lines.length, valuesFrom + SIZE_WINDOW); k++) {
    if (SIZE_WORD.test(lines[k].trim())) {
      sizeAt = k;
      plan.fields.appearance.push({ page: page.page, line: k + 1, text: `SIZE ${lines[k].trim()}` });
      break;
    }
  }
  for (; i < lines.length; i++) {
    if (i === sizeAt) continue;
    if (isCopyright(lines[i])) plan.boilerplate.push(i + 1);
    else plan.unsorted.push({ page: page.page, line: i + 1, text: lines[i] });
  }
  const sorted = plan.unsorted.filter((entry) => !isBlank(entry.text)).length;
  if (sorted > 0) {
    plan.flags.push(
      `Page ${page.page} prints the story's values with no label beside them, so ${count(sorted, 'line')} could not be sorted ` +
        'into personality, ideals, bonds, flaws, allies, appearance or backstory. They are in Notes, in the order printed.',
    );
  }
  return plan;
}

/** Entries with the blank lines at both ends taken off (they are returned in `edge` to be claimed as boilerplate). */
function trimmed(entries: readonly Entry[]): { kept: Entry[]; edge: Entry[] } {
  let from = 0;
  let to = entries.length;
  while (from < to && isBlank(entries[from].text)) from++;
  while (to > from && isBlank(entries[to - 1].text)) to--;
  return { kept: entries.slice(from, to), edge: [...entries.slice(0, from), ...entries.slice(to)] };
}

const joinText = (entries: readonly Entry[]): string => entries.map((entry) => entry.text).join('\n');

const isPositioned = (page: PageText): boolean => page.lines.some((line) => MERGED_LABELS.has(line));

/**
 * What a story page after the first adds: its boilerplate, and every other line in print order for the
 * notes (nothing is sorted into a field the first page may already have filled).
 */
function planLater(page: PageText, characterName: string | undefined): { boilerplate: Spot[]; entries: Entry[] } {
  const plan = isPositioned(page) ? planPositioned(page, characterName) : planHeaded(page);
  const all = [...Object.values(plan.fields).flat(), ...plan.unsorted].sort((a, b) => a.line - b.line);
  const { kept, edge } = trimmed(all);
  return {
    boilerplate: [...plan.boilerplate, ...edge.map((entry) => entry.line)].map((line) => ({ page: page.page, line })),
    entries: kept,
  };
}

/**
 * The story page as a profile. Claims the page's lines in `options.ledger` (or its own): the
 * sorted and appended ones as `story`, the headings, labels and repeats as `boilerplate`. Each page
 * in `options.later` is claimed in its own ledger and its text appended to the notes.
 */
export function parseStory(page: PageText, options: StoryOptions = {}): StoryResult {
  const ledger = options.ledger ?? createLedger(page.page, page.lines);
  const ledgers = new Map<number, Ledger>([[page.page, ledger]]);
  const positioned = isPositioned(page);
  const plan = positioned ? planPositioned(page, options.characterName) : planHeaded(page);
  const flags = [...plan.flags];
  const boilerplate: Spot[] = plan.boilerplate.map((line) => ({ page: page.page, line }));

  // Each field's block, without the blank lines at its edges.
  const blocks = {} as Record<Field, Entry[]>;
  for (const field of Object.keys(plan.fields) as Field[]) {
    const { kept, edge } = trimmed(plan.fields[field]);
    blocks[field] = kept;
    boilerplate.push(...edge);
  }

  // A block over its field's limit goes to the notes whole.
  const overflow: Entry[] = [];
  for (const field of Object.keys(blocks) as Field[]) {
    if (field === 'notes') continue;
    const limit = STORY_FIELD_LIMITS[field];
    const size = chars(joinText(blocks[field]));
    if (size > limit) {
      flags.push(
        `${FIELD_NAME[field]} is ${size.toLocaleString('en-US')} characters and a story field holds ${limit.toLocaleString('en-US')}, ` +
          'so it was added to Notes whole.',
      );
      overflow.push(...blocks[field]);
      blocks[field] = [];
    }
  }

  // A later story page: its boilerplate, and its text for the notes, unsorted.
  const fromLater: Entry[] = [];
  for (const extra of options.later ?? []) {
    ledgers.set(extra.page.page, extra.ledger ?? createLedger(extra.page.page, extra.page.lines));
    const read = planLater(extra.page, options.characterName);
    boilerplate.push(...read.boilerplate);
    fromLater.push(...read.entries);
    const said = read.entries.filter((entry) => !isBlank(entry.text)).length;
    if (said > 0) {
      flags.push(
        `Page ${extra.page.page} is another story page, so its ${count(said, 'line')} ${said === 1 ? 'was' : 'were'} added to Notes after page ${page.page}'s, ` +
          'unsorted, in the order printed.',
      );
    }
  }

  // The notes: the notes block, then everything appended to it, in page order.
  const appended = [...plan.unsorted, ...overflow, ...fromLater].sort((a, b) => a.page - b.page || a.line - b.line);
  const { kept: notesAll, edge: notesEdge } = trimmed([...blocks.notes, ...appended]);
  boilerplate.push(...notesEdge);
  const notesLimit = STORY_FIELD_LIMITS.notes;
  const notes: Entry[] = [];
  let used = 0;
  let left = 0;
  for (const entry of notesAll) {
    const cost = chars(entry.text) + (notes.length > 0 ? 1 : 0);
    if (left === 0 && used + cost <= notesLimit) {
      notes.push(entry);
      used += cost;
    } else left++;
  }
  if (left > 0) {
    flags.push(
      `${count(left, 'line')} did not fit in Notes (${notesLimit.toLocaleString('en-US')} characters), so ${left === 1 ? 'it is' : 'they are'} listed as could not place.`,
    );
  }

  const claim = (spot: Spot, disposition: 'boilerplate' | 'story'): void => (ledgers.get(spot.page) as Ledger).claim(spot.line, disposition);
  for (const spot of boilerplate) claim(spot, 'boilerplate');
  for (const field of Object.keys(blocks) as Field[]) {
    if (field === 'notes') continue;
    for (const entry of blocks[field]) claim(entry, 'story');
  }
  for (const entry of notes) claim(entry, 'story');

  const text = (field: Field): string => (field === 'notes' ? joinText(notes) : joinText(blocks[field]));
  // The optional blocks are kept absent when empty, and sit between the flaws and the share flag.
  const optional: Partial<Pick<StoryProfile, (typeof OPTIONAL_FIELDS)[number]>> = {};
  for (const field of OPTIONAL_FIELDS) {
    const value = text(field);
    if (value !== '') optional[field] = value;
  }
  const story: StoryProfile = {
    version: 1,
    background: '',
    origin: '',
    ideals: text('ideals'),
    bonds: text('bonds'),
    flaws: text('flaws'),
    ...optional,
    sharedWithDm: true,
    ties: [],
  };

  const unplaced = [...ledgers.values()].flatMap((claimed) => claimed.unclaimed());
  return { layout: positioned ? 'positioned' : 'headed', story, flags, unplaced };
}
