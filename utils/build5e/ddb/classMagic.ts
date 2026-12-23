import type { Ability, CastingLine, SlotLine } from '@/types/index';
import { normName } from '../srd';

type ClassLevel = { name: string; level: number; subclass?: string };
type Caster = { ability: Ability; progression: 'full' | 'half' | 'third' | 'pact' };

const CASTERS = new Map<string, Caster>([
  ['bard', { ability: 'cha', progression: 'full' }],
  ['cleric', { ability: 'wis', progression: 'full' }],
  ['druid', { ability: 'wis', progression: 'full' }],
  ['sorcerer', { ability: 'cha', progression: 'full' }],
  ['wizard', { ability: 'int', progression: 'full' }],
  ['artificer', { ability: 'int', progression: 'half' }],
  ['paladin', { ability: 'cha', progression: 'half' }],
  ['ranger', { ability: 'wis', progression: 'half' }],
  ['warlock', { ability: 'cha', progression: 'pact' }],
]);

function caster(row: ClassLevel): Caster | undefined {
  if (!Number.isInteger(row.level) || row.level < 1 || row.level > 20) return;
  const name = normName(row.name);
  const sub = normName(row.subclass ?? '');
  if (row.level >= 3 && (
    (name === 'fighter' && sub === 'eldritch knight') ||
    (name === 'rogue' && sub === 'arcane trickster')
  )) return { ability: 'int', progression: 'third' };
  return CASTERS.get(name);
}

/** Spellcasting abilities for standard classes. Each source stays distinct for shared spells. */
export function classCasting(classes: readonly ClassLevel[]): CastingLine[] {
  return classes.flatMap((row, index) => {
    const magic = caster(row);
    return magic ? [{ id: 'casting-' + (index + 1), className: row.name, ability: magic.ability }] : [];
  });
}

// Each row is one slot level. Each number is the caster level that earns another slot
// of that level (2024 Free Rules, Creating a Character, Multiclass Spellcaster).
const SLOT_THRESHOLDS = [
  [1, 1, 2, 3], [3, 3, 4], [5, 5, 6], [7, 8, 9], [9, 10, 18],
  [11, 19], [13, 20], [15], [17],
];

function pactSlots(level: number): SlotLine {
  const max = [1, 2, 11, 17].filter(start => level >= start).length;
  return { id: 'slot-pact', level: Math.min(5, Math.ceil(level / 2)), max, pact: true };
}

/** 2024 slots. A Warlock's Pact Magic neither contributes to nor consumes ordinary slots. */
export function classSlots(classes: readonly ClassLevel[]): SlotLine[] {
  const pact: SlotLine[] = [];
  const standard = classes.flatMap(row => {
    const magic = caster(row);
    if (!magic) return [];
    if (magic.progression === 'pact') {
      pact.push(pactSlots(row.level));
      return [];
    }
    return [{ level: row.level, progression: magic.progression }];
  });
  const casterLevel = standard.reduce((sum, row) => {
    if (row.progression === 'half') return sum + Math.ceil(row.level / 2);
    if (row.progression === 'third') {
      const round = standard.length === 1 ? Math.ceil : Math.floor;
      return sum + round(row.level / 3);
    }
    return sum + row.level;
  }, 0);
  const slots = SLOT_THRESHOLDS.flatMap((thresholds, index) => {
    const max = thresholds.filter(start => casterLevel >= start).length;
    return max ? [{ id: 'slot-' + (index + 1), level: index + 1, max, pact: false }] : [];
  });
  return [...slots, ...pact];
}
