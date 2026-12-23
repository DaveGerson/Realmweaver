// utils/recapNotes.ts
//
// The running log as a recap prompt reads it (components/dialogs/SessionEndWizard.tsx).

import type { SessionLogEntry } from '../types/index';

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
