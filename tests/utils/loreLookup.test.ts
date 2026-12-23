/** Look up lore and Ctrl+K are two searches over one campaign: what one finds of a session, the other does too. */
import { describe, expect, it } from 'vitest';
import { createDefaultSession } from '../../utils/entityUtils';
import { DOCUMENT_SEARCH_FIELDS, documentSearchText } from '../../utils/documentSearch';
import { lookUp, loreEntries } from '../../utils/loreLookup';
import type { Campaign, SessionLog, SessionStatus } from '../../types';

/** `target` with `word` at a searched path, whose `*` stands for each row of a list. */
function put(target: unknown, [part, ...rest]: string[], word: string): unknown {
  if (part === undefined) return word;
  if (part === '*') {
    const [first, ...others] = Array.isArray(target) ? target : [];
    return [put(first, rest, word), ...others];
  }
  const record = (target ?? {}) as Record<string, unknown>;
  return { ...record, [part]: put(record[part], rest, word) };
}

describe('what the lore lookup finds of a session', () => {
  const words = DOCUMENT_SEARCH_FIELDS['session-log'].filter((path) => path !== 'status').map((path, index) => [path, `token${index}x`] as const);
  const session = (status: SessionStatus) =>
    words.reduce<unknown>((record, [path, word]) => put(record, path.split('.'), word), { ...createDefaultSession(), id: 's', status }) as SessionLog;

  it.each(['active', 'completed', 'planned', 'outside-session'] as const)('is every field Ctrl+K finds, when it is %s', (status) => {
    const entries = loreEntries({ sessionLogs: [session(status)] } as Campaign);
    for (const [path, word] of words) {
      expect(documentSearchText('session-log', session(status)), path).toContain(word);
      expect(lookUp(entries, word).map(({ opens }) => opens?.id), path).toContain('s');
    }
  });
});
