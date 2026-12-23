/**
 * tests/build5e/import/positionedPage.ts — the importer tests' shared invented pages in the layout
 * of a real D&D Beyond export, where every label is printed first and the values follow in print
 * order with no label beside any of them. All six real exports use this layout.
 *
 * - `positionedPage` / `POSITIONED_BODY`: a short first page. The labels are the parser's own
 *   template constant (`POSITIONED_LABELS`); every value is invented (a character that exists
 *   nowhere): a level 1 character, all scores 10, nothing proficient, the 18 skill totals with their
 *   abilities, three passives, `+0 10` for initiative and AC, and the four bare ability codes that
 *   follow a real sheet's language list.
 * - `SHEET_VALUES` and `SHEET_PAGE_1` to `SHEET_PAGE_3`: a whole invented sheet (Mira Voss), three pages.
 * - `positionedStoryPage` / `POSITIONED_VALUES`: an invented story page in the same layout.
 * - `positionedManifest`: those pages as an invented manifest, for `importManifest`.
 *
 * Nothing here comes from a real character or a real export: the form's labels are the printed
 * template (public), and every value is made up.
 */
import { POSITIONED_LABELS } from '../../../utils/build5e/import/page1';
import type { PageText } from '../../../utils/build5e/import/pages';

/** The value lines after the header, up to the hit dice, and the four bare ability codes. */
export const POSITIONED_BODY: readonly string[] = [
  '10', '+0', '10', '+0', '10', '+0', '10', '+0', '10', '+0', '10', '+0',
  '+0', '+0', '+0', '+0', '+0', '+0',
  '+0 DEX', '+0 WIS', '+0 INT', '+0 STR', '+0 CHA', '+0 INT', '+0 WIS', '+0 CHA', '+0 INT', '+0 WIS', '+0 INT', '+0 WIS', '+0 CHA', '+0 CHA',
  '+0', '+0', '+0', '+0',
  '10', '10', '10',
  '+0 10',
  '+2',
  '30 ft. (Walking)',
  '8 --',
  '1d8',
  'INT', 'DEX', 'DEX', 'WIS',
];

/** A first page: the template labels, the three header lines, then the body. */
export function positionedPage(header: readonly string[], body: readonly string[] = POSITIONED_BODY): string {
  return [...POSITIONED_LABELS, ...header, ...body].join('\n');
}

const SKILLS = [
  '+2 DEX', '+1 WIS', 'P +5 INT', '-1 STR', '+0 CHA', 'E +7 INT', '+1 WIS', '+0 CHA', '+3 INT', '+1 WIS', '+3 INT', 'P +3 WIS', '+0 CHA', '+0 CHA',
  '+3', '+2', 'P +4', '+1',
];

/** The three header lines of SHEET_VALUES, as a later page repeats them. */
export const SHEET_HEADER: readonly string[] = ['Mira Voss', 'Wizard 3 / Fighter 1 Pat Quill', 'Gnome Sage (Milestone)'];

/**
 * The value lines of a whole invented first page, in print order after the template labels: a level 3
 * Wizard and level 1 Fighter, two proficient saves, four proficient or expert skills, two defenses
 * that wrap, the four proficiency lists, the standard actions list, two action entries (one prints its
 * uses) and four attack rows among the action text.
 */
export const SHEET_VALUES: readonly string[] = [
  ...SHEET_HEADER,
  '9', '-1', '14', '+2', '13', '+1', '17', '+3', '12', '+1', '10', '+0',
  '-1', '+2', '+1', '• +5', '• +3', '+0',
  'Resistances - Fire',
  'Advantage on',
  'saves against spells',
  ...SKILLS,
  '13', '11', '13',
  'Darkvision 60 ft.',
  '+2 12',
  '+2',
  '25 ft. (Walking)',
  '24 --',
  '3d6 + 1d10',
  '=== ARMOR ===',
  'Light Armor',
  '=== WEAPONS ===',
  'Crossbow, Hand, Dagger,',
  'Quarterstaff, Sling',
  '=== TOOLS ===',
  "Alchemist's",
  'Supplies',
  '=== LANGUAGES ===',
  'Common, Gnomish',
  'INT',
  'DEX',
  'DEX',
  'WIS',
  '=== ACTIONS ===',
  'Standard Actions',
  'Attack, Magic, Dash, Disengage, Dodge, Help,',
  'Hide, Ready, Search, Utilize, Opportunity Attack,',
  'Grapple, Shove, Improvise, Two-Weapon Fighting,',
  'Interact with an Object, Study, Influence',
  'Arcane Recovery • 1 / Long Rest',
  'You regain spell slots when you',
  'finish a short rest.',
  '=== BONUS ACTIONS ===',
  'Quick Hands',
  'You can use Utilize as a Bonus Action.',
  'Quarterstaff +1 1d6-1 Bludgeoning Versatile (1d8), Topple',
  'Fire Bolt +5 1d10 Fire V/S',
  'Burning Hands DEX 13 3d6 Fire V/S',
  'Unarmed Strike +3 2 Bludgeoning',
];

/** D&D Beyond's copyright line, printed on every page of an export. */
export const COPYRIGHT =
  'TM & © 2018 Wizards of the Coast LLC. ©2018 D&D Beyond | All Rights Reserved. Permission is granted to photo copy this document for personal use.';

// ---- a whole invented sheet: page 1, a features-and-inventory page 2, and a page 3 that continues a block ------------

/** Page 1: the template labels, then `SHEET_VALUES`. */
export const SHEET_PAGE_1: readonly string[] = [...POSITIONED_LABELS, ...SHEET_VALUES];

/** Page 2: features and traits, then the coins, the weights and the inventory rows. */
export const SHEET_PAGE_2: readonly string[] = [
  'FEATURES & TRAITS',
  'CP',
  'EP',
  'PP',
  'GP',
  'SP',
  'EQUIPMENT',
  'WEIGHT CARRIED',
  'ENCUMBERED',
  'PUSH/DRAG/LIFT',
  COPYRIGHT,
  'SPECIES',
  ...SHEET_HEADER,
  '=== WIZARD FEATURES ===',
  '* Spellcasting • PHB-2024 41',
  'You prepare spells from your book.',
  '* Wizard Subclass • PHB-2024 45',
  '| Evoker',
  '* Second Wind • PHB-2024 17',
  'You regain hit points as a',
  'Bonus Action.',
  '| 2 / Short Rest • 1 Bonus Action',
  '=== GNOME SPECIES TRAITS ===',
  '* Gnomish Cunning • PHB-2024 22',
  'You have advantage on some saves.',
  '=== FEATS ===',
  '* Alert • PHB-2024 33',
  'You add your Proficiency Bonus to',
  'Initiative.',
  '5',
  '0',
  '0',
  '140',
  '11',
  // The totals of the items below (4 + 2 x 2 + 5 + 1), then 15 and 30 times the sheet's Strength of 9.
  '14 lb.',
  '135 lb.',
  '270 lb.',
  'Quarterstaff 1 4 lb.',
  'Dagger 2 2 lb.',
  'Backpack 1 5 lb.',
  'Cloak of Elvenkind (Attuned) 1 1 lb.',
];

/** Page 3: carries the last block of page 2 over the page break and goes on in the same section. */
export const SHEET_PAGE_3: readonly string[] = [
  'ADDITIONAL FEATURES & TRAITS',
  'SPECIES',
  ...SHEET_HEADER,
  'The rest of the Alert text.',
  '| Alert Reroll: 1 / Long Rest',
  '* Tough • PHB-2024 34',
  'Your Hit Point maximum increases.',
];

/**
 * A later page of a long inventory, in the positioned layout: the labels D&D Beyond prints for overflow
 * equipment (`ADDITIONAL EQUIPMENT` and its two table headers), the sheet header, the end of a feature
 * section, then the item rows, with no coin block. One line holds two rows (two columns at one height);
 * the row names hold digits and brackets. Every item is invented.
 */
export const SHEET_PAGE_EQUIPMENT: readonly string[] = [
  'ADDITIONAL FEATURES & TRAITS',
  'ADDITIONAL EQUIPMENT',
  'NAME QTY WEIGHT NAME QTY WEIGHT',
  'ATTUNED MAGIC ITEMS QTY WEIGHT',
  'SPECIES',
  ...SHEET_HEADER,
  '* Keen Eye • PHB-2024 36',
  'You notice what others miss.',
  'Lantern, Hooded 1 2 lb.',
  'Ink (1 ounce bottle) 1 -- Parchment (one sheet) 10 --',
  'Rope, Hempen (50 feet) 1 10 lb.',
  'Handaxe 1 2 lb.',
  'Handaxe 1 2 lb.',
];

// ---- an invented spell page in the same layout --------------------------------------------------------------------------------

/** The labels a real export prints over the casting values and the rows, on every spell page. */
export const SPELL_LABELS: readonly string[] = [
  'SPELLCASTING',
  'CLASS',
  'SPELLCASTING',
  'ABILITY',
  'SPELL SAVE DC SPELL ATTACK',
  'BONUS',
  COPYRIGHT,
  'PAGE REF',
  'SOURCE SAVE/ATK TIME RANGE COMP DURATION',
  'PREP SPELL NAME',
  'SPELLS',
  'NOTES',
];

/**
 * An invented two-class caster, Wizard 3 / Warlock 1 in place of Mira's Fighter level: the sheet pages with the
 * class line swapped. The spell page below goes with them.
 */
export const CASTER_CLASS_LINE = 'Wizard 3 / Warlock 1 Pat Quill';
export const asCaster = (lines: readonly string[]): string[] => lines.map((line) => (line === SHEET_HEADER[1] ? CASTER_CLASS_LINE : line));

/**
 * A spell page in the real layout: the labels, the casting header (the values, then the class names on the
 * line after), a cantrip list (one cantrip from the Gnomish Cunning feature, always prepared), a first level of
 * four slots and a second level of two slots and one pact slot. Wizard rows are printed `O` (on the list); the
 * sheet does not say which are prepared. Every spell is from the public rules; the page is invented.
 */
export const SHEET_SPELL_PAGE: readonly string[] = [
  ...SPELL_LABELS,
  'INT / CHA 13 / 12 +5 / +4',
  'Wizard / Warlock',
  '=== CANTRIPS === (At Will)',
  'O Fire Bolt Wizard +5 1A 120 ft. V,S Instantaneous PHB-2024 274 D: 1d10, V/S',
  'P Light Gnomish Cunning -- 1A Touch V,M 1 hour PHB-2024 292 D: 1h, V/M',
  '=== 1st LEVEL === 4 Slots OOOO',
  'O Magic Missile Wizard -- 1A 120 ft. V,S Instantaneous PHB-2024 298 D: 3x1d4+1, V/S',
  'O Shield Wizard -- 1R Self V,S 1 round PHB-2024 316 D: 1r, V/S',
  '=== 2nd LEVEL === 2 Slots OO + 1 Pact O',
  'O Hold Person Warlock WIS 12 1A 60 ft. V,S,M Concentration, up to 1 minute PHB-2024 291 D: 1m, V/S/M',
];

// ---- an invented story page in the same layout ----------------------------------------------------------------------------

/** The story page's form labels (two to a line where the form puts them in one row), after the copyright line. */
export const STORY_LABEL_ZONE: readonly string[] = [
  COPYRIGHT,
  'CHARACTER NAME ALIGNMENT',
  'GENDER WEIGHT',
  'SIZE',
  'HAIR',
  'SKIN',
  'CHARACTER APPEARANCE ALLIES & ORGANIZATIONS',
  'CHARACTER BACKSTORY ADDITIONAL NOTES',
  'AGE HEIGHT',
  'EYES',
  'FAITH',
  'IDEALS',
  'BONDS',
  'FLAWS',
  'PERSONALITY TRAITS',
];

/**
 * What the story page's fields hold, in print order with no label beside any value: the character's
 * name (the form repeats it), the size, then invented lines. The first two are sorted by the parser
 * (the name is boilerplate, the size is the appearance); the rest are the owner's text, which the
 * parser cannot tell apart, so they go to the notes.
 */
export function positionedStoryValues(characterName: string): string[] {
  return [
    characterName,
    'Small',
    '-- Friends --',
    '* Odo Pennyfeather, who keeps the Lantern Inn and lets me sleep',
    'in the loft when the coin runs out.',
    'I always say thank you twice.',
    '* Thrift: "A coin saved is a door left open."',
    'She has ink under every fingernail.',
    `Once upon a rainy market day, ${characterName.split(' ')[0]} found a map.`,
  ];
}

/** The story page of an invented character: the labels, then her values. */
export function positionedStoryPage(page: number, characterName: string): PageText {
  const lines = [...STORY_LABEL_ZONE, ...positionedStoryValues(characterName)];
  return { page, text: lines.join('\n'), lines };
}

// ---- those pages as an invented manifest -------------------------------------------------------------------------------------

/** Where a page's text sits in a manifest: page 1 and 2 have their own fields, a later page has its number in its path. */
function pageFieldPath(page: number): string {
  if (page === 1) return 'sheet.printed_computed_and_live_state';
  if (page === 2) return 'inventory.page_2.printed_evidence';
  return `evidence.page_${page}.complete_text`;
}

/**
 * An invented manifest (`rw.private-character-acceptance/1`) holding only the given page texts, page 1
 * first, with no gaps and no line-level cross-checks. Every id, name and hash in it is made up.
 */
export function positionedManifest(pages: readonly (readonly string[])[]): Record<string, unknown> {
  return {
    format: 'rw.private-character-acceptance/1',
    manifest_id: 'invented-positioned-layout',
    source_documents: [
      { source_handle: 'src-invented', local_path: '/invented/folder/Mira Voss.pdf', sha256: 'ab'.repeat(32), declared_edition: '2024' },
    ],
    observed_fields: pages.map((lines, index) => ({
      field_path: pageFieldPath(index + 1),
      kind: 'other',
      source_handle: 'src-invented',
      locator: `page ${index + 1}`,
      value: lines.join('\n'),
    })),
    source_gaps: [],
    choice_gaps: [],
  };
}
