/**
 * RecordHistory: what has happened to a person or a place, as a short passage of its page.
 *
 * How to use it:
 *
 *   <RecordHistory draft={draft} campaign={campaign} lead="Since then."
 *     prompt="What has happened to them so far?" />
 *
 * What it does. It is the record's own `history` list (the form's "History & References"),
 * read as sentences under an italic lead-in: what happened, and the session (with its date, as
 * the old form showed it) or lorebook article it is from. Each is a line: a double click opens what happened and where it is from,
 * with "Remove it". "Add something that happened" starts a new one, open; one left without
 * words is not kept. Rows that play wrote (a "Met in…" row, a recorded life) are shown and
 * changed like any other: the page adds no rule about them.
 */
import React from 'react';
import type { Campaign, HistoryEntry } from '@/types/index';
import { TextButton } from '@/components/common/page';
import { newId } from '@/utils/newId';
import { RecordLine } from './RecordLine';
import { INLINE_ACTION, SMALL_AREA, SMALL_FIELD } from './recordStyles';
import type { RecordDraft } from './useRecordDraft';
import { useRows } from './useRows';

type WithHistory = { id: string; history: HistoryEntry[]; mentionedEntityIds?: string[] };

interface RecordHistoryProps<T extends WithHistory> {
  draft: RecordDraft<T>;
  /** The open document: its sessions and lorebook are what an entry can be from. */
  campaign?: Campaign;
  /** The italic words that open the passage ("Since then."). */
  lead: string;
  /** The faint question while nothing has happened yet. */
  prompt: string;
}

/**
 * A session's date as the reader's own calendar writes it ("9/20/2026"), or nothing when it
 * cannot be read. A plain date ("2026-09-20") is that day where the reader is, never the day
 * before (`new Date` would read it as midnight in Greenwich).
 */
export function sessionDateWords(stored: string | undefined): string | null {
  if (typeof stored !== 'string' || stored.trim() === '') return null;
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(stored.trim());
  const date = plain ? new Date(Number(plain[1]), Number(plain[2]) - 1, Number(plain[3])) : new Date(stored);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString();
}

/** The name of what an entry is from, found by its id wherever it lives; none for a plain note. */
function fromName(entry: HistoryEntry, campaign: Campaign | undefined): string | null {
  if (!entry.referenceId) return null;
  const session = campaign?.sessionLogs.find((s) => s.id === entry.referenceId);
  if (session) {
    const title = session.title || 'an untitled session';
    const date = sessionDateWords(session.sessionDate);
    return date ? `${title}, ${date}` : title;
  }
  const article = campaign?.articles.find((a) => a.id === entry.referenceId);
  if (article) return article.title;
  const faction = campaign?.factions.find((f) => f.id === entry.referenceId);
  if (faction) return faction.name;
  if (entry.referenceType === 'session') return 'a session no longer in the book';
  if (entry.referenceType === 'article') return 'an article no longer in the book';
  return null;
}

export function RecordHistory<T extends WithHistory>({ draft, campaign, lead, prompt }: RecordHistoryProps<T>): React.ReactElement {
  const history = Array.isArray(draft.form.history) ? draft.form.history : [];
  const rows = useRows<HistoryEntry>(
    history,
    (next) => draft.write('history', next as T['history']),
    (next) => draft.writeNow({ history: next } as Partial<T>),
    draft.flush,
    draft.form.id,
  );
  const add = () => rows.add({ id: newId(), summary: '', referenceType: 'manual' });

  return (
    <div ref={rows.boxRef}>
      {history.length === 0 ? (
        <RecordLine label="What has happened" empty prompt={prompt} onOpenChange={(open) => open && add()} field={() => null} />
      ) : (
        <section aria-label="What has happened" className="flex flex-col gap-1.5">
          <p className="rw-body-lg">
            <span className="rw-lead-in rw-accent">{lead}</span>
          </p>
          {history.map((entry) => {
            const from = fromName(entry, campaign);
            const words = entry.summary || 'not written yet';
            return (
              <RecordLine
                key={entry.id}
                label={`What happened: ${words}`}
                className="pl-8"
                {...rows.line(entry, (row) => (row.summary ?? '').trim() === '')}
                field={(line) => (
                  <div className="flex flex-col gap-2">
                    <label className="flex flex-col gap-0.5">
                      <span className="rw-label">What happened?</span>
                      <textarea
                        rows={2}
                        value={entry.summary ?? ''}
                        className={SMALL_AREA}
                        onChange={(event) => rows.change(entry.id, { summary: event.target.value })}
                      />
                    </label>
                    {campaign && (
                      <label className="flex flex-col gap-0.5">
                        <span className="rw-label">Where is it from? (optional)</span>
                        <select
                          value={entry.referenceId ?? ''}
                          className={SMALL_FIELD}
                          onChange={(event) => {
                            const referenceId = event.target.value || undefined;
                            const referenceType = campaign.sessionLogs.some((s) => s.id === referenceId)
                              ? 'session'
                              : campaign.articles.some((a) => a.id === referenceId)
                                ? 'article'
                                : 'manual';
                            rows.change(entry.id, { referenceId, referenceType });
                          }}
                        >
                          <option value="">Nowhere in particular</option>
                          <optgroup label="Sessions">
                            {campaign.sessionLogs.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.title}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Lorebook">
                            {campaign.articles.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.title}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      </label>
                    )}
                    <div className="flex flex-wrap gap-x-6">
                      <TextButton tone="ink" underline onClick={line.close}>
                        Done
                      </TextButton>
                      <TextButton aria-label={`Remove what happened: ${words}`} onClick={() => rows.remove(entry.id)}>
                        Remove it
                      </TextButton>
                    </div>
                  </div>
                )}
              >
                <p className="rw-body [overflow-wrap:anywhere]">
                  {entry.summary}
                  {from && <span className="italic text-rw-soft"> ({from})</span>}
                </p>
              </RecordLine>
            );
          })}
          <div className="pl-8">
            <TextButton size="inline" className={INLINE_ACTION} data-row-add onClick={add}>
              Add something that happened
            </TextButton>
          </div>
        </section>
      )}
    </div>
  );
}
