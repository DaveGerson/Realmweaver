import type { PlayerCharacter } from '@/types/index';
import { pcSummary } from './build5e/pcSummary';
import { isNativeSystem, nativeSystemName } from './nativeSheet';

/** What a character without a name is called on screen. */
export const UNNAMED_CHARACTER = 'Unnamed character';

export function characterName(pc: PlayerCharacter): string {
  return pc.characterSocial?.characterName?.trim() || UNNAMED_CHARACTER;
}

/** "Fighter 3 / Rogue 1", a level alone, or the names of the character's other rulesets. */
export function classAndLevel(pc: PlayerCharacter): string {
  const summary = pcSummary(pc);
  if (summary) return summary.classLine;
  const systems = Object.keys(pc.nativeSheets ?? {}).filter(isNativeSystem);
  if (systems.length) return systems.map(nativeSystemName).join(' · ');
  const charClass = pc.characterStatistics?.classes?.charClass?.trim() ?? '';
  const level = pc.characterStatistics?.classes?.level ?? 0;
  if (charClass) return level > 0 ? `${charClass} ${level}` : charClass;
  return level > 0 ? `Level ${level}` : '';
}
