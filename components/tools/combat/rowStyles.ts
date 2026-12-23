/**
 * The Combat Tracker's shared field sizes and colours, and the small readers its rows use.
 */
import { twMerge } from 'tailwind-merge';
import type { Combatant, CombatantType } from '@/types/index';
import { inputBaseClasses } from '@/components/common/Textarea';
import { hpNotOnFile } from '@/utils/plannedFight';

/**
 * Who is who in the initiative order, from the entity accents: player
 * characters teal, NPCs gold. Monsters are not an entity type — they read as
 * the calm danger red. Static classes only (build-time Tailwind).
 */
export const COMBATANT_TYPE_STYLES: Record<CombatantType, { chip: string; name: string; label: string }> = {
  pc: { chip: 'border-teal-400/30 bg-teal-400/10 text-teal-200', name: 'text-teal-100', label: 'PC' },
  npc: { chip: 'border-amber-300/30 bg-amber-400/10 text-amber-200', name: 'text-amber-100', label: 'NPC' },
  monster: { chip: 'border-red-400/25 bg-red-500/10 text-red-200', name: 'text-slate-50', label: 'Monster' },
};

/** Current-HP ink: healthy, bloodied, down. HP that is not on file is none of them. */
export function hpTone({ hp, maxHp }: Pick<Combatant, 'hp' | 'maxHp'>): string {
  if (hpNotOnFile({ hp, maxHp })) return 'text-slate-100';
  if (hp <= 0) return 'text-red-300';
  return maxHp > 0 && hp < maxHp / 2 ? 'text-yellow-200' : 'text-green-200';
}

/** Hides a number box's little arrows, so three digits fit. */
const NO_SPINNER = '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';

/** A recessed number/text well. Heights keep every control a comfortable tap target. */
export const fieldClass = (extra: string): string =>
  twMerge(inputBaseClasses, NO_SPINNER, 'h-10 px-2 text-sm text-center tabular-nums', extra);

/** The small wells (level, CR, condition picker, rounds, party inputs). */
export const smallFieldClass = (extra = ''): string =>
  twMerge(inputBaseClasses, 'h-9 pointer-coarse:h-10 px-1.5 text-xs text-center tabular-nums', extra);

/** A combatant's name as marks and lines show it; a blank one reads "Unnamed". */
export const sideName = (combatant: Pick<Combatant, 'name'>): string => combatant.name.trim() || 'Unnamed';

/** A typed whole number, or undefined for an empty or unreadable box. */
export const parseOptionalInt = (value: string): number | undefined => {
  if (value.trim() === '') return undefined;
  const n = parseInt(value, 10);
  return Number.isNaN(n) ? undefined : n;
};
