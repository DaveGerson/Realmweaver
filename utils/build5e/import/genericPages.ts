/**
 * utils/build5e/import/genericPages.ts — multi-page section parser for non-D&D Beyond 5.5e PDFs.
 *
 * Reads features/traits/feats/actions/resources, inventory/currency, spellcasting/slots/spells,
 * and story fields across all pages of a generic 5.5e sheet (`layout === 'generic'`), claiming
 * every placed line in its page's `Ledger`. Pure.
 */
import type { StoryProfile } from '../../../types/index';
import type {
  Ability,
  CastingLine,
  ClassLevelLine,
  InventoryLine,
  PrintedTotals,
  ResourceLine,
  SlotLine,
  SpellLine,
  TextLine,
} from '../../../types/MechanicalBuild';
import { STORY_FIELD_LIMITS } from '../../storyProfile';
import { lineId, sourceOf, type Ledger } from './accounting';
import { FEATURE_LINK_CATEGORIES, LINK_CATEGORIES, linkRef } from './link';
import { splitItemRows, splitLines, type Coin, type PageText } from './pages';
import type { Page1Result } from './page1';

type Group = TextLine['group'];
type Currency = Record<Coin, number>;
type StoryField = 'personality' | 'ideals' | 'bonds' | 'flaws' | 'appearance' | 'allies' | 'backstory' | 'notes' | 'details';

export interface GenericPagesResult {
  classes: ClassLevelLine[];
  proficiencies: Page1Result['proficiencies'];
  features: TextLine[];
  resources: ResourceLine[];
  inventory: InventoryLine[];
  currency: Currency;
  casting: CastingLine[];
  printedCasting: PrintedTotals['casting'];
  slots: SlotLine[];
  spells: SpellLine[];
  story: StoryProfile;
  storyFlags: string[];
}

type SectionKind =
  | { kind: 'ignore' }
  | { kind: 'languages' }
  | { kind: 'features'; group: Group }
  | { kind: 'resources' }
  | { kind: 'inventory' }
  | { kind: 'coins' }
  | { kind: 'spells'; level?: number }
  | { kind: 'story'; field: StoryField };

const DEFAULT_CASTING_ABILITY: Readonly<Record<string, Ability>> = {
  artificer: 'int', bard: 'cha', cleric: 'wis', druid: 'wis',
  paladin: 'cha', ranger: 'wis', sorcerer: 'cha', warlock: 'cha', wizard: 'int',
};

const ABILITY_MAP: Readonly<Record<string, Ability>> = {
  str: 'str', strength: 'str', dex: 'dex', dexterity: 'dex', con: 'con', constitution: 'con',
  int: 'int', intelligence: 'int', wis: 'wis', wisdom: 'wis', cha: 'cha', charisma: 'cha',
};

const normHeading = (raw: string): string =>
  raw.trim().replace(/^===+\s*|\s*===+$/g, '').replace(/^#+\s*/, '').replace(/^\*\*|\*\*$/g, '').replace(/:$/, '').replace(/\s+/g, ' ').toUpperCase();

const isBlank = (line: string): boolean => line.trim() === '';
const isRuleOrPage = (line: string): boolean =>
  /^[-=_*]{3,}$/.test(line.trim()) || /^page\s+\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(line.trim());

const SPELL_TABLE_FURNITURE = new Set([
  'LEVEL NAME CASTING TIME RANGE C, R, M NOTES', 'LEVEL NAME CASTING TIME RANGE C R M NOTES',
  'PREP SPELL NAME SOURCE SAVE/ATK TIME RANGE COMP DURATION NOTES',
  'NAME QTY WEIGHT', 'NAME QTY WEIGHT NAME QTY WEIGHT', 'ATTUNED MAGIC ITEMS QTY WEIGHT',
  'WEIGHT CARRIED', 'ENCUMBERED', 'PUSH/DRAG/LIFT', 'SPELLCASTING', 'EXPENDED', 'TOTAL',
]);

const SECTION_EXACT: Readonly<Record<string, SectionKind>> = {
  'CLASS FEATURES': { kind: 'features', group: 'class' },
  'SPECIES TRAITS': { kind: 'features', group: 'species' },
  'RACIAL TRAITS': { kind: 'features', group: 'species' },
  'BACKGROUND FEATURES': { kind: 'features', group: 'background' },
  'BACKGROUND TRAITS': { kind: 'features', group: 'background' },
  FEATS: { kind: 'features', group: 'feat' },
  FEATURES: { kind: 'features', group: 'other' },
  'FEATURES & TRAITS': { kind: 'features', group: 'other' },
  'ADDITIONAL FEATURES & TRAITS': { kind: 'features', group: 'other' },
  TRAITS: { kind: 'features', group: 'other' },
  ACTIONS: { kind: 'features', group: 'other' },
  'BONUS ACTIONS': { kind: 'features', group: 'other' },
  REACTIONS: { kind: 'features', group: 'other' },
  SPECIAL: { kind: 'features', group: 'other' },
  'LEGENDARY ACTIONS': { kind: 'features', group: 'other' },
  RESOURCES: { kind: 'resources' },
  EQUIPMENT: { kind: 'inventory' }, INVENTORY: { kind: 'inventory' }, GEAR: { kind: 'inventory' },
  POSSESSIONS: { kind: 'inventory' }, TREASURE: { kind: 'inventory' }, 'ADDITIONAL EQUIPMENT': { kind: 'inventory' },
  'MAGIC ITEM ATTUNEMENT': { kind: 'inventory' }, 'ATTUNED MAGIC ITEMS': { kind: 'inventory' },
  COINS: { kind: 'coins' }, CURRENCY: { kind: 'coins' },
  SPELLCASTING: { kind: 'spells' }, SPELLS: { kind: 'spells' }, 'CANTRIPS & PREPARED SPELLS': { kind: 'spells' },
  'KNOWN SPELLS': { kind: 'spells' }, 'PREPARED SPELLS': { kind: 'spells' }, 'SPELL SLOTS': { kind: 'spells' },
  CANTRIPS: { kind: 'spells', level: 0 }, '0TH LEVEL': { kind: 'spells', level: 0 }, '0 LEVEL': { kind: 'spells', level: 0 },
  APPEARANCE: { kind: 'story', field: 'appearance' }, 'CHARACTER APPEARANCE': { kind: 'story', field: 'appearance' },
  PERSONALITY: { kind: 'story', field: 'personality' }, 'PERSONALITY TRAITS': { kind: 'story', field: 'personality' },
  IDEALS: { kind: 'story', field: 'ideals' }, BONDS: { kind: 'story', field: 'bonds' }, FLAWS: { kind: 'story', field: 'flaws' },
  ALLIES: { kind: 'story', field: 'allies' }, 'ALLIES & ORGANIZATIONS': { kind: 'story', field: 'allies' },
  BACKSTORY: { kind: 'story', field: 'backstory' }, 'CHARACTER BACKSTORY': { kind: 'story', field: 'backstory' },
  'BACKSTORY & PERSONALITY': { kind: 'story', field: 'backstory' },
  'ADDITIONAL NOTES': { kind: 'story', field: 'notes' }, NOTES: { kind: 'story', field: 'notes' },
  ALIGNMENT: { kind: 'story', field: 'details' }, FAITH: { kind: 'story', field: 'details' },
  LANGUAGES: { kind: 'languages' },
  'ABILITY SCORES': { kind: 'ignore' }, ABILITIES: { kind: 'ignore' }, 'SAVING THROWS': { kind: 'ignore' },
  SAVES: { kind: 'ignore' }, SKILLS: { kind: 'ignore' }, 'ARMOR TRAINING': { kind: 'ignore' },
  'ARMOR PROFICIENCIES': { kind: 'ignore' }, 'WEAPON PROFICIENCIES': { kind: 'ignore' },
  'TOOL PROFICIENCIES': { kind: 'ignore' }, ATTACKS: { kind: 'ignore' },
  'ATTACKS & SPELLCASTING': { kind: 'ignore' }, 'WEAPONS & DAMAGE CANTRIPS': { kind: 'ignore' },
};

const LEVEL_HEADING_RE = /^(?:LEVEL\s+(\d)(?:\s+SPELLS)?|(\d)(?:ST|ND|RD|TH)(?:\s+LEVEL)?(?:\s+SPELLS)?|(\d)\s+LEVEL(?:\s+SPELLS)?)$/;

function classifySection(raw: string): SectionKind | null {
  const h = normHeading(raw);
  if (Object.hasOwn(SECTION_EXACT, h)) return SECTION_EXACT[h];
  if (/^.+ FEATURES$/.test(h) && !/^(?:BACKGROUND|ADDITIONAL)/.test(h)) return { kind: 'features', group: 'class' };
  if (/SPECIES TRAITS$/.test(h)) return { kind: 'features', group: 'species' };
  const lvl = LEVEL_HEADING_RE.exec(h);
  return lvl ? { kind: 'spells', level: Number(lvl[1] ?? lvl[2] ?? lvl[3]) } : null;
}

const parseRecharge = (restText: string): ResourceLine['recharge'] =>
  /short|\bsr\b/i.test(restText) ? 'short' : /long|\blr\b/i.test(restText) ? 'long' : 'other';

function extractInlineResource(nameRaw: string, page: number, line: number): { cleanName: string; resource?: ResourceLine } {
  const m = /^(.+?)\s*\(\s*(\d+)\s*\/\s*(Short Rest|Long Rest|SR|LR|Day|Dawn|Rest)\s*\)$/i.exec(nameRaw.trim());
  if (!m) return { cleanName: nameRaw.trim() };
  const cleanName = m[1].trim();
  const recharge = parseRecharge(m[3]);
  return { cleanName, resource: { id: lineId('resource', page, line), source: sourceOf(page, line), name: cleanName, max: Number(m[2]), recharge, note: recharge === 'other' ? m[3].trim() : '' } };
}

function makeFeature(page: number, line: number, name: string, group: Group, text: string, book?: string): TextLine {
  const out: TextLine = { id: lineId('feature', page, line), source: sourceOf(page, line), name, group, text };
  if (book) out.book = book;
  const ref = linkRef(book, name, FEATURE_LINK_CATEGORIES[group]);
  if (ref !== undefined) out.ref = ref;
  return out;
}

function makeSpell(page: number, line: number, ordinal: number, fields: Omit<SpellLine, 'id' | 'source' | 'ref'>): SpellLine {
  const cleanName = fields.name.replace(/\s*\[R\]$/i, '').trim();
  const isRitual = cleanName !== fields.name.trim() && !fields.castingTime.includes('+');
  const notes = !isRitual ? fields.notes : fields.notes === '' ? 'Ritual' : `Ritual, ${fields.notes}`;
  const out: SpellLine = { id: lineId('spell', page, line, ordinal), source: sourceOf(page, line), ...fields, name: cleanName, notes };
  const ref = linkRef(fields.book, cleanName, LINK_CATEGORIES.spells);
  if (ref !== undefined) out.ref = ref;
  return out;
}

function parseSpellStateAndName(raw: string, level: number): { name: string; state: SpellLine['state'] } {
  if (/^(?:O\s+|\[ \]\s+)/i.test(raw) || /\(Unprepared\)$/i.test(raw)) {
    return { state: 'listed', name: raw.replace(/^(?:O\s+|\[ \]\s+)/i, '').replace(/\s*\(Unprepared\)$/i, '').trim() };
  }
  if (/\(Always Prepared\)$/i.test(raw)) {
    return { state: 'always', name: raw.replace(/\s*\(Always Prepared\)$/i, '').trim() };
  }
  return {
    state: level === 0 ? 'always' : 'prepared',
    name: raw.replace(/^(?:[P*•-]\s+|\[[Px]\]\s+)/i, '').replace(/\s*\(Prepared\)$/i, '').trim(),
  };
}

function makeInventoryItem(page: number, line: number, ordinal: number, nameRaw: string, quantity: number, weight: string): InventoryLine {
  let name = nameRaw.trim();
  const attuned = /\s*(?:\(Attuned\)|\[attuned\])\s*$/i.test(name);
  if (attuned) name = name.replace(/\s*(?:\(Attuned\)|\[attuned\])\s*$/i, '').trim();
  const equipped = /\s*(?:\(Equipped\)|\[equipped\])\s*$/i.test(name);
  if (equipped) name = name.replace(/\s*(?:\(Equipped\)|\[equipped\])\s*$/i, '').trim();
  const out: InventoryLine = { id: lineId('item', page, line, ordinal), source: sourceOf(page, line), name, quantity, weight, equipped, attuned, storyItem: false };
  const ref = linkRef(undefined, name, LINK_CATEGORIES.inventory);
  if (ref !== undefined) out.ref = ref;
  return out;
}

function parseCurrencyLine(raw: string, currency: Currency): boolean {
  let matched = false;
  for (const m of raw.matchAll(/\b(CP|SP|EP|GP|PP)\s*:?\s*(\d+(?:,\d{3})*)\b/gi)) {
    currency[m[1].toLowerCase() as Coin] = Number(m[2].replace(/,/g, ''));
    matched = true;
  }
  for (const m of raw.matchAll(/\b(\d+(?:,\d{3})*)\s*(cp|sp|ep|gp|pp)\b/gi)) {
    currency[m[2].toLowerCase() as Coin] = Number(m[1].replace(/,/g, ''));
    matched = true;
  }
  return matched;
}

function parseGenericItemLine(raw: string, page: number, line: number): InventoryLine[] | null {
  const clean = raw.replace(/^[-•*]\s+/, '').trim();
  if (!clean) return null;
  const ddbRows = splitItemRows(clean);
  if (ddbRows) return ddbRows.map((row, k) => makeInventoryItem(page, line, k + 1, row.name, row.quantity, row.weight));

  const prefixQty = /^(\d+)x?\s+(.+?)(?:\s*\((\d[\d.,]*\s*lb\.?)\))?$/i.exec(clean);
  if (prefixQty) return [makeInventoryItem(page, line, 1, prefixQty[2], Number(prefixQty[1]), prefixQty[3] ?? '--')];

  const suffixQty = /^(.+?)\s+(?:x(\d+)|\(\s*x(\d+)(?:,\s*(\d[\d.,]*\s*lb\.?))?\s*\))$/i.exec(clean);
  if (suffixQty) return [makeInventoryItem(page, line, 1, suffixQty[1], Number(suffixQty[2] ?? suffixQty[3]), suffixQty[4] ?? '--')];

  const weightParen = /^(.+?)\s*\((\d[\d.,]*\s*lb\.?)\)$/i.exec(clean);
  if (weightParen) return [makeInventoryItem(page, line, 1, weightParen[1], 1, weightParen[2])];

  if (clean.includes(',') && !/\b(?:Crossbow,\s*(?:Hand|Heavy|Light)|Rope,\s*Hempen|Lantern,\s*Hooded)\b/i.test(clean)) {
    const parts = clean.split(/,\s*/).map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) return parts.map((part, k) => makeInventoryItem(page, line, k + 1, part, 1, '--'));
  }
  return [makeInventoryItem(page, line, 1, clean, 1, '--')];
}

interface PagesState {
  classes: ClassLevelLine[];
  proficiencies: Page1Result['proficiencies'];
  features: TextLine[];
  resources: ResourceLine[];
  inventory: InventoryLine[];
  currency: Currency;
  casting: CastingLine[];
  printedCasting: PrintedTotals['casting'];
  slots: SlotLine[];
  spells: SpellLine[];
  storyBuckets: Record<StoryField, string[]>;
  pendingCastingClass: string | null;
  pendingCastingAbility: Ability | null;
  pendingSaveDc: number | null;
  pendingAttackBonus: number | null;
  pendingCoin: Coin | null;
  pendingSlotLevel: number | null;
  spellLabel: string | null;
  current: SectionKind | null;
  spellLevel: number | null;
  openFeature: TextLine | null;
  storyLabel: StoryField | null;
}

const defaultCasterName = (s: PagesState): string =>
  s.classes.find((c) => DEFAULT_CASTING_ABILITY[c.name.toLowerCase()] !== undefined)?.name ?? s.classes[0]?.name ?? '';

function flushCasting(s: PagesState, page: number, line: number): void {
  if (s.pendingCastingAbility === null) return;
  const className = s.pendingCastingClass ?? (defaultCasterName(s) || 'Spellcasting');
  if (!s.casting.some((c) => c.className.toLowerCase() === className.toLowerCase())) {
    s.casting.push({ id: lineId('casting', page, line, s.casting.length + 1), source: sourceOf(page, line), className, ability: s.pendingCastingAbility });
    s.printedCasting.push({
      className,
      ...(s.pendingSaveDc !== null ? { saveDc: s.pendingSaveDc } : {}),
      ...(s.pendingAttackBonus !== null ? { attackBonus: s.pendingAttackBonus } : {}),
    });
  }
  s.pendingCastingClass = null;
  s.pendingCastingAbility = null;
  s.pendingSaveDc = null;
  s.pendingAttackBonus = null;
}

const STORY_KV_MAP: Readonly<Record<string, StoryField>> = {
  'personality traits': 'personality', personality: 'personality',
  ideals: 'ideals', bonds: 'bonds', flaws: 'flaws',
  appearance: 'appearance', allies: 'allies', 'allies & organizations': 'allies',
  backstory: 'backstory', 'additional notes': 'notes', notes: 'notes',
  alignment: 'details', faith: 'details',
  age: 'appearance', height: 'appearance', weight: 'appearance', eyes: 'appearance',
  hair: 'appearance', skin: 'appearance', gender: 'appearance', size: 'appearance',
};

const STORY_KV_RE = /^(Personality Traits|Ideals|Bonds|Flaws|Appearance|Allies(?: & Organizations)?|Backstory|Additional Notes|Notes|Alignment|Faith|Age|Height|Weight|Eyes|Hair|Skin|Gender|Size):\s*(.+)$/i;

function tryStoryKv(s: PagesState, raw: string, ledger: Ledger, line: number): boolean {
  const m = STORY_KV_RE.exec(raw);
  if (!m) return false;
  s.openFeature = null;
  const k = m[1].toLowerCase();
  const field = STORY_KV_MAP[k] ?? 'notes';
  const text = /^(?:age|height|weight|eyes|hair|skin|gender|size)$/i.test(k) ? `${m[1].toUpperCase()} ${m[2].trim()}` : m[2].trim();
  if (text !== '') s.storyBuckets[field].push(text);
  ledger.claim(line, 'story');
  return true;
}

const SPELL_META_HEADINGS = new Set([
  'SPELLCASTING ABILITY',
  'SPELLCASTING MODIFIER',
  'SPELL SAVE DC',
  'SPELL ATTACK BONUS',
]);

function applyInlineCastPart(s: PagesState, part: string): void {
  const trimmed = part.trim();
  const ab = ABILITY_MAP[trimmed.toLowerCase()];
  if (ab) { s.pendingCastingAbility = ab; return; }
  const dcM = /^(?:Save\s+)?DC\s+(\d+)$/i.exec(trimmed);
  if (dcM) { s.pendingSaveDc = Number(dcM[1]); return; }
  const atkM = /^(?:Attack(?:\s+Bonus)?\s+)?([+-]\d+)$/i.exec(trimmed);
  if (atkM) { s.pendingAttackBonus = Number(atkM[1]); return; }
  if (!s.pendingCastingClass && /^[A-Za-z][A-Za-z ]+$/.test(trimmed)) s.pendingCastingClass = trimmed;
}

function tryInlineCasting(s: PagesState, raw: string, ledger: Ledger, page: number, line: number): boolean {
  const castInline = /^(?:([A-Za-z][A-Za-z ]+?)\s+)?Spellcasting(?:\s*\(([^)]+)\)|\s*:\s*(.+))$/i.exec(raw);
  if (!castInline) return false;
  s.openFeature = null;
  s.current = { kind: 'spells' };
  if (castInline[1]) s.pendingCastingClass = castInline[1].trim();
  for (const part of (castInline[2] ?? castInline[3] ?? '').trim().split(/,\s*/)) applyInlineCastPart(s, part);
  flushCasting(s, page, line);
  ledger.claim(line, 'build');
  return true;
}

function trySpellKvLine(s: PagesState, raw: string, ledger: Ledger, page: number, line: number): boolean {
  const spellKv = /^(Spellcasting Class|Spellcasting Ability|Spellcasting Modifier|Spell Save DC|Spell Attack Bonus):\s*(.+)$/i.exec(raw);
  if (!spellKv) return false;
  s.current = { kind: 'spells' };
  const k = spellKv[1].toLowerCase();
  const v = spellKv[2].trim();
  if (k.includes('class')) s.pendingCastingClass = v;
  else if (k.includes('ability')) s.pendingCastingAbility = ABILITY_MAP[v.toLowerCase()] ?? s.pendingCastingAbility;
  else if (k.includes('dc')) s.pendingSaveDc = Number(/\d+/.exec(v)?.[0] ?? 0) || s.pendingSaveDc;
  else if (k.includes('attack')) s.pendingAttackBonus = Number(/([+-]?\d+)/.exec(v)?.[1] ?? 0);
  if (s.pendingCastingAbility !== null && (s.pendingSaveDc !== null || s.pendingAttackBonus !== null)) flushCasting(s, page, line);
  ledger.claim(line, 'build');
  return true;
}

function trySpellHeaderLine(s: PagesState, raw: string, headingUpper: string, ledger: Ledger, page: number, line: number): boolean {
  if (tryInlineCasting(s, raw, ledger, page, line) || trySpellKvLine(s, raw, ledger, page, line)) return true;
  if (SPELL_META_HEADINGS.has(headingUpper)) {
    s.current = { kind: 'spells' };
    s.spellLabel = headingUpper;
    ledger.claim(line, 'boilerplate');
    return true;
  }
  return tryPendingSpellLabel(s, raw, ledger, page, line);
}

function tryPendingSpellLabel(s: PagesState, raw: string, ledger: Ledger, page: number, line: number): boolean {
  if (s.spellLabel === null) return false;
  const lbl = s.spellLabel;
  s.spellLabel = null;
  if (lbl === 'SPELLCASTING ABILITY' && ABILITY_MAP[raw.toLowerCase()]) { s.pendingCastingAbility = ABILITY_MAP[raw.toLowerCase()]; ledger.claim(line, 'build'); return true; }
  if (lbl === 'SPELLCASTING MODIFIER' && /^[+-]\d+$/.test(raw)) { ledger.claim(line, 'boilerplate'); return true; }
  if (lbl === 'SPELL SAVE DC' && /^\d+$/.test(raw)) { s.pendingSaveDc = Number(raw); ledger.claim(line, 'build'); return true; }
  if (lbl === 'SPELL ATTACK BONUS' && /^[+-]\d+$/.test(raw)) { s.pendingAttackBonus = Number(raw); flushCasting(s, page, line); ledger.claim(line, 'build'); return true; }
  return false;
}

function tryInlineSlotsOrSpellList(s: PagesState, raw: string, ledger: Ledger, page: number, line: number): boolean {
  if (/^(?:Spell\s+Slots|Pact\s+Slots)\s*:/i.test(raw)) {
    s.current = { kind: 'spells' };
    const isPact = /^Pact\s+Slots/i.test(raw);
    let ordinal = 0;
    for (const m of raw.matchAll(/(\d)(?:st|nd|rd|th)?(?:\s+Level)?\s*[:(]?\s*(\d+)\s*(?:slots?)?\)?/gi)) {
      ordinal++;
      s.slots.push({ id: lineId('slot', page, line, ordinal), source: sourceOf(page, line), level: Number(m[1]), max: Number(m[2]), pact: isPact });
    }
    if (ordinal === 0 && isPact) {
      const pm = /(\d+)\s*\((\d)(?:st|nd|rd|th)\s+level\)/i.exec(raw);
      if (pm) s.slots.push({ id: lineId('slot', page, line, 1), source: sourceOf(page, line), level: Number(pm[2]), max: Number(pm[1]), pact: true });
    }
    ledger.claim(line, 'build');
    return true;
  }

  const inlineSpells = /^(Cantrips(?:\s*\([^)]*\))?|(\d)(?:st|nd|rd|th)\s+Level(?:\s*\((\d+)\s*(?:Pact\s+)?slots?\))?)\s*:\s*(.+)$/i.exec(raw);
  if (!inlineSpells) return false;
  s.current = { kind: 'spells' };
  const lvl = /^cantrips/i.test(inlineSpells[1]) ? 0 : Number(inlineSpells[2]);
  s.spellLevel = lvl;
  if (inlineSpells[3]) {
    s.slots.push({ id: lineId('slot', page, line, 1), source: sourceOf(page, line), level: lvl, max: Number(inlineSpells[3]), pact: /pact/i.test(inlineSpells[1]) });
  }
  const from = defaultCasterName(s);
  inlineSpells[4].split(/,\s*/).map((n) => n.trim()).filter(Boolean).forEach((entry, idx) => {
    const { name, state } = parseSpellStateAndName(entry, lvl);
    s.spells.push(makeSpell(page, line, idx + 1, { name, level: lvl, from, state, saveOrAttack: '--', castingTime: '', range: '', components: '', duration: '', notes: '' }));
  });
  ledger.claim(line, 'build');
  return true;
}

function createHeaderedFeature(s: PagesState, raw: string, group: Group, page: number, line: number): boolean {
  const star = /^\*\s+(.+?)(?:\s+•\s+([A-Za-z][A-Za-z0-9-]*(?:\s+\d+)?))?$/.exec(raw);
  const titled = star ? null : /^(?:[-•]\s+)?([^:]{2,60}):\s+(.+)$/.exec(raw);
  const bulleted = star || titled ? null : /^[-•]\s+(.+)$/.exec(raw);
  if (!star && !titled && !bulleted) return false;
  const headerRaw = (star?.[1] ?? titled?.[1] ?? bulleted?.[1]) as string;
  const { cleanName, resource } = extractInlineResource(headerRaw, page, line);
  if (resource) s.resources.push(resource);
  s.openFeature = makeFeature(page, line, cleanName, group, titled?.[2].trim() ?? '', star?.[2]);
  s.features.push(s.openFeature);
  return true;
}

function handleFeatureLine(s: PagesState, raw: string, group: Group, ledger: Ledger, page: number, line: number): boolean {
  if (createHeaderedFeature(s, raw, group, page, line)) {
    ledger.claim(line, 'build');
    return true;
  }
  if (s.openFeature !== null) {
    s.openFeature.text = s.openFeature.text ? `${s.openFeature.text}\n${raw}` : raw;
    ledger.claim(line, 'build');
    return true;
  }
  const shortTitle = raw.length <= 60 && !/[.!?]$/.test(raw);
  const { cleanName, resource } = extractInlineResource(shortTitle ? raw : raw.slice(0, 40), page, line);
  if (resource) s.resources.push(resource);
  s.openFeature = makeFeature(page, line, cleanName, group, shortTitle ? '' : raw);
  s.features.push(s.openFeature);
  ledger.claim(line, 'build');
  return true;
}

function handleInventoryOrCoinsLine(s: PagesState, raw: string, coinsOnly: boolean, ledger: Ledger, page: number, line: number): boolean {
  if (/^(?:WEIGHT CARRIED|ENCUMBERED|PUSH\/DRAG\/LIFT)\b/i.test(raw) || /^\d[\d.,]*\s*lb\.$/i.test(raw)) {
    ledger.claim(line, 'boilerplate');
    return true;
  }
  if (parseCurrencyLine(raw, s.currency)) { ledger.claim(line, 'build'); return true; }
  if (coinsOnly) return false;
  const items = parseGenericItemLine(raw, page, line);
  if (!items) return false;
  s.inventory.push(...items);
  ledger.claim(line, 'build');
  return true;
}

const ROW_2024_RE = /^([0-9])\s+(.+?)\s+(1\s*(?:Action|Bonus Action|Reaction)|[1-9]\d*\s*(?:minutes?|hours?|min|hr|A|BA|R))\s+(\S+(?:\s+ft\.)?)\s+(?:([—-])|([VSMCR,/]+))(?:\s+(.+))?$/i;

function trySlotOrLevelHeader(s: PagesState, raw: string, page: number, line: number): boolean {
  if (s.pendingSlotLevel !== null) {
    const tot = /^TOTAL\s+(\d+)$/i.exec(raw);
    if (tot) {
      s.slots.push({ id: lineId('slot', page, line, 1), source: sourceOf(page, line), level: s.pendingSlotLevel, max: Number(tot[1]), pact: false });
      s.pendingSlotLevel = null;
      return true;
    }
  }
  const lvlSlot = /^(?:===+\s*)?(?:(\d)(?:st|nd|rd|th)\s+LEVEL|LEVEL\s+(\d))\s*(?:===+)?\s*(?:\(?(\d+)\s*(?:Pact\s+)?Slots?\)?)?/i.exec(raw);
  if (!lvlSlot) return false;
  s.spellLevel = Number(lvlSlot[1] ?? lvlSlot[2]);
  if (lvlSlot[3]) s.slots.push({ id: lineId('slot', page, line, 1), source: sourceOf(page, line), level: s.spellLevel, max: Number(lvlSlot[3]), pact: /pact/i.test(raw) });
  return true;
}

function tryTableOrPipeSpell(s: PagesState, raw: string, from: string, page: number, line: number): boolean {
  const row2024 = ROW_2024_RE.exec(raw);
  if (row2024) {
    const level = Number(row2024[1]);
    s.spells.push(makeSpell(page, line, 1, { name: row2024[2].trim(), level, from, state: level === 0 ? 'always' : 'prepared', saveOrAttack: '--', castingTime: row2024[3].trim(), range: row2024[4].trim(), components: row2024[6]?.trim() ?? '', duration: '', notes: row2024[7]?.trim() ?? '' }));
    return true;
  }
  if (!raw.includes('|') || raw.startsWith('|')) return false;
  const cols = raw.split('|').map((c) => c.trim());
  if (cols.length < 2) return false;
  const lvlCol = /^(?:0|cantrip|(\d)(?:st|nd|rd|th)?)$/i.exec(cols[0]);
  const level = lvlCol ? (lvlCol[1] ? Number(lvlCol[1]) : 0) : (s.spellLevel ?? 0);
  const off = lvlCol ? 1 : 0;
  s.spells.push(makeSpell(page, line, 1, { name: cols[off], level, from, state: level === 0 ? 'always' : 'prepared', saveOrAttack: '--', castingTime: cols[off + 1] ?? '', range: cols[off + 2] ?? '', components: cols[off + 3] ?? '', duration: cols[off + 4] ?? '', notes: cols[off + 5] ?? '' }));
  return true;
}

function handleSpellLine(s: PagesState, raw: string, ledger: Ledger, page: number, line: number): boolean {
  const from = defaultCasterName(s);
  if (trySlotOrLevelHeader(s, raw, page, line) || tryTableOrPipeSpell(s, raw, from, page, line)) {
    ledger.claim(line, 'build');
    return true;
  }
  if (s.spellLevel === null) return false;
  const { name, state } = parseSpellStateAndName(raw, s.spellLevel);
  s.spells.push(makeSpell(page, line, 1, { name, level: s.spellLevel, from, state, saveOrAttack: '--', castingTime: '', range: '', components: '', duration: '', notes: '' }));
  ledger.claim(line, 'build');
  return true;
}

function handleResourceLine(s: PagesState, raw: string, ledger: Ledger, page: number, line: number): void {
  const resRow = /^(.+?)\s+(\d+)\s+([A-Za-z][A-Za-z ]*)$/.exec(raw);
  if (!resRow) return;
  const recharge = parseRecharge(resRow[3]);
  s.resources.push({ id: lineId('resource', page, line), source: sourceOf(page, line), name: resRow[1].trim(), max: Number(resRow[2]), recharge, note: recharge === 'other' ? resRow[3].trim() : '' });
  ledger.claim(line, 'build');
}

function handleLanguageLine(s: PagesState, raw: string, ledger: Ledger, line: number): void {
  for (const lang of raw.split(/,\s*/).map((l) => l.trim()).filter(Boolean)) {
    if (!s.proficiencies.languages.includes(lang)) s.proficiencies.languages.push(lang);
  }
  ledger.claim(line, 'build');
}

function handleStoryLine(s: PagesState, raw: string, field: StoryField, ledger: Ledger, line: number): void {
  if (/^(?:AGE|HEIGHT|WEIGHT|EYES|HAIR|SKIN|GENDER|SIZE)$/i.test(raw)) { s.storyLabel = field; ledger.claim(line, 'boilerplate'); return; }
  const target = s.storyLabel ?? field;
  s.storyLabel = null;
  if (raw.trim() !== '') s.storyBuckets[target].push(raw);
  ledger.claim(line, 'story');
}

function handleCurrentSectionLine(s: PagesState, raw: string, ledger: Ledger, page: number, line: number): void {
  const cur = s.current;
  if (cur === null || cur.kind === 'ignore') return;
  if (cur.kind === 'features') handleFeatureLine(s, raw, cur.group, ledger, page, line);
  else if (cur.kind === 'resources') handleResourceLine(s, raw, ledger, page, line);
  else if (cur.kind === 'inventory' || cur.kind === 'coins') handleInventoryOrCoinsLine(s, raw, cur.kind === 'coins', ledger, page, line);
  else if (cur.kind === 'spells') handleSpellLine(s, raw, ledger, page, line);
  else if (cur.kind === 'languages') handleLanguageLine(s, raw, ledger, line);
  else handleStoryLine(s, raw, cur.field, ledger, line);
}

function tryApplySectionTransition(s: PagesState, raw: string, ledger: Ledger, page: number, line: number): boolean {
  const nextSection = classifySection(raw);
  if (nextSection === null) return false;
  s.openFeature = null;
  s.storyLabel = null;
  if (nextSection.kind === 'spells') {
    s.current = nextSection;
    if (nextSection.level !== undefined) { s.spellLevel = nextSection.level; s.pendingSlotLevel = nextSection.level; }
  } else {
    if (s.current?.kind === 'spells') flushCasting(s, page, line);
    s.current = nextSection;
    s.spellLevel = null;
  }
  ledger.claim(line, 'boilerplate');
  return true;
}

function tryPendingCoinLine(s: PagesState, raw: string, ledger: Ledger, line: number): boolean {
  if ((s.current?.kind === 'inventory' || s.current?.kind === 'coins') && /^(CP|SP|EP|GP|PP)$/i.test(raw)) {
    s.pendingCoin = raw.toLowerCase() as Coin;
    ledger.claim(line, 'boilerplate');
    return true;
  }
  if (s.pendingCoin !== null && /^\d[\d,]*$/.test(raw)) {
    s.currency[s.pendingCoin] = Number(raw.replace(/,/g, ''));
    s.pendingCoin = null;
    ledger.claim(line, 'build');
    return true;
  }
  s.pendingCoin = null;
  return false;
}

function isPreclassifiedOrSkippable(
  s: PagesState,
  page: number,
  page1: Page1Result,
  raw: string,
  headingUpper: string,
  ledger: Ledger,
  line: number,
): boolean {
  if (isBlank(raw) || isRuleOrPage(raw) || SPELL_TABLE_FURNITURE.has(headingUpper)) {
    ledger.claim(line, 'boilerplate');
    return true;
  }
  if (tryApplySectionTransition(s, raw, ledger, page, line)) return true;
  if (page > 1 && line <= 3 && page1.identity.characterName && raw.toLowerCase() === page1.identity.characterName.toLowerCase()) {
    ledger.claim(line, 'boilerplate');
    return true;
  }
  return s.current?.kind === 'ignore';
}

function processPageLine(s: PagesState, page: number, page1: Page1Result, lines: readonly string[], ledger: Ledger, line: number): void {
  if (ledger.isClaimed(line)) { s.openFeature = null; return; }
  const raw = lines[line - 1].trim();
  const headingUpper = normHeading(raw);
  if (isPreclassifiedOrSkippable(s, page, page1, raw, headingUpper, ledger, line)) return;
  if (tryPendingCoinLine(s, raw, ledger, line)) return;
  if (tryStoryKv(s, raw, ledger, line) || trySpellHeaderLine(s, raw, headingUpper, ledger, page, line) || tryInlineSlotsOrSpellList(s, raw, ledger, page, line)) return;
  handleCurrentSectionLine(s, raw, ledger, page, line);
}

function buildStoryProfile(storyBuckets: Record<StoryField, string[]>): { story: StoryProfile; storyFlags: string[] } {
  const story: StoryProfile = { version: 1, background: '', origin: '', ideals: '', bonds: '', flaws: '', sharedWithDm: true, ties: [] };
  const storyFlags: string[] = [];
  for (const field of ['personality', 'ideals', 'bonds', 'flaws', 'appearance', 'allies', 'backstory', 'details'] as const) {
    const joined = storyBuckets[field].join('\n').trim();
    if (!joined) continue;
    const limit = STORY_FIELD_LIMITS[field];
    if (Array.from(joined).length <= limit) story[field] = joined;
    else { storyBuckets.notes.push(joined); storyFlags.push(`Long ${field} text exceeded the ${limit}-character field limit and was placed in Notes.`); }
  }
  const notesText = storyBuckets.notes.join('\n').trim();
  if (notesText) {
    const limit = STORY_FIELD_LIMITS.notes;
    story.notes = Array.from(notesText).slice(0, limit).join('');
    if (Array.from(notesText).length > limit) storyFlags.push(`Notes exceeded ${limit} characters and were truncated.`);
  }
  return { story, storyFlags };
}

/** Parse all remaining/deferred sections across every page of a generic 5.5e PDF. */
export function parseGenericPages(pages: readonly PageText[], page1: Page1Result, ledgers: Map<number, Ledger>): GenericPagesResult {
  const s: PagesState = {
    classes: page1.classes.map((c) => ({ ...c })),
    proficiencies: {
      armor: [...page1.proficiencies.armor], weapons: [...page1.proficiencies.weapons],
      tools: [...page1.proficiencies.tools], languages: [...page1.proficiencies.languages],
    },
    features: [], resources: [], inventory: [], currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    casting: [], printedCasting: [], slots: [], spells: [],
    storyBuckets: { personality: [], ideals: [], bonds: [], flaws: [], appearance: [], allies: [], backstory: [], notes: [], details: [] },
    pendingCastingClass: null, pendingCastingAbility: null, pendingSaveDc: null, pendingAttackBonus: null,
    pendingCoin: null, pendingSlotLevel: null, spellLabel: null, current: null, spellLevel: null, openFeature: null, storyLabel: null,
  };

  for (const page of [...pages].sort((a, b) => a.page - b.page)) {
    const ledger = ledgers.get(page.page);
    if (!ledger) continue;
    const lines = splitLines(page.text);
    s.current = null; s.spellLevel = null; s.openFeature = null; s.storyLabel = null;
    for (let line = 1; line <= lines.length; line++) processPageLine(s, page.page, page1, lines, ledger, line);
    if (s.current?.kind === 'spells') flushCasting(s, page.page, lines.length);
  }

  if (s.spells.length > 0 && s.casting.length === 0) {
    for (const cls of s.classes) {
      const ability = DEFAULT_CASTING_ABILITY[cls.name.toLowerCase()];
      if (ability) s.casting.push({ id: lineId('casting', 1, 1, s.casting.length + 1), className: cls.name, ability });
    }
  }

  const { story, storyFlags } = buildStoryProfile(s.storyBuckets);
  return {
    classes: s.classes, proficiencies: s.proficiencies, features: s.features, resources: s.resources,
    inventory: s.inventory, currency: s.currency, casting: s.casting, printedCasting: s.printedCasting,
    slots: s.slots, spells: s.spells, story, storyFlags,
  };
}
