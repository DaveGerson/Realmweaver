/**
 * The heroes at the start of a fight, and the wounds they bring from the last one they were in this session. An ended
 * fight keeps every row in `SessionLog.encounterLog`, and a new session has none, so everyone starts it at full.
 */
import type { Combatant, Encounter, PlayerCharacter } from '@/types/index';
import { buildCombatant, combatantDataFromPc, hpNotOnFile } from './plannedFight';

const heroName = (name: string): string => name.trim().toLowerCase();

/** The heroes of that name in a list: none, one, or several who share it. */
const heroesNamed = (rows: readonly Combatant[], name: string): Combatant[] =>
  rows.filter(row => row.type === 'pc' && heroName(row.name) === heroName(name));

/**
 * A hero's row in a fight, by their character's id. A row saved without one goes by its name, when only one hero had
 * it there. Null when the fight cannot say which row is theirs, undefined when they were not in it.
 */
function rowIn({ combatants }: Encounter, hero: Combatant): Combatant | null | undefined {
  const named = heroesNamed(combatants, hero.name);
  const own = hero.pcId ? combatants.filter(row => row.pcId === hero.pcId) : [];
  if (own.length > 0) return named.find(row => own.includes(row)) ?? own[0];
  if (named.every(row => row.pcId && hero.pcId)) return undefined;
  return named.length === 1 ? named[0] : null;
}

/**
 * The HP the last fight a hero was in left them, of the higher maximum of that fight and their sheet: the GM may have
 * raised it at the table. Undefined when no fight says, or only by a name that two heroes share.
 */
function hpLeft(row: Combatant, seated: readonly Combatant[], fights: readonly Encounter[]): Pick<Combatant, 'hp' | 'maxHp'> | undefined {
  const last = fights.map(fight => rowIn(fight, row)).filter(found => found !== undefined).at(-1);
  if (!last || hpNotOnFile(last)) return undefined;
  const isTheirs = !!row.pcId && last.pcId === row.pcId;
  if (!isTheirs && heroesNamed(seated, row.name).length !== 1) return undefined;
  const maxHp = Math.max(last.maxHp, row.maxHp);
  return { hp: Math.min(last.hp, maxHp), maxHp };
}

/** Every hero's row for a new fight, as hurt as this session's fights, oldest first, left them. */
export function heroRows(pcs: readonly PlayerCharacter[], fights: readonly Encounter[] = []): Combatant[] {
  const rows = pcs.map(pc => buildCombatant(combatantDataFromPc(pc)));
  return rows.map(row => ({ ...row, ...hpLeft(row, rows, fights) }));
}

/**
 * The board with every hero who joined the campaign since it was made, last in the order, so whose turn it is stays.
 * Someone the GM typed in by hand under the same name is that hero. A board saved before it kept who has been on it
 * cannot tell a new hero from one the GM took off, so it is left as it is.
 */
export function withNewHeroes(board: Encounter, pcs: readonly PlayerCharacter[], fights: readonly Encounter[] = []): Encounter {
  const { combatants, seatedPcIds } = board;
  const isNew = new Set(pcs.map(pc => pc.id).filter(id => !seatedPcIds?.includes(id)));
  if (!seatedPcIds || isNew.size === 0) return board;
  const isThere = (hero: Combatant) =>
    combatants.some(row => row.pcId === hero.pcId) || heroesNamed(combatants, hero.name).some(row => !row.pcId);
  const joining = heroRows(pcs, fights).filter(row => row.pcId && isNew.has(row.pcId) && !isThere(row));
  return { ...board, combatants: [...combatants, ...joining], seatedPcIds: [...seatedPcIds, ...isNew] };
}

/** The heroes who start this fight with wounds from an earlier one. Nobody once the fight has moved. */
export function stillHurt(fight: Encounter, earlier: readonly Encounter[] = []): Combatant[] {
  if (fight.round > 1 || fight.turnIndex > 0) return [];
  return fight.combatants.filter(row => (
    row.type === 'pc' && row.hp < row.maxHp && row.hp === hpLeft(row, fight.combatants, earlier)?.hp
  ));
}

/** The same fight with every hero back at full HP. */
export const healHeroes = (fight: Encounter): Encounter => ({
  ...fight,
  combatants: fight.combatants.map(row => (row.type === 'pc' && row.hp < row.maxHp ? { ...row, hp: row.maxHp } : row)),
});
