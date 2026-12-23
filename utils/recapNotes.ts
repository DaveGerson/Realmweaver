// utils/recapNotes.ts
//
// The running log as a recap prompt reads it (components/dialogs/SessionEndWizard.tsx).

import type { Combatant, SessionLogEntry } from '../types/index';
import { hpNotOnFile } from './plannedFight';

/** The words for the end of a fight, from its counts. */
export const combatEnded = (combatants: number, rounds: number): string =>
  `Combat ended. ${combatants} combatant${combatants !== 1 ? 's' : ''}, ${rounds} round${rounds !== 1 ? 's' : ''}.`;

function howOneStood(row: Combatant): string {
  const conditions = (row.conditions ?? []).map(condition => condition.name.toLowerCase());
  const hp = row.hp <= 0 ? 'down' : `${row.hp} of ${row.maxHp}`;
  const name = row.name.trim() || 'Unnamed';
  // "Dock Guard 2: 19 of 19": the number in a name must not run into the HP.
  const stood = `${name}${/\d$/.test(name) ? ':' : ''} ${hp}`;
  return conditions.length > 0 ? `${stood} (${conditions.join(', ')})` : stood;
}

/**
 * Where everyone whose HP was kept stood when a fight ended, in one line or none. For the GM's log only: it holds the
 * foes' HP.
 */
export function howTheFightStood(combatants: readonly Combatant[]): string[] {
  const known = combatants.filter((row) => !hpNotOnFile(row));
  return known.length > 0 ? [`How the fight stood: ${known.map(howOneStood).join(', ')}.`] : [];
}

/** An imported entry may carry no time. Never turn absence into a made-up date. */
export function formatLogEntryTime(timestamp: unknown, options?: Intl.DateTimeFormatOptions): string {
  if (typeof timestamp !== 'string' || !timestamp.trim()) return 'Time not recorded';
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? 'Time not recorded' : date.toLocaleTimeString([], options);
}

/**
 * The running log as the recap's prompt carries it: `<time> [<type>] <content>`, one entry per
 * line, in log order. A `manual` entry, and an untyped one, has no `[type]` label.
 */
export function formatRecapNotes(entries: readonly SessionLogEntry[]): string {
  return entries.map(n => {
    const time = formatLogEntryTime(n.timestamp, { hour: '2-digit', minute: '2-digit' });
    const typeLabel = n.type && n.type !== 'manual' ? `[${n.type}] ` : '';
    return `${time} ${typeLabel}${n.content}`;
  }).join('\n');
}
