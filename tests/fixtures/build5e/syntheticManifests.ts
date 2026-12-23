/**
 * tests/fixtures/build5e/syntheticManifests.ts — two invented 5.5e characters as
 * `rw.private-character-acceptance/1` manifests in D&D Beyond export layout (step 1, S6).
 *
 * These are the sheet importer's synthetic inputs (plan S6, "Synthetic fixtures first"):
 *
 * - `SYNTHETIC_MARTIAL_MANIFEST`: Hadrek Ambermoor, a single-class martial (Dwarf, Criminal,
 *   Fighter 5 / Champion), four pages: sheet, inventory, features, story.
 * - `SYNTHETIC_CASTER_MANIFEST`: Corvina Ashdale, a multiclass caster with two casting classes
 *   and pact slots (Tiefling, Soldier, Warlock 3 / Fiend Patron + Wizard 4 / Evoker), five pages:
 *   sheet, inventory, features, spells, story.
 * - `SYNTHETIC_MARTIAL_EXPECTED` / `SYNTHETIC_CASTER_EXPECTED`: what an importer should read from
 *   each (the known values), written out by hand beside the text so a parser is checked against a
 *   second statement of it. The page texts are rendered from the same data as these expectations,
 *   so the two cannot drift apart. tests/build5e/syntheticManifests.test.ts checks the data
 *   itself: the printed totals against the fixed formulas, the SRD names against the name index,
 *   the page texts against the lists beside them, and the wrapper's mapping and gap shape.
 * - `cloneManifest`: a mutable deep copy. The constants are deep-frozen, so a test that edits a
 *   manifest (a wrong `format`, a removed page) clones it first.
 *
 * Provenance: everything here is invented. Names, story text and numbers come from the spec's
 * layout notes ("What the manifests are") and public
 * SRD 5.2.1 knowledge. No private character manifest was opened to write it, and nothing in it
 * is derived from one. Rules content is SRD 5.2.1 only (rows whose book code reads PHB-2024
 * carry invented page numbers, not real citations). A custom item, "Brass Locket", has no rules
 * content at all.
 *
 * The manifest wrapper follows the engine's strict model (`PrivateCharacterAcceptance`,
 * engine/src/realmweaver/rules/builds.py): `build: null`; every observed field has one
 * `unresolved` mapping that cites its exact source and locator, and one gap of the mapping's
 * category (`choice_missing` goes in `choice_gaps`, every other category in `source_gaps`).
 * Both manifests were run through that model (`PrivateCharacterAcceptance.model_validate(raw,
 * strict=True)` and `validate_private_acceptance(raw)`, with the host's venv) when this file was
 * written; re-run that on a JSON dump of them if the wrapper changes.
 *
 * ## The layout (the spec gives the shape; the rest is inferred and marked "assumed")
 *
 * Page texts are observed fields: page 1 `sheet.printed_computed_and_live_state`, page 2
 * `inventory.page_2.printed_evidence`, page N >= 3 `evidence.page_N.complete_text`. The other
 * observed fields are line-level cross-checks: each value repeats a line of a page text (the
 * caster has one that does not, on purpose: `observedNotFound` is 1 there and 0 for the martial).
 * A page text has no blank line and no trailing newline, so line L of page P is
 * `text.split('\n')[L - 1]` and `source` is `p<P> l<L>`.
 *
 * - Page 1 (spec: labels, then values in a fixed order). The labels are `PAGE1_LABELS`, one per
 *   line (assumed: section headings such as `SKILLS` have no value). The values follow in label
 *   order: header (name, player, background, species, class and level, subclass, XP; a
 *   multiclass reads `Warlock 3 / Wizard 4` and `Fiend Patron / Evoker`), proficiency
 *   bonus, AC, initiative, speed, HP maximum, current HP (`--`), temporary HP (`--`), hit dice,
 *   death save successes and failures (`0`, `0`), heroic inspiration (`0`), then for each ability
 *   its modifier (signed) and its score, the six saves, the 18 skills (signed totals, in
 *   alphabetical order; proficiency level is not printed, it is read from the total), the passive
 *   Perception, Investigation and Insight, senses, defenses, armor, weapons, tools and languages
 *   (each one line, comma separated), and last the attack rows, one per line:
 *   `Name <ATK> <damage> <type> [notes]` where ATK is `+6`, or `DEX 14` for a save. `CONDITIONS`
 *   is the last label and has no value (the play-time default).
 * - Page 2 (assumed): `INVENTORY`, `ATTUNED ITEMS a / 3`, `WEIGHT CARRIED w lb.`, the coin labels
 *   `COIN PP GP EP SP CP` then the five values in that order, a column line, then one row per
 *   item: `P|O Name[ (Attuned)] QTY WEIGHT` (`P` equipped, `O` not; WEIGHT is the stack total, or
 *   `--`). Whether an item is a story item is not printed. It may end with a line that is no row.
 * - Page 3 (spec: `* Name • BOOK page` blocks): sections `=== CLASS FEATURES ===`,
 *   `=== SPECIES TRAITS ===`, `=== FEATS ===`, `=== ACTIONS ===` (assumed: a feature can appear in
 *   both a section and ACTIONS, with different text) and `=== RESOURCES ===`, whose rows are
 *   `Name <max> <Short Rest|Long Rest|Dawn>`. A block is its `* ` line plus its text lines up to
 *   the next `* ` line or `=== ` heading. A block with no book reads `* Name`.
 * - Spell page (caster, page 4; spec: `=== 1st LEVEL === 4 Slots` headers and rows `O|P Name
 *   Source SAVE/ATK TIME RANGE COMP DURATION BOOK page NOTES`): a casting header line
 *   `Warlock / Wizard CHA / INT 14 / 13 +6 / +5` (classes, abilities, save DCs, attack bonuses;
 *   assumed placement), then `=== CANTRIPS ===` and one header per level. Pact slots are on the
 *   header of the level they cast at: `=== 2nd LEVEL === 3 Slots + 2 Pact Slots` (assumed).
 *   `O` is a spell listed on the class list, `P` one that is always prepared. A ritual's name
 *   ends ` [R]`. SAVE/ATK is `--`, `+5` or `DEX 13`; TIME `1A`, `1BA`, `1R`; RANGE, COMP and
 *   TIME have no spaces; DURATION may (`1 Minute`); NOTES may be empty.
 * - Story page (last page; spec: headed `CHARACTER APPEARANCE … BACKSTORY`): `CHARACTER
 *   APPEARANCE`, labelled lines (`GENDER Male` … `SIZE Medium`), appearance prose, `ALIGNMENT`
 *   and `FAITH` lines, then the headings `PERSONALITY TRAITS`, `IDEALS`, `BONDS`, `FLAWS`,
 *   `ALLIES & ORGANIZATIONS`, `CHARACTER BACKSTORY` and `ADDITIONAL NOTES`, each followed by its
 *   lines (assumed). The martial's page has one mixed-column line (a left-column label with
 *   right-column prose after it) that cannot be sorted: it belongs in `notes` and is flagged.
 *
 * Traps on purpose (each listed in the `expected` object of the character that has it): the same
 * name printed twice (the martial's Second Wind and Action Surge in a section and in ACTIONS and
 * its two Daggers; the caster's Burning Hands, Scorching Ray and Misty Step from two sources),
 * a curly apostrophe (`Thieves’ Tools`, `Dark One’s Blessing`), an SRD name that is ambiguous
 * (`Extra Attack`, `Spellcasting`), a name the SRD calls something else (`Traveler's Clothes`),
 * a legacy book code on an SRD name (`Arcane Recovery`, PHB-2014), an initiative the fixed
 * formula gets wrong (the martial's Alert), an unplaceable line, and a recharge other than a
 * rest.
 *
 * Pure data; named exports only.
 */
import type { Ability, GapCategory, SkillKey } from '../../../types/MechanicalBuild';
import type { ProficiencyLevel } from '../../../types/PlayerCharacter';

// ---------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------

export type ObservedKind =
  | 'identity'
  | 'progression'
  | 'ability'
  | 'species'
  | 'background'
  | 'feat'
  | 'feature'
  | 'proficiency'
  | 'spell'
  | 'inventory'
  | 'resource'
  | 'action'
  | 'other';

export interface SyntheticObservedField {
  field_path: string;
  kind: ObservedKind;
  source_handle: string;
  locator: string;
  value: string;
}
export interface SyntheticGap {
  field_path: string;
  category: GapCategory;
  private_detail: string;
  source_handles: string[];
  rule_ids: string[];
}
export interface SyntheticMapping {
  field_path: string;
  status: 'unresolved';
  option_id: null;
  rule_ids: string[];
  source_refs: { source_handle: string; locator: string }[];
  gap_category: GapCategory;
  private_detail: string;
}
export interface SyntheticSourceDocument {
  source_handle: string;
  local_path: string;
  sha256: string;
  declared_edition: string;
  local_use: boolean;
  process_remote: boolean;
  export_allowed: boolean;
}
/** `rw.private-character-acceptance/1`, as the engine's strict model reads it. */
export interface SyntheticManifest {
  format: 'rw.private-character-acceptance/1';
  manifest_id: string;
  source_documents: SyntheticSourceDocument[];
  intended_ruleset: string;
  build: null;
  observed_fields: SyntheticObservedField[];
  reviewed_mappings: SyntheticMapping[];
  source_gaps: SyntheticGap[];
  choice_gaps: SyntheticGap[];
  required_rule_ids: string[];
  required_action_ids: string[];
  required_resource_ids: string[];
  expected_mechanical_assertions: string[];
}

export interface ExpectedClass {
  name: string;
  subclass: string;
  level: number;
}
export interface ExpectedAttack {
  name: string;
  toHit: string;
  /** The "DAMAGE & TYPE" column as printed, e.g. `1d8+3 Slashing`. */
  damage: string;
  notes: string;
}
/** `group` is the section's: CLASS FEATURES `class`, SPECIES TRAITS `species`, FEATS `feat`, ACTIONS `other`. */
export interface ExpectedBlock {
  group: 'class' | 'species' | 'background' | 'feat' | 'other';
  name: string;
  /** e.g. `PHB-2024 91`; absent when the block has none. */
  book?: string;
  /** The block's text lines as printed, in order. */
  textLines: string[];
}
export interface ExpectedResource {
  name: string;
  max: number;
  recharge: 'short' | 'long' | 'other';
  /** The recharge words as printed. */
  printedRecharge: string;
}
export interface ExpectedItem {
  name: string;
  quantity: number;
  /** As printed: the stack's weight, or `--`. */
  weight: string;
  equipped: boolean;
  attuned: boolean;
}
export interface ExpectedSpell {
  /** Without the ritual mark. */
  name: string;
  /** The name as printed: `Detect Magic [R]` for a ritual. */
  printedName: string;
  level: number;
  from: string;
  state: 'always' | 'listed';
  saveOrAttack: string;
  castingTime: string;
  range: string;
  components: string;
  duration: string;
  /** The BOOK page cell, e.g. `PHB-2024 242`. */
  book: string;
  notes: string;
}
export interface ExpectedStory {
  /** The printed lines each story field takes, in page order (labels as printed). */
  personality: string[];
  ideals: string[];
  bonds: string[];
  flaws: string[];
  /** Character appearance: the labelled size, age, height, weight, eyes, hair, skin and gender lines, and the prose. */
  appearance: string[];
  /** Alignment and faith. */
  details: string[];
  allies: string[];
  backstory: string[];
  notes: string[];
  /** Lines that cannot be sorted: appended to `notes` and flagged, never an issue. */
  mixedLines: string[];
}

/** What an importer should read from a manifest, and the traps it holds. */
export interface SyntheticExpected {
  manifestId: string;
  /** The PDF's base name: the importer keeps this, never the path. */
  fileName: string;
  sha256: string;
  identity: { characterName: string; playerName: string };
  /** The page texts in order: `pages[0]` is page 1. */
  pages: readonly string[];
  /** 1-based number of the story page. */
  storyPage: number;
  /** Non-empty lines over all the pages. */
  totalLines: number;
  xp: string;
  classes: ExpectedClass[];
  species: string;
  background: string;
  abilities: Record<Ability, number>;
  saveProficiencies: Record<Ability, boolean>;
  skills: Record<SkillKey, ProficiencyLevel>;
  hpMax: number;
  ac: number;
  speed: string;
  hitDice: string;
  senses: string[];
  defenses: string[];
  proficiencies: { armor: string[]; weapons: string[]; tools: string[]; languages: string[] };
  /** The numbers the PDF printed, in `PrintedTotals` shape. */
  printed: {
    abilityMods: Record<Ability, number>;
    saves: Record<Ability, number>;
    skills: Record<SkillKey, number>;
    passives: { perception: number; insight: number; investigation: number };
    initiative: number;
    proficiencyBonus: number;
    ac: number;
    casting: { className: string; saveDc: number; attackBonus: number }[];
  };
  attacks: ExpectedAttack[];
  blocks: ExpectedBlock[];
  resources: ExpectedResource[];
  inventory: ExpectedItem[];
  currency: { cp: number; sp: number; ep: number; gp: number; pp: number };
  /** Casting classes in header order, their abilities, and the slots; empty for the martial. */
  casting: { className: string; ability: Ability }[];
  slots: { level: number; max: number; pact: boolean }[];
  /** Every spell row in page order; empty for the martial. */
  spells: ExpectedSpell[];
  /** Prepared-caster classes: one `prepared` issue each, absorbing the choice gaps of their `listed` spells. */
  preparedClasses: string[];
  /** Per prepared-caster class, how many of the manifest's choice gaps are for its `listed` spells (the ones a `prepared` issue absorbs). */
  spellChoiceGaps: { className: string; count: number }[];
  story: ExpectedStory;
  /** Lines no parser can place: `page` is 1-based, `line` 1-based within the page. */
  unplaced: { page: number; line: number; text: string }[];
  /** Names printed twice within one list (blocks, inventory, attacks or spells): both lines are kept. */
  duplicates: { list: 'blocks' | 'inventory' | 'attacks' | 'spells'; name: string; count: number }[];
  /** Names of lines whose book is not 2024: they get no SRD link although the name matches. */
  linkGateBlocked: string[];
  /** SRD index answers: does `srdRef(category, name)` give a rule id? (Verified against the live index.) */
  srdProbes: { category: 'spell' | 'class' | 'subclass' | 'species' | 'background' | 'feat' | 'equipment' | 'magic_item'; name: string; linked: boolean }[];
  /** Live checks the fixed formulas cannot get right: the printed number and the formula's. */
  liveMismatches: { check: string; printed: number; computed: number }[];
  /** Play-time values on page 1 that are not defaults: none, so no `other` issue from page 1. */
  playTimeNonDefault: string[];
  /**
   * The manifest's own counts: `source_gaps`, `choice_gaps`, observed fields and observed fields
   * whose value is on no page; then the issues they make: one `prepared` issue per prepared class,
   * and one `manifest-gap` issue per gap that no `prepared` issue absorbs.
   */
  gaps: {
    sourceGaps: number;
    choiceGaps: number;
    observedFields: number;
    observedNotFound: number;
    preparedIssues: number;
    manifestGapIssues: number;
  };
}

// ---------------------------------------------------------------------------------------------
// Shared layout pieces
// ---------------------------------------------------------------------------------------------

export const ABILITY_ORDER: readonly Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const SKILL_ORDER: readonly SkillKey[] = [
  'acrobatics',
  'animal_handling',
  'arcana',
  'athletics',
  'deception',
  'history',
  'insight',
  'intimidation',
  'investigation',
  'medicine',
  'nature',
  'perception',
  'performance',
  'persuasion',
  'religion',
  'sleight_of_hand',
  'stealth',
  'survival',
];

const SKILL_LABEL: Record<SkillKey, string> = {
  acrobatics: 'Acrobatics (DEX)',
  animal_handling: 'Animal Handling (WIS)',
  arcana: 'Arcana (INT)',
  athletics: 'Athletics (STR)',
  deception: 'Deception (CHA)',
  history: 'History (INT)',
  insight: 'Insight (WIS)',
  intimidation: 'Intimidation (CHA)',
  investigation: 'Investigation (INT)',
  medicine: 'Medicine (WIS)',
  nature: 'Nature (INT)',
  perception: 'Perception (WIS)',
  performance: 'Performance (CHA)',
  persuasion: 'Persuasion (CHA)',
  religion: 'Religion (INT)',
  sleight_of_hand: 'Sleight of Hand (DEX)',
  stealth: 'Stealth (DEX)',
  survival: 'Survival (WIS)',
};
const ABILITY_LABEL: Record<Ability, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

/** Page 1's labels in their fixed order. The values follow, in this order, one line each (see the header). */
export const PAGE1_LABELS: readonly string[] = [
  'CHARACTER NAME',
  'PLAYER NAME',
  'BACKGROUND',
  'SPECIES',
  'CLASS & LEVEL',
  'SUBCLASS',
  'EXPERIENCE POINTS',
  'PROFICIENCY BONUS',
  'ARMOR CLASS',
  'INITIATIVE',
  'SPEED',
  'HIT POINTS MAX',
  'CURRENT HIT POINTS',
  'TEMPORARY HIT POINTS',
  'HIT DICE',
  'DEATH SAVE SUCCESSES',
  'DEATH SAVE FAILURES',
  'HEROIC INSPIRATION',
  'ABILITY SCORES',
  'STRENGTH',
  'DEXTERITY',
  'CONSTITUTION',
  'INTELLIGENCE',
  'WISDOM',
  'CHARISMA',
  'SAVING THROWS',
  ...ABILITY_ORDER.map((a) => ABILITY_LABEL[a]),
  'SKILLS',
  ...SKILL_ORDER.map((k) => SKILL_LABEL[k]),
  'PASSIVE PERCEPTION',
  'PASSIVE INVESTIGATION',
  'PASSIVE INSIGHT',
  'SENSES',
  'DEFENSES',
  'EQUIPMENT TRAINING & PROFICIENCIES',
  'ARMOR TRAINING',
  'WEAPON PROFICIENCIES',
  'TOOL PROFICIENCIES',
  'LANGUAGES',
  'WEAPONS & DAMAGE CANTRIPS',
  'NAME ATK BONUS / SAVE DC DAMAGE & TYPE NOTES',
  'CONDITIONS',
];

const signed = (n: number): string => (n < 0 ? `-${-n}` : `+${n}`);

// ---------------------------------------------------------------------------------------------
// Character data and renderers
// ---------------------------------------------------------------------------------------------

interface BlockData extends ExpectedBlock {
  section: 'CLASS FEATURES' | 'SPECIES TRAITS' | 'FEATS' | 'ACTIONS';
}
type InventoryData = ExpectedItem;
interface SpellData extends ExpectedSpell {
  ritual: boolean;
}
interface ObservedSpec {
  path: string;
  kind: ObservedKind;
  page: number;
  value: string;
  gap: GapCategory;
  detail: string;
}
interface CharacterData {
  manifestId: string;
  handle: string;
  localPath: string;
  sha256: string;
  characterName: string;
  playerName: string;
  classes: ExpectedClass[];
  species: string;
  background: string;
  xp: string;
  abilities: Record<Ability, number>;
  abilityMods: Record<Ability, number>;
  saveProficiencies: Record<Ability, boolean>;
  saves: Record<Ability, number>;
  skillLevels: Record<SkillKey, ProficiencyLevel>;
  skills: Record<SkillKey, number>;
  passives: { perception: number; insight: number; investigation: number };
  proficiencyBonus: number;
  initiative: number;
  ac: number;
  speed: string;
  hpMax: number;
  hitDice: string;
  senses: string[];
  defenses: string[];
  proficiencies: { armor: string[]; weapons: string[]; tools: string[]; languages: string[] };
  attacks: ExpectedAttack[];
  blocks: BlockData[];
  resources: ExpectedResource[];
  inventory: InventoryData[];
  currency: { cp: number; sp: number; ep: number; gp: number; pp: number };
  carried: string;
  /** Page 3's last lines after the resources: not a row of anything. */
  page3Stray: string[];
  /** Page 2's last lines after the items. */
  page2Stray: string[];
  casting: { className: string; ability: Ability; saveDc: number; attackBonus: number }[];
  slotHeaders: { level: number; max: number; pactMax: number }[];
  spells: SpellData[];
  storyLines: string[];
  story: ExpectedStory;
  observed: ObservedSpec[];
}

function renderPage1(c: CharacterData): string {
  const values: string[] = [
    c.characterName,
    c.playerName,
    c.background,
    c.species,
    c.classes.map((k) => `${k.name} ${k.level}`).join(' / '),
    c.classes.map((k) => k.subclass).join(' / '),
    c.xp,
    signed(c.proficiencyBonus),
    String(c.ac),
    signed(c.initiative),
    c.speed,
    String(c.hpMax),
    '--',
    '--',
    c.hitDice,
    '0',
    '0',
    '0',
  ];
  for (const a of ABILITY_ORDER) values.push(signed(c.abilityMods[a]), String(c.abilities[a]));
  for (const a of ABILITY_ORDER) values.push(signed(c.saves[a]));
  for (const k of SKILL_ORDER) values.push(signed(c.skills[k]));
  values.push(
    String(c.passives.perception),
    String(c.passives.investigation),
    String(c.passives.insight),
    c.senses.join(', '),
    c.defenses.join(', '),
    c.proficiencies.armor.join(', '),
    c.proficiencies.weapons.join(', '),
    c.proficiencies.tools.join(', '),
    c.proficiencies.languages.join(', '),
  );
  for (const row of c.attacks) values.push(renderAttack(row));
  return [...PAGE1_LABELS, ...values].join('\n');
}

const renderAttack = (a: ExpectedAttack): string =>
  [a.name, a.toHit, a.damage, a.notes].filter((part) => part !== '').join(' ');

function renderItem(item: InventoryData): string {
  return `${item.equipped ? 'P' : 'O'} ${item.name}${item.attuned ? ' (Attuned)' : ''} ${item.quantity} ${item.weight}`;
}

function renderPage2(c: CharacterData): string {
  const attuned = c.inventory.filter((i) => i.attuned).length;
  return [
    'INVENTORY',
    `ATTUNED ITEMS ${attuned} / 3`,
    `WEIGHT CARRIED ${c.carried}`,
    'COIN',
    'PP',
    'GP',
    'EP',
    'SP',
    'CP',
    String(c.currency.pp),
    String(c.currency.gp),
    String(c.currency.ep),
    String(c.currency.sp),
    String(c.currency.cp),
    'EQUIPPED NAME QTY WEIGHT',
    ...c.inventory.map(renderItem),
    ...c.page2Stray,
  ].join('\n');
}

const renderBlockHeader = (b: ExpectedBlock): string => `* ${b.name}${b.book ? ` • ${b.book}` : ''}`;

function renderPage3(c: CharacterData): string {
  const lines: string[] = [];
  for (const section of ['CLASS FEATURES', 'SPECIES TRAITS', 'FEATS', 'ACTIONS'] as const) {
    lines.push(`=== ${section} ===`);
    for (const block of c.blocks.filter((b) => b.section === section)) {
      lines.push(renderBlockHeader(block), ...block.textLines);
    }
  }
  lines.push('=== RESOURCES ===');
  for (const r of c.resources) lines.push(`${r.name} ${r.max} ${r.printedRecharge}`);
  lines.push(...c.page3Stray);
  return lines.join('\n');
}

const ORDINAL = ['CANTRIPS', '1st LEVEL', '2nd LEVEL', '3rd LEVEL', '4th LEVEL'];

const renderSpell = (s: SpellData): string =>
  [
    s.state === 'always' ? 'P' : 'O',
    s.printedName,
    s.from,
    s.saveOrAttack,
    s.castingTime,
    s.range,
    s.components,
    s.duration,
    s.book,
    s.notes,
  ]
    .filter((part) => part !== '')
    .join(' ');

function renderSpellPage(c: CharacterData): string {
  const lines: string[] = [
    'SPELLCASTING',
    'CLASS SPELLCASTING ABILITY SPELL SAVE DC SPELL ATTACK BONUS',
    [
      c.casting.map((k) => k.className).join(' / '),
      c.casting.map((k) => k.ability.toUpperCase()).join(' / '),
      c.casting.map((k) => k.saveDc).join(' / '),
      c.casting.map((k) => signed(k.attackBonus)).join(' / '),
    ].join(' '),
    'PREP NAME SOURCE SAVE/ATK TIME RANGE COMP DURATION PAGE NOTES',
  ];
  for (let level = 0; level <= 2; level++) {
    const head = c.slotHeaders.find((h) => h.level === level);
    let header = `=== ${ORDINAL[level]} ===`;
    const parts: string[] = [];
    if (head?.max) parts.push(`${head.max} Slots`);
    if (head?.pactMax) parts.push(`${head.pactMax} Pact Slots`);
    if (parts.length) header += ` ${parts.join(' + ')}`;
    lines.push(header);
    for (const spell of c.spells.filter((s) => s.level === level)) lines.push(renderSpell(spell));
  }
  return lines.join('\n');
}

const GAP_DETAIL: Record<GapCategory, string> = {
  source_missing: 'The printed line has no SRD source to check against.',
  choice_missing: 'The choice behind this line is not printed.',
  edition_ambiguous: 'The line mixes editions; which rule applies is not stated.',
  unsupported_rule: 'The SRD rule exists but the engine does not run it yet.',
  interaction_unresolved: 'How this line interacts with another is not settled.',
  source_conflict: 'Two printed lines disagree.',
};

function pageField(page: number): { path: string; kind: ObservedKind } {
  if (page === 1) return { path: 'sheet.printed_computed_and_live_state', kind: 'other' };
  if (page === 2) return { path: 'inventory.page_2.printed_evidence', kind: 'inventory' };
  return { path: `evidence.page_${page}.complete_text`, kind: 'other' };
}

function buildManifest(c: CharacterData, pages: readonly string[], pageGaps: Record<number, GapCategory>): SyntheticManifest {
  const specs: ObservedSpec[] = [
    ...pages.map((text, i) => {
      const { path, kind } = pageField(i + 1);
      const gap = pageGaps[i + 1];
      return { path, kind, page: i + 1, value: text, gap, detail: GAP_DETAIL[gap] };
    }),
    ...c.observed,
  ];
  const observed_fields: SyntheticObservedField[] = specs.map((s) => ({
    field_path: s.path,
    kind: s.kind,
    source_handle: c.handle,
    locator: `page ${s.page}`,
    value: s.value,
  }));
  const reviewed_mappings: SyntheticMapping[] = specs.map((s) => ({
    field_path: s.path,
    status: 'unresolved',
    option_id: null,
    rule_ids: [],
    source_refs: [{ source_handle: c.handle, locator: `page ${s.page}` }],
    gap_category: s.gap,
    private_detail: s.detail,
  }));
  const gaps: SyntheticGap[] = specs.map((s) => ({
    field_path: s.path,
    category: s.gap,
    private_detail: s.detail,
    source_handles: [c.handle],
    rule_ids: [],
  }));
  return deepFreeze({
    format: 'rw.private-character-acceptance/1',
    manifest_id: c.manifestId,
    source_documents: [
      {
        source_handle: c.handle,
        local_path: c.localPath,
        sha256: c.sha256,
        declared_edition: '2024',
        local_use: true,
        process_remote: false,
        export_allowed: false,
      },
    ],
    intended_ruleset: 'srd-5.2.1',
    build: null,
    observed_fields,
    reviewed_mappings,
    source_gaps: gaps.filter((g) => g.category !== 'choice_missing'),
    choice_gaps: gaps.filter((g) => g.category === 'choice_missing'),
    required_rule_ids: [],
    required_action_ids: [],
    required_resource_ids: [],
    expected_mechanical_assertions: [],
  } satisfies SyntheticManifest);
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value as Record<string, unknown>)) deepFreeze(inner);
  }
  return value;
}

/** A mutable deep copy: the constants are frozen, so a test that edits a manifest clones it first. */
export function cloneManifest(manifest: SyntheticManifest): SyntheticManifest {
  return JSON.parse(JSON.stringify(manifest)) as SyntheticManifest;
}

function expectedOf(c: CharacterData, pages: readonly string[], extra: Pick<
  SyntheticExpected,
  | 'storyPage'
  | 'unplaced'
  | 'duplicates'
  | 'linkGateBlocked'
  | 'srdProbes'
  | 'liveMismatches'
  | 'preparedClasses'
  | 'spellChoiceGaps'
  | 'gaps'
>): SyntheticExpected {
  return deepFreeze({
    manifestId: c.manifestId,
    fileName: c.localPath.slice(c.localPath.lastIndexOf('/') + 1),
    sha256: c.sha256,
    identity: { characterName: c.characterName, playerName: c.playerName },
    pages,
    totalLines: pages.reduce((sum, text) => sum + text.split('\n').length, 0),
    xp: c.xp,
    classes: c.classes,
    species: c.species,
    background: c.background,
    abilities: c.abilities,
    saveProficiencies: c.saveProficiencies,
    skills: c.skillLevels,
    hpMax: c.hpMax,
    ac: c.ac,
    speed: c.speed,
    hitDice: c.hitDice,
    senses: c.senses,
    defenses: c.defenses,
    proficiencies: c.proficiencies,
    printed: {
      abilityMods: c.abilityMods,
      saves: c.saves,
      skills: c.skills,
      passives: c.passives,
      initiative: c.initiative,
      proficiencyBonus: c.proficiencyBonus,
      ac: c.ac,
      casting: c.casting.map((k) => ({ className: k.className, saveDc: k.saveDc, attackBonus: k.attackBonus })),
    },
    attacks: c.attacks,
    blocks: c.blocks.map(({ section: _section, ...block }) => block),
    resources: c.resources,
    inventory: c.inventory,
    currency: c.currency,
    casting: c.casting.map((k) => ({ className: k.className, ability: k.ability })),
    slots: c.slotHeaders.flatMap((h) => [
      ...(h.max ? [{ level: h.level, max: h.max, pact: false }] : []),
      ...(h.pactMax ? [{ level: h.level, max: h.pactMax, pact: true }] : []),
    ]),
    spells: c.spells.map(({ ritual: _ritual, ...spell }) => spell),
    story: c.story,
    playTimeNonDefault: [],
    ...extra,
  } satisfies SyntheticExpected);
}

/** An observed field spec for a line that a page repeats. */
const line = (
  path: string,
  kind: ObservedKind,
  page: number,
  value: string,
  gap: GapCategory,
): ObservedSpec => ({ path, kind, page, value, gap, detail: GAP_DETAIL[gap] });

const block = (
  section: BlockData['section'],
  name: string,
  book: string | undefined,
  ...textLines: string[]
): BlockData => ({
  section,
  group: { 'CLASS FEATURES': 'class', 'SPECIES TRAITS': 'species', FEATS: 'feat', ACTIONS: 'other' }[section] as ExpectedBlock['group'],
  name,
  ...(book ? { book } : {}),
  textLines,
});

const item = (
  equipped: boolean,
  name: string,
  quantity: number,
  weight: string,
  attuned = false,
): InventoryData => ({ name, quantity, weight, equipped, attuned });

const spell = (
  level: number,
  state: 'always' | 'listed',
  printedName: string,
  from: string,
  saveOrAttack: string,
  castingTime: string,
  range: string,
  components: string,
  duration: string,
  book: string,
  notes = '',
): SpellData => ({
  name: printedName.replace(/ \[R\]$/, ''),
  printedName,
  ritual: printedName.endsWith('[R]'),
  level,
  from,
  state,
  saveOrAttack,
  castingTime,
  range,
  components,
  duration,
  book,
  notes,
});

const ALL_SKILLS_NONE = (): Record<SkillKey, ProficiencyLevel> =>
  Object.fromEntries(SKILL_ORDER.map((k) => [k, 'none'])) as Record<SkillKey, ProficiencyLevel>;

// ---------------------------------------------------------------------------------------------
// The martial: Hadrek Ambermoor, Dwarf Criminal, Fighter 5 (Champion)
// ---------------------------------------------------------------------------------------------

const MARTIAL_SKILL_LEVELS: Record<SkillKey, ProficiencyLevel> = {
  ...ALL_SKILLS_NONE(),
  athletics: 'proficient',
  perception: 'proficient',
  sleight_of_hand: 'proficient',
  stealth: 'proficient',
};

const MARTIAL_STORY_LINES: string[] = [
  'CHARACTER APPEARANCE',
  'GENDER Male',
  'AGE 52',
  'HEIGHT 4\'7"',
  'WEIGHT 190 lb.',
  'EYES Grey',
  'HAIR Iron-grey, braided',
  'SKIN Weathered tan   He keeps a ledger of favours in a battered pocket book.',
  'SIZE Medium',
  'Short, broad and scarred, with a nose broken twice and a braid threaded with',
  'copper rings, one for every job he walked away from. He moves like a man who',
  'has measured every doorway in advance.',
  'ALIGNMENT Neutral Good',
  'FAITH The Quiet Hearth',
  'PERSONALITY TRAITS',
  'I count the exits before I count my friends.',
  'I never haggle over a debt I owe, only over the ones owed to me.',
  'IDEALS',
  'Loyalty. A crew that eats together does not sell each other out.',
  'BONDS',
  'My sister Maren still hauls salt barges on the Greywater. I send her coin',
  'that she pretends is luck.',
  'FLAWS',
  'I cannot walk past a locked door without wondering what it hides.',
  'ALLIES & ORGANIZATIONS',
  'Captain Ilsabet Rook of the Greywater Watch, who owes me one and knows it.',
  'The Tallow Street Guild, fences and fixers, who think I still owe them.',
  'CHARACTER BACKSTORY',
  'Hadrek grew up in the salt tunnels beneath Greywater Cross, running contraband',
  'for a fence called Mother Tallow before he was old enough to shave. He was good',
  'at it: quiet, strong and loyal to the crew.',
  'When the Guild sold a run of his crew to the Watch to settle a debt, Hadrek',
  'broke out of the cells with a stolen ladle and a borrowed grudge. He has been',
  'a sellsword ever since, taking honest work when it comes and dishonest work',
  'when it pays better.',
  'ADDITIONAL NOTES',
  'Hates boats. Pays for his own ale. Sleeps with his back to a wall.',
];

const MARTIAL: CharacterData = {
  manifestId: 'pc_5e5e5e5e5e5e5e5e5e5e0a01',
  handle: 'src-synthetic-martial',
  localPath: '/synthetic-fixtures/Downloads/Hadrek-Ambermoor-Sheet.pdf',
  sha256: '229f88b3a275ba76562e722bf8b5f5302eaef80ffa8962660a7fd4994327c18c',
  characterName: 'Hadrek Ambermoor',
  playerName: 'Wren Pallister',
  classes: [{ name: 'Fighter', subclass: 'Champion', level: 5 }],
  species: 'Dwarf',
  background: 'Criminal',
  xp: '6,500',
  abilities: { str: 17, dex: 14, con: 16, int: 10, wis: 12, cha: 8 },
  abilityMods: { str: 3, dex: 2, con: 3, int: 0, wis: 1, cha: -1 },
  saveProficiencies: { str: true, dex: false, con: true, int: false, wis: false, cha: false },
  saves: { str: 6, dex: 2, con: 6, int: 0, wis: 1, cha: -1 },
  skillLevels: MARTIAL_SKILL_LEVELS,
  skills: {
    acrobatics: 2,
    animal_handling: 1,
    arcana: 0,
    athletics: 6,
    deception: -1,
    history: 0,
    insight: 1,
    intimidation: -1,
    investigation: 0,
    medicine: 1,
    nature: 0,
    perception: 4,
    performance: -1,
    persuasion: -1,
    religion: 0,
    sleight_of_hand: 5,
    stealth: 5,
    survival: 1,
  },
  passives: { perception: 14, insight: 11, investigation: 10 },
  proficiencyBonus: 3,
  // Alert adds the proficiency bonus (+3) to Dexterity's +2; the fixed formula gets +2.
  initiative: 5,
  ac: 19,
  speed: '30 ft.',
  hpMax: 54,
  hitDice: '5d10',
  senses: ['Darkvision 120 ft.'],
  defenses: ['Poison Resistance'],
  proficiencies: {
    armor: ['Light Armor', 'Medium Armor', 'Heavy Armor', 'Shields'],
    weapons: ['Simple Weapons', 'Martial Weapons'],
    tools: ['Thieves’ Tools'],
    languages: ['Common', 'Dwarvish', 'Undercommon'],
  },
  attacks: [
    { name: 'Longsword', toHit: '+6', damage: '1d8+3 Slashing', notes: 'Versatile (1d10), Sap' },
    { name: 'Javelin', toHit: '+6', damage: '1d6+3 Piercing', notes: 'Thrown (30/120), Slow' },
    { name: 'Light Crossbow', toHit: '+5', damage: '1d8+2 Piercing', notes: 'Ammunition (80/320), Loading, Two-Handed, Slow' },
    { name: 'Dagger', toHit: '+6', damage: '1d4+3 Piercing', notes: 'Finesse, Light, Thrown (20/60), Nick' },
    { name: 'Dagger', toHit: '+6', damage: '1d4+3 Piercing', notes: 'Finesse, Light, Thrown (20/60), Nick' },
    { name: 'Unarmed Strike', toHit: '+6', damage: '4 Bludgeoning', notes: '' },
  ],
  blocks: [
    block('CLASS FEATURES', 'Fighting Style', 'PHB-2024 91', 'You have adopted the Defense fighting style (see Feats).'),
    block(
      'CLASS FEATURES',
      'Second Wind',
      'PHB-2024 91',
      'As a Bonus Action, you regain Hit Points equal to 1d10 plus your Fighter level.',
      'You have 3 uses, regaining one on a Short Rest and all of them on a Long Rest.',
    ),
    block('CLASS FEATURES', 'Weapon Mastery', 'PHB-2024 91', 'You can use the mastery properties of three kinds of weapons you are proficient with.'),
    block(
      'CLASS FEATURES',
      'Action Surge',
      'PHB-2024 92',
      'On your turn you can take one additional action, except the Magic action.',
      'Once you use this feature, you must finish a Short or Long Rest to use it again.',
    ),
    block('CLASS FEATURES', 'Tactical Mind', 'PHB-2024 92', 'When you fail an ability check, you can expend a use of Second Wind to add 1d10 to the roll.'),
    block('CLASS FEATURES', 'Extra Attack', 'PHB-2024 92', 'You can attack twice, instead of once, whenever you take the Attack action on your turn.'),
    block(
      'CLASS FEATURES',
      'Tactical Shift',
      'PHB-2024 92',
      'Whenever you activate Second Wind, you can move up to half your Speed',
      'without provoking Opportunity Attacks.',
    ),
    block('CLASS FEATURES', 'Improved Critical', 'PHB-2024 94', 'Your weapon and Unarmed Strike attacks score a Critical Hit on a roll of 19 or 20.'),
    block(
      'CLASS FEATURES',
      'Remarkable Athlete',
      'PHB-2024 94',
      'You have Advantage on Initiative rolls and Strength (Athletics) checks.',
      'After you score a Critical Hit, you can move up to half your Speed',
      'without provoking Opportunity Attacks.',
    ),
    block('SPECIES TRAITS', 'Darkvision', 'PHB-2024 186', 'You have Darkvision with a range of 120 feet.'),
    block(
      'SPECIES TRAITS',
      'Dwarven Resilience',
      'PHB-2024 186',
      'You have Resistance to Poison damage and Advantage on saving throws',
      'you make to avoid or end the Poisoned condition.',
    ),
    block(
      'SPECIES TRAITS',
      'Dwarven Toughness',
      'PHB-2024 186',
      'Your Hit Point maximum increases by 1, and it increases by 1 again whenever you gain a level.',
    ),
    block(
      'SPECIES TRAITS',
      'Stonecunning',
      'PHB-2024 186',
      'As a Bonus Action you gain Tremorsense with a range of 60 feet for 10 minutes.',
      'You can use this a number of times equal to your Proficiency Bonus, regaining all on a Long Rest.',
    ),
    block(
      'FEATS',
      'Alert',
      'PHB-2024 200',
      'Initiative Proficiency: you add your Proficiency Bonus to your Initiative rolls.',
      'Initiative Swap: you can swap Initiative with a willing ally.',
    ),
    block('FEATS', 'Defense', 'PHB-2024 202', 'While you are wearing armor, you gain a +1 bonus to Armor Class.'),
    block('FEATS', 'Ability Score Improvement', 'PHB-2024 199', 'Increase one ability score of your choice by 2, or two scores by 1 each.'),
    block('ACTIONS', 'Second Wind', 'PHB-2024 91', 'Bonus Action. Regain 1d10 + 5 Hit Points.'),
    block('ACTIONS', 'Action Surge', 'PHB-2024 92', 'One additional action this turn, except the Magic action.'),
  ],
  resources: [
    { name: 'Second Wind', max: 3, recharge: 'long', printedRecharge: 'Long Rest' },
    { name: 'Action Surge', max: 1, recharge: 'short', printedRecharge: 'Short Rest' },
    { name: 'Stonecunning', max: 3, recharge: 'long', printedRecharge: 'Long Rest' },
  ],
  inventory: [
    item(true, 'Chain Mail', 1, '55 lb.'),
    item(true, 'Shield', 1, '6 lb.'),
    item(true, 'Longsword', 1, '3 lb.'),
    item(true, 'Dagger', 1, '1 lb.'),
    item(true, 'Dagger', 1, '1 lb.'),
    item(false, 'Javelin', 4, '8 lb.'),
    item(false, 'Light Crossbow', 1, '5 lb.'),
    item(false, 'Bolts', 20, '1.5 lb.'),
    item(true, 'Cloak of Elvenkind', 1, '1 lb.', true),
    item(false, 'Thieves’ Tools', 1, '1 lb.'),
    item(false, 'Backpack', 1, '5 lb.'),
    item(false, 'Bedroll', 1, '7 lb.'),
    item(false, 'Rope', 1, '5 lb.'),
    item(false, 'Rations', 5, '10 lb.'),
    item(false, 'Waterskin', 1, '5 lb.'),
    item(false, 'Tinderbox', 1, '1 lb.'),
    item(false, 'Torch', 3, '3 lb.'),
    item(false, 'Crowbar', 1, '5 lb.'),
    item(false, "Traveler's Clothes", 1, '3 lb.'),
    item(false, 'Potion of Healing', 2, '1 lb.'),
    item(false, 'Brass Locket', 1, '--'),
  ],
  currency: { cp: 12, sp: 40, ep: 0, gp: 87, pp: 1 },
  carried: '127.5 lb.',
  page2Stray: ['Spare keys are sewn into the lining of the left boot.'],
  page3Stray: [],
  casting: [],
  slotHeaders: [],
  spells: [],
  storyLines: MARTIAL_STORY_LINES,
  story: {
    personality: ['I count the exits before I count my friends.', 'I never haggle over a debt I owe, only over the ones owed to me.'],
    ideals: ['Loyalty. A crew that eats together does not sell each other out.'],
    bonds: ['My sister Maren still hauls salt barges on the Greywater. I send her coin', 'that she pretends is luck.'],
    flaws: ['I cannot walk past a locked door without wondering what it hides.'],
    appearance: [
      'GENDER Male',
      'AGE 52',
      'HEIGHT 4\'7"',
      'WEIGHT 190 lb.',
      'EYES Grey',
      'HAIR Iron-grey, braided',
      'SIZE Medium',
      'Short, broad and scarred, with a nose broken twice and a braid threaded with',
      'copper rings, one for every job he walked away from. He moves like a man who',
      'has measured every doorway in advance.',
    ],
    details: ['ALIGNMENT Neutral Good', 'FAITH The Quiet Hearth'],
    allies: [
      'Captain Ilsabet Rook of the Greywater Watch, who owes me one and knows it.',
      'The Tallow Street Guild, fences and fixers, who think I still owe them.',
    ],
    backstory: [
      'Hadrek grew up in the salt tunnels beneath Greywater Cross, running contraband',
      'for a fence called Mother Tallow before he was old enough to shave. He was good',
      'at it: quiet, strong and loyal to the crew.',
      'When the Guild sold a run of his crew to the Watch to settle a debt, Hadrek',
      'broke out of the cells with a stolen ladle and a borrowed grudge. He has been',
      'a sellsword ever since, taking honest work when it comes and dishonest work',
      'when it pays better.',
    ],
    notes: ['Hates boats. Pays for his own ale. Sleeps with his back to a wall.'],
    mixedLines: ['SKIN Weathered tan   He keeps a ledger of favours in a battered pocket book.'],
  },
  observed: [
    line('identity.character_name', 'identity', 1, 'Hadrek Ambermoor', 'source_missing'),
    line('identity.player_name', 'identity', 1, 'Wren Pallister', 'source_missing'),
    line('progression.class_level', 'progression', 1, 'Fighter 5', 'unsupported_rule'),
    line('progression.subclass', 'progression', 1, 'Champion', 'unsupported_rule'),
    line('species.name', 'species', 1, 'Dwarf', 'unsupported_rule'),
    line('background.name', 'background', 1, 'Criminal', 'unsupported_rule'),
    line('feat.alert', 'feat', 3, '* Alert • PHB-2024 200', 'unsupported_rule'),
    line('feat.defense', 'feat', 3, '* Defense • PHB-2024 202', 'choice_missing'),
    line('feature.weapon_mastery', 'feature', 3, '* Weapon Mastery • PHB-2024 91', 'choice_missing'),
    line('feature.improved_critical', 'feature', 3, '* Improved Critical • PHB-2024 94', 'unsupported_rule'),
    line('proficiency.languages', 'proficiency', 1, 'Common, Dwarvish, Undercommon', 'choice_missing'),
    line('resource.action_surge', 'resource', 3, 'Action Surge 1 Short Rest', 'unsupported_rule'),
    line('action.longsword', 'action', 1, 'Longsword +6 1d8+3 Slashing Versatile (1d10), Sap', 'unsupported_rule'),
    line('inventory.chain_mail', 'inventory', 2, 'P Chain Mail 1 55 lb.', 'source_missing'),
    line('inventory.cloak_of_elvenkind', 'inventory', 2, 'P Cloak of Elvenkind (Attuned) 1 1 lb.', 'source_missing'),
  ],
};

// ---------------------------------------------------------------------------------------------
// The caster: Corvina Ashdale, Tiefling Soldier, Warlock 3 (Fiend Patron) / Wizard 4 (Evoker)
// ---------------------------------------------------------------------------------------------

const CASTER_SKILL_LEVELS: Record<SkillKey, ProficiencyLevel> = {
  ...ALL_SKILLS_NONE(),
  arcana: 'expertise',
  athletics: 'proficient',
  deception: 'proficient',
  intimidation: 'proficient',
};

const CASTER_SPELLS: SpellData[] = [
  // Cantrips (always known, so always prepared).
  spell(0, 'always', 'Eldritch Blast', 'Warlock', '+6', '1A', '120ft', 'V/S', 'Instantaneous', 'PHB-2024 262', 'Agonizing Blast, 2 beams'),
  spell(0, 'always', 'Mage Hand', 'Warlock', '--', '1A', '30ft', 'V/S', '1 Minute', 'PHB-2024 284'),
  spell(0, 'always', 'Fire Bolt', 'Tiefling', '+6', '1A', '120ft', 'V/S', 'Instantaneous', 'PHB-2024 262', 'Fiendish Legacy'),
  spell(0, 'always', 'Thaumaturgy', 'Tiefling', '--', '1A', '30ft', 'V', '1 Minute', 'PHB-2024 321', 'Otherworldly Presence'),
  spell(0, 'always', 'Ray of Frost', 'Wizard', '+5', '1A', '60ft', 'V/S', 'Instantaneous', 'PHB-2024 307'),
  spell(0, 'always', 'Shocking Grasp', 'Wizard', '+5', '1A', 'Touch', 'V/S', 'Instantaneous', 'PHB-2024 316'),
  spell(0, 'always', 'Prestidigitation', 'Wizard', '--', '1A', '10ft', 'V/S', '1 Hour', 'PHB-2024 304'),
  spell(0, 'always', 'Minor Illusion', 'Wizard', '--', '1A', '30ft', 'S/M', '1 Minute', 'PHB-2024 288'),
  // 1st level: always prepared first, then the class lists as printed.
  spell(1, 'always', 'Burning Hands', 'Fiend Patron', 'DEX 14', '1A', 'Self(15ft)', 'V/S', 'Instantaneous', 'PHB-2024 242', 'Fiend Spells'),
  spell(1, 'always', 'Command', 'Fiend Patron', 'WIS 14', '1A', '60ft', 'V', '1 Round', 'PHB-2024 252', 'Fiend Spells'),
  spell(1, 'always', 'Hellish Rebuke', 'Tiefling', 'DEX 14', '1R', '60ft', 'V/S', 'Instantaneous', 'PHB-2024 276', 'Fiendish Legacy'),
  spell(1, 'listed', 'Burning Hands', 'Wizard', 'DEX 13', '1A', 'Self(15ft)', 'V/S', 'Instantaneous', 'PHB-2024 242'),
  spell(1, 'listed', 'Comprehend Languages [R]', 'Wizard', '--', '1A', 'Self', 'V/S/M', '1 Hour', 'PHB-2024 253'),
  spell(1, 'listed', 'Detect Magic [R]', 'Wizard', '--', '1A', 'Self(30ft)', 'V/S', '10 Minutes', 'PHB-2024 258', 'Concentration'),
  spell(1, 'listed', 'Find Familiar [R]', 'Wizard', '--', '1A', '10ft', 'V/S/M', 'Instantaneous', 'PHB-2024 266'),
  spell(1, 'listed', 'Identify [R]', 'Wizard', '--', '1A', 'Touch', 'V/S/M', 'Instantaneous', 'PHB-2024 278'),
  spell(1, 'listed', 'Mage Armor', 'Wizard', '--', '1A', 'Touch', 'V/S/M', '8 Hours', 'PHB-2024 283'),
  spell(1, 'listed', 'Magic Missile', 'Wizard', '--', '1A', '120ft', 'V/S', 'Instantaneous', 'PHB-2024 286'),
  spell(1, 'listed', 'Shield', 'Wizard', '--', '1R', 'Self', 'V/S', '1 Round', 'PHB-2024 313'),
  spell(1, 'listed', 'Sleep', 'Wizard', 'WIS 13', '1A', '90ft', 'V/S/M', '1 Minute', 'PHB-2024 318', 'Concentration'),
  spell(1, 'listed', 'Thunderwave', 'Wizard', 'CON 13', '1A', 'Self(15ft)', 'V/S', 'Instantaneous', 'PHB-2024 321'),
  spell(1, 'listed', 'Hex', 'Warlock', '--', '1BA', '90ft', 'V/S/M', '1 Hour', 'PHB-2024 277', 'Concentration'),
  // 2nd level.
  spell(2, 'always', 'Scorching Ray', 'Fiend Patron', '+6', '1A', '120ft', 'V/S', 'Instantaneous', 'PHB-2024 310', 'Fiend Spells'),
  spell(2, 'always', 'Darkness', 'Tiefling', '--', '1A', '60ft', 'V/M', '10 Minutes', 'PHB-2024 257', 'Fiendish Legacy, Concentration'),
  spell(2, 'always', 'Suggestion', 'Fiend Patron', 'WIS 14', '1A', '30ft', 'V/M', '8 Hours', 'PHB-2024 319', 'Concentration, Fiend Spells'),
  spell(2, 'listed', 'Hold Person', 'Wizard', 'WIS 13', '1A', '60ft', 'V/S/M', '1 Minute', 'PHB-2024 275', 'Concentration'),
  spell(2, 'listed', 'Invisibility', 'Wizard', '--', '1A', 'Touch', 'V/S/M', '1 Hour', 'PHB-2024 278', 'Concentration'),
  spell(2, 'listed', 'Misty Step', 'Wizard', '--', '1BA', 'Self', 'V', 'Instantaneous', 'PHB-2024 289'),
  spell(2, 'listed', 'Mirror Image', 'Wizard', '--', '1A', 'Self', 'V/S', '1 Minute', 'PHB-2024 288'),
  spell(2, 'listed', 'Scorching Ray', 'Wizard', '+5', '1A', '120ft', 'V/S', 'Instantaneous', 'PHB-2024 310'),
  spell(2, 'listed', 'Web', 'Wizard', 'DEX 13', '1A', '60ft', 'V/S/M', '1 Hour', 'PHB-2024 326', 'Concentration'),
  spell(2, 'listed', 'Shatter', 'Wizard', 'CON 13', '1A', '60ft', 'V/S/M', 'Instantaneous', 'PHB-2024 312'),
  spell(2, 'listed', 'Misty Step', 'Warlock', '--', '1BA', 'Self', 'V', 'Instantaneous', 'PHB-2024 289'),
  spell(2, 'listed', 'Ray of Enfeeblement', 'Warlock', '+6', '1A', '60ft', 'V/S', '1 Minute', 'PHB-2024 306', 'Concentration'),
];

const slug = (text: string): string =>
  text
    .toLowerCase()
    .replace(/ \[r\]$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const CASTER_STORY_LINES: string[] = [
  'CHARACTER APPEARANCE',
  'GENDER Female',
  'AGE 29',
  'HEIGHT 5\'9"',
  'WEIGHT 140 lb.',
  'EYES Amber',
  'HAIR Black, cropped',
  'SKIN Dusky red',
  'SIZE Medium',
  'Tall and angular, with small curled horns filed down to stubs and a tail she keeps',
  'tucked into her coat. Her left hand is stained with ink and old scorch marks.',
  'ALIGNMENT Chaotic Neutral',
  'FAITH None',
  'PERSONALITY TRAITS',
  'I read the fine print on everything, especially promises.',
  'I laugh when I am frightened, and I am often frightened.',
  'IDEALS',
  'Knowledge. A debt can be paid down, but only if you understand what you owe.',
  'BONDS',
  'Sergeant Pell Dunmoor pulled me out of the burning armoury at Ninth Lantern.',
  'I will not let her company be forgotten.',
  'FLAWS',
  'I hide the terms of my pact from everyone, including myself.',
  'ALLIES & ORGANIZATIONS',
  'Sergeant Pell Dunmoor, Ninth Lantern Company.',
  'The Gilded Quill Academy, whose librarians lend me books they should not.',
  'CHARACTER BACKSTORY',
  'Corvina enlisted as a camp clerk with the Ninth Lantern Company and kept the',
  'ration ledgers until the company was cut off in the Ashmere Gorge.',
  'With no one left to ask, she bargained with a fiend called Vaskeril the',
  'Ledger-Keeper for one night of fire, on terms she signed in a hurry. The',
  'company lived. Afterwards she bought her way into the Gilded Quill Academy to',
  'learn to read the contract she had signed.',
  'ADDITIONAL NOTES',
  'Keeps a copy of the pact in her spellbook, annotated in three colours of ink.',
];

const CASTER: CharacterData = {
  manifestId: 'pc_5e5e5e5e5e5e5e5e5e5e0a02',
  handle: 'src-synthetic-caster',
  localPath: '/synthetic-fixtures/Downloads/Corvina-Ashdale-Sheet.pdf',
  sha256: 'c9b7b718ffbbe2880c773be0e1a897f9562818b72241c9cd5527d73159aedc92',
  characterName: 'Corvina Ashdale',
  playerName: 'Dov Lindqvist',
  classes: [
    { name: 'Warlock', subclass: 'Fiend Patron', level: 3 },
    { name: 'Wizard', subclass: 'Evoker', level: 4 },
  ],
  species: 'Tiefling',
  background: 'Soldier',
  xp: '23,000',
  abilities: { str: 8, dex: 14, con: 14, int: 15, wis: 10, cha: 16 },
  abilityMods: { str: -1, dex: 2, con: 2, int: 2, wis: 0, cha: 3 },
  saveProficiencies: { str: false, dex: false, con: false, int: false, wis: true, cha: true },
  saves: { str: -1, dex: 2, con: 2, int: 2, wis: 3, cha: 6 },
  skillLevels: CASTER_SKILL_LEVELS,
  skills: {
    acrobatics: 2,
    animal_handling: 0,
    arcana: 8,
    athletics: 2,
    deception: 6,
    history: 2,
    insight: 0,
    intimidation: 6,
    investigation: 2,
    medicine: 0,
    nature: 2,
    perception: 0,
    performance: 3,
    persuasion: 3,
    religion: 2,
    sleight_of_hand: 2,
    stealth: 2,
    survival: 0,
  },
  passives: { perception: 10, insight: 10, investigation: 12 },
  proficiencyBonus: 3,
  initiative: 2,
  ac: 12,
  speed: '30 ft.',
  hpMax: 48,
  hitDice: '3d8 + 4d6',
  senses: ['Darkvision 60 ft.'],
  defenses: ['Fire Resistance'],
  proficiencies: {
    armor: ['Light Armor'],
    weapons: ['Simple Weapons'],
    tools: ['Dice Set'],
    languages: ['Common', 'Infernal', 'Elvish'],
  },
  attacks: [
    { name: 'Dagger', toHit: '+5', damage: '1d4+2 Piercing', notes: 'Finesse, Light, Thrown (20/60), Nick' },
    { name: 'Quarterstaff', toHit: '+2', damage: '1d6-1 Bludgeoning', notes: 'Versatile (1d8), Topple' },
    { name: 'Eldritch Blast', toHit: '+6', damage: '1d10+3 Force', notes: '2 beams, 120 ft., Agonizing Blast' },
    { name: 'Fire Bolt', toHit: '+6', damage: '2d10 Fire', notes: '120 ft.' },
    { name: 'Ray of Frost', toHit: '+5', damage: '2d8 Cold', notes: '60 ft.' },
    { name: 'Shocking Grasp', toHit: '+5', damage: '2d8 Lightning', notes: 'Touch' },
  ],
  blocks: [
    block('CLASS FEATURES', 'Pact Magic', 'PHB-2024 164', 'You have a number of Pact Magic slots, all of one level, which you regain on a Short or Long Rest.'),
    block('CLASS FEATURES', 'Eldritch Invocations', 'PHB-2024 164', 'You know two Eldritch Invocations of your choice.'),
    block('CLASS FEATURES', 'Agonizing Blast', 'PHB-2024 168', 'Choose a cantrip you know that deals damage. Add your Charisma modifier to its damage.'),
    block('CLASS FEATURES', 'Eldritch Mind', 'PHB-2024 168', 'You have Advantage on Constitution saving throws that you make to maintain Concentration.'),
    block(
      'CLASS FEATURES',
      'Magical Cunning',
      'PHB-2024 165',
      'You can perform a minute-long rite to regain expended Pact Magic slots',
      'up to half your maximum, rounded up. Once per Long Rest.',
    ),
    block('CLASS FEATURES', 'Fiend Spells', 'PHB-2024 172', 'Spells of the Fiend patron are always prepared for you.'),
    block(
      'CLASS FEATURES',
      'Dark One’s Blessing',
      'PHB-2024 172',
      'When you reduce an enemy to 0 Hit Points, you gain Temporary Hit Points',
      'equal to your Charisma modifier plus your Warlock level.',
    ),
    block('CLASS FEATURES', 'Spellcasting', 'PHB-2024 190', 'You can cast Wizard spells prepared from your spellbook, using Intelligence.'),
    block('CLASS FEATURES', 'Ritual Adept', 'PHB-2024 191', 'You can cast Wizard spells in your spellbook as Rituals.'),
    // A legacy book code on an SRD name: it gets no SRD link (the link gate).
    block(
      'CLASS FEATURES',
      'Arcane Recovery',
      'PHB-2014 115',
      'Once per day when you finish a Short Rest, you can recover expended spell slots',
      'with a combined level up to half your Wizard level.',
    ),
    block('CLASS FEATURES', 'Scholar', 'PHB-2024 191', 'Choose a skill you are proficient in; you gain Expertise in it.'),
    block('CLASS FEATURES', 'Evocation Savant', 'PHB-2024 195', 'Copying an Evocation spell into your spellbook costs half the gold and time.'),
    block('CLASS FEATURES', 'Potent Cantrip', 'PHB-2024 195', 'A creature that succeeds on a save against your cantrip still takes half damage.'),
    block('SPECIES TRAITS', 'Darkvision', 'PHB-2024 188', 'You have Darkvision with a range of 60 feet.'),
    block(
      'SPECIES TRAITS',
      'Fiendish Legacy',
      'PHB-2024 188',
      'You carry the Infernal legacy: Resistance to Fire damage, the Fire Bolt cantrip,',
      'and Hellish Rebuke and Darkness, each once per Long Rest.',
    ),
    block('SPECIES TRAITS', 'Otherworldly Presence', 'PHB-2024 188', 'You know the Thaumaturgy cantrip.'),
    block('FEATS', 'Savage Attacker', 'PHB-2024 201', 'Once per turn you can roll a weapon attack’s damage dice twice and use either roll.'),
    block('FEATS', 'Ability Score Improvement', 'PHB-2024 199', 'Increase one ability score of your choice by 2, or two scores by 1 each.'),
    block('ACTIONS', 'Magical Cunning', 'PHB-2024 165', 'One minute. Regain expended Pact Magic slots up to half your maximum.'),
  ],
  resources: [
    { name: 'Magical Cunning', max: 1, recharge: 'long', printedRecharge: 'Long Rest' },
    { name: 'Arcane Recovery', max: 1, recharge: 'long', printedRecharge: 'Long Rest' },
    { name: 'Hellish Rebuke', max: 1, recharge: 'long', printedRecharge: 'Long Rest' },
    { name: 'Darkness', max: 1, recharge: 'long', printedRecharge: 'Long Rest' },
    { name: 'Wand of Magic Missiles', max: 7, recharge: 'other', printedRecharge: 'Dawn' },
  ],
  inventory: [
    item(true, 'Quarterstaff', 1, '4 lb.'),
    item(false, 'Dagger', 1, '1 lb.'),
    item(true, 'Crystal', 1, '1 lb.'),
    item(false, 'Spellbook', 1, '3 lb.'),
    item(false, 'Backpack', 1, '5 lb.'),
    item(false, 'Bedroll', 1, '7 lb.'),
    item(false, 'Rations', 5, '10 lb.'),
    item(false, 'Waterskin', 1, '5 lb.'),
    item(false, 'Tinderbox', 1, '1 lb.'),
    item(false, 'Torch', 2, '2 lb.'),
    item(false, 'Ink Pen', 1, '--'),
    item(false, 'Parchment', 5, '--'),
    item(true, 'Robe', 1, '4 lb.'),
    item(false, 'Potion of Healing', 1, '0.5 lb.'),
    item(false, 'Wand of Magic Missiles', 1, '1 lb.'),
    item(true, 'Ring of Mind Shielding', 1, '--', true),
    item(false, 'Dice Set', 1, '--'),
  ],
  currency: { cp: 7, sp: 22, ep: 0, gp: 143, pp: 0 },
  carried: '44.5 lb.',
  page2Stray: [],
  page3Stray: ['Ask the table about the sending stone before the next session.'],
  casting: [
    { className: 'Warlock', ability: 'cha', saveDc: 14, attackBonus: 6 },
    { className: 'Wizard', ability: 'int', saveDc: 13, attackBonus: 5 },
  ],
  // Wizard 4 gives 4 first-level and 3 second-level slots; Warlock 3 gives 2 second-level pact slots.
  slotHeaders: [
    { level: 0, max: 0, pactMax: 0 },
    { level: 1, max: 4, pactMax: 0 },
    { level: 2, max: 3, pactMax: 2 },
  ],
  spells: CASTER_SPELLS,
  storyLines: CASTER_STORY_LINES,
  story: {
    personality: ['I read the fine print on everything, especially promises.', 'I laugh when I am frightened, and I am often frightened.'],
    ideals: ['Knowledge. A debt can be paid down, but only if you understand what you owe.'],
    bonds: ['Sergeant Pell Dunmoor pulled me out of the burning armoury at Ninth Lantern.', 'I will not let her company be forgotten.'],
    flaws: ['I hide the terms of my pact from everyone, including myself.'],
    appearance: [
      'GENDER Female',
      'AGE 29',
      'HEIGHT 5\'9"',
      'WEIGHT 140 lb.',
      'EYES Amber',
      'HAIR Black, cropped',
      'SKIN Dusky red',
      'SIZE Medium',
      'Tall and angular, with small curled horns filed down to stubs and a tail she keeps',
      'tucked into her coat. Her left hand is stained with ink and old scorch marks.',
    ],
    details: ['ALIGNMENT Chaotic Neutral', 'FAITH None'],
    allies: ['Sergeant Pell Dunmoor, Ninth Lantern Company.', 'The Gilded Quill Academy, whose librarians lend me books they should not.'],
    backstory: [
      'Corvina enlisted as a camp clerk with the Ninth Lantern Company and kept the',
      'ration ledgers until the company was cut off in the Ashmere Gorge.',
      'With no one left to ask, she bargained with a fiend called Vaskeril the',
      'Ledger-Keeper for one night of fire, on terms she signed in a hurry. The',
      'company lived. Afterwards she bought her way into the Gilded Quill Academy to',
      'learn to read the contract she had signed.',
    ],
    notes: ['Keeps a copy of the pact in her spellbook, annotated in three colours of ink.'],
    mixedLines: [],
  },
  observed: [
    line('identity.character_name', 'identity', 1, 'Corvina Ashdale', 'source_missing'),
    line('identity.player_name', 'identity', 1, 'Dov Lindqvist', 'source_missing'),
    line('progression.class_level', 'progression', 1, 'Warlock 3 / Wizard 4', 'unsupported_rule'),
    line('progression.subclass', 'progression', 1, 'Fiend Patron / Evoker', 'unsupported_rule'),
    line('species.name', 'species', 1, 'Tiefling', 'unsupported_rule'),
    line('background.name', 'background', 1, 'Soldier', 'unsupported_rule'),
    line('feat.savage_attacker', 'feat', 3, '* Savage Attacker • PHB-2024 201', 'unsupported_rule'),
    line('feature.eldritch_invocations', 'feature', 3, '* Eldritch Invocations • PHB-2024 164', 'choice_missing'),
    line('feature.scholar', 'feature', 3, '* Scholar • PHB-2024 191', 'choice_missing'),
    line('feature.arcane_recovery', 'feature', 3, '* Arcane Recovery • PHB-2014 115', 'edition_ambiguous'),
    // On purpose: this line is on no page, so the importer's cross-check counts it as not found.
    line('feature.pact_of_the_blade', 'feature', 3, '* Pact of the Blade • PHB-2024 168', 'choice_missing'),
    line('resource.wand_of_magic_missiles', 'resource', 3, 'Wand of Magic Missiles 7 Dawn', 'source_missing'),
    line('inventory.ring_of_mind_shielding', 'inventory', 2, 'P Ring of Mind Shielding (Attuned) 1 --', 'source_missing'),
    ...CASTER_SPELLS.map((s) =>
      line(
        `spell.${s.level}.${slug(s.from)}.${slug(s.name)}`,
        'spell',
        4,
        renderSpell(s),
        s.state === 'listed' ? 'choice_missing' : 'unsupported_rule',
      ),
    ),
  ],
};

// ---------------------------------------------------------------------------------------------
// Pages, manifests and expectations
// ---------------------------------------------------------------------------------------------

const MARTIAL_PAGES: readonly string[] = [
  renderPage1(MARTIAL),
  renderPage2(MARTIAL),
  renderPage3(MARTIAL),
  MARTIAL_STORY_LINES.join('\n'),
];
const CASTER_PAGES: readonly string[] = [
  renderPage1(CASTER),
  renderPage2(CASTER),
  renderPage3(CASTER),
  renderSpellPage(CASTER),
  CASTER_STORY_LINES.join('\n'),
];

/** The single-class martial: four pages, no spells. */
export const SYNTHETIC_MARTIAL_MANIFEST: SyntheticManifest = buildManifest(MARTIAL, MARTIAL_PAGES, {
  1: 'source_missing',
  2: 'source_missing',
  3: 'unsupported_rule',
  4: 'source_missing',
});

/** The multiclass caster: five pages, two casting classes, pact slots, three names printed from two sources. */
export const SYNTHETIC_CASTER_MANIFEST: SyntheticManifest = buildManifest(CASTER, CASTER_PAGES, {
  1: 'source_missing',
  2: 'source_missing',
  3: 'edition_ambiguous',
  4: 'source_missing',
  5: 'source_missing',
});

const pageLine = (pages: readonly string[], page: number, text: string): { page: number; line: number; text: string } => ({
  page,
  line: pages[page - 1].split('\n').indexOf(text) + 1,
  text,
});

export const SYNTHETIC_MARTIAL_EXPECTED: SyntheticExpected = expectedOf(MARTIAL, MARTIAL_PAGES, {
  storyPage: 4,
  unplaced: [pageLine(MARTIAL_PAGES, 2, 'Spare keys are sewn into the lining of the left boot.')],
  duplicates: [
    { list: 'blocks', name: 'Second Wind', count: 2 },
    { list: 'blocks', name: 'Action Surge', count: 2 },
    { list: 'inventory', name: 'Dagger', count: 2 },
    { list: 'attacks', name: 'Dagger', count: 2 },
  ],
  linkGateBlocked: [],
  preparedClasses: [],
  spellChoiceGaps: [],
  srdProbes: [
    { category: 'class', name: 'Fighter', linked: true },
    { category: 'subclass', name: 'Champion', linked: true },
    { category: 'species', name: 'Dwarf', linked: true },
    { category: 'background', name: 'Criminal', linked: true },
    { category: 'feat', name: 'Alert', linked: true },
    { category: 'feat', name: 'Defense', linked: true },
    { category: 'feat', name: 'Ability Score Improvement', linked: true },
    { category: 'class', name: 'Second Wind', linked: true },
    { category: 'class', name: 'Action Surge', linked: true },
    { category: 'class', name: 'Tactical Mind', linked: true },
    { category: 'class', name: 'Extra Attack', linked: false },
    { category: 'class', name: 'Weapon Mastery', linked: false },
    { category: 'subclass', name: 'Improved Critical', linked: true },
    { category: 'subclass', name: 'Remarkable Athlete', linked: true },
    { category: 'species', name: 'Dwarven Toughness', linked: true },
    { category: 'species', name: 'Darkvision', linked: false },
    { category: 'equipment', name: 'Chain Mail', linked: true },
    { category: 'equipment', name: 'Shield', linked: true },
    { category: 'equipment', name: 'Longsword', linked: true },
    { category: 'equipment', name: 'Dagger', linked: true },
    { category: 'equipment', name: 'Backpack', linked: true },
    { category: 'equipment', name: 'Rope', linked: true },
    { category: 'equipment', name: 'Bolts', linked: true },
    { category: 'equipment', name: 'Thieves’ Tools', linked: true },
    { category: 'equipment', name: 'Potion of Healing', linked: true },
    { category: 'equipment', name: "Traveler's Clothes", linked: false },
    { category: 'equipment', name: 'Brass Locket', linked: false },
    { category: 'magic_item', name: 'Cloak of Elvenkind', linked: true },
  ],
  liveMismatches: [{ check: 'initiative', printed: 5, computed: 2 }],
  gaps: { sourceGaps: 16, choiceGaps: 3, observedFields: 19, observedNotFound: 0, preparedIssues: 0, manifestGapIssues: 19 },
});

export const SYNTHETIC_CASTER_EXPECTED: SyntheticExpected = expectedOf(CASTER, CASTER_PAGES, {
  storyPage: 5,
  unplaced: [pageLine(CASTER_PAGES, 3, 'Ask the table about the sending stone before the next session.')],
  duplicates: [
    { list: 'spells', name: 'Burning Hands', count: 2 },
    { list: 'spells', name: 'Scorching Ray', count: 2 },
    { list: 'spells', name: 'Misty Step', count: 2 },
    { list: 'blocks', name: 'Magical Cunning', count: 2 },
  ],
  linkGateBlocked: ['Arcane Recovery'],
  preparedClasses: ['Warlock', 'Wizard'],
  spellChoiceGaps: [
    { className: 'Warlock', count: 3 },
    { className: 'Wizard', count: 17 },
  ],
  srdProbes: [
    { category: 'class', name: 'Warlock', linked: true },
    { category: 'class', name: 'Wizard', linked: true },
    { category: 'subclass', name: 'Fiend Patron', linked: true },
    { category: 'subclass', name: 'Evoker', linked: true },
    { category: 'species', name: 'Tiefling', linked: true },
    { category: 'background', name: 'Soldier', linked: true },
    { category: 'feat', name: 'Savage Attacker', linked: true },
    { category: 'feat', name: 'Ability Score Improvement', linked: true },
    { category: 'class', name: 'Pact Magic', linked: true },
    { category: 'class', name: 'Eldritch Invocations', linked: true },
    { category: 'class', name: 'Agonizing Blast', linked: true },
    { category: 'class', name: 'Magical Cunning', linked: true },
    { category: 'class', name: 'Spellcasting', linked: false },
    { category: 'class', name: 'Arcane Recovery', linked: true },
    { category: 'class', name: 'Scholar', linked: true },
    { category: 'subclass', name: 'Dark One’s Blessing', linked: true },
    { category: 'subclass', name: 'Evocation Savant', linked: true },
    { category: 'species', name: 'Fiendish Legacy', linked: false },
    { category: 'spell', name: 'Detect Magic [R]', linked: true },
    { category: 'spell', name: 'Burning Hands', linked: true },
    { category: 'spell', name: 'Eldritch Blast', linked: true },
    { category: 'equipment', name: 'Quarterstaff', linked: true },
    { category: 'equipment', name: 'Robe', linked: true },
    { category: 'equipment', name: 'Spellbook', linked: false },
    { category: 'magic_item', name: 'Wand of Magic Missiles', linked: true },
    { category: 'magic_item', name: 'Ring of Mind Shielding', linked: true },
  ],
  liveMismatches: [],
  gaps: { sourceGaps: 29, choiceGaps: 23, observedFields: 52, observedNotFound: 1, preparedIssues: 2, manifestGapIssues: 32 },
});

/** Both characters, martial first. */
export const SYNTHETIC_MANIFESTS: readonly SyntheticManifest[] = [SYNTHETIC_MARTIAL_MANIFEST, SYNTHETIC_CASTER_MANIFEST];
