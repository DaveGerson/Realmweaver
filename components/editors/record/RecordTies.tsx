/**
 * RecordTies: "Ties and threads", the notes under a record's picture.
 *
 * How to use it. Wrap the page's own sentences in `RecordTies`, name other records with
 * `TieLink`, and let `RecordThreads` write what the rest of the book says about this record:
 *
 *   <RecordTies>
 *     <p>Leads <TieLink type="faction" id={faction.id} name={faction.name} onNavigate={go} />.</p>
 *     <RecordThreads campaign={campaign} recordId={npc.id} recordType="npc" onNavigate={go} />
 *   </RecordTies>
 *
 * What it shows comes only from what the records hold: the promises still open that name this
 * record, the plots that list it, the leads linked to it, the scenes it is in, the maps that show
 * it, the sessions it was met in, and the records, sessions and notes that mention it (`everythingNaming`, `recordMentions`).
 * Nothing here ranks them or decides which matter: every one is said, in the book's order.
 *
 * A lead the party has not learned is not named: it stands covered, with "Open it" for the GM
 * (`CoveredLead`). Whether it is learned is read through the Secret adapter (`readSecrets`),
 * the one reader of what the party knows, and nowhere else.
 */
import React, { useMemo, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import type { Campaign } from '@/types/index';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { TextButton } from '@/components/common/page';
import { everythingNaming } from '@/components/common/textMentions';
import { MENTIONED_IN, recordMentions, SHOWN_ON, type BacklinkEntry, type GroupedBacklinks } from '@/utils/backlinkUtils';
import { leadsNaming } from '@/utils/leadTies';
import { RecordLink, type Navigate } from './RecordLink';
import { INLINE_ACTION, midSentence } from './recordStyles';

export type { Navigate };

/** The block: a structured folio inset panel with "Ties and threads", then the page's sentences. */
export const RecordTies: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <section
    aria-label="Ties and threads"
    className={twMerge('rw-small flex flex-col gap-2.5 rounded-2xl border border-rw-rule bg-rw-plate/45 p-5 shadow-2xs', className)}
  >
    <p className="rw-label border-b border-rw-rule pb-2">Ties and threads</p>
    {children}
  </section>
);

interface TieLinkProps {
  type: QuickCardEntityType;
  id: string;
  name: string;
  onNavigate?: Navigate;
  /** The name opens the sentence: keep its own capital ("The Lamp Wardens lead…"). */
  first?: boolean;
}

/** The kinds of record that have a name ("the Lamp Wardens"); the rest have a title, which keeps its capital ("The Dark Lamp"). */
const NAMED: ReadonlySet<string> = new Set(['npc', 'location', 'faction', 'item', 'player-character']);

/** Another record's name inside a sentence: a link when the page can go there, plain words when not. */
export const TieLink: React.FC<TieLinkProps> = ({ type, id, name, onNavigate, first = false }) => {
  const words = first || !NAMED.has(type) ? name : midSentence(name);
  if (!onNavigate) return <>{words}</>;
  return (
    <RecordLink type={type} id={id} onNavigate={onNavigate}>
      {words}
    </RecordLink>
  );
};

/** Nodes as a sentence lists them: "A", "A and B", "A, B and C". */
export function joinNodes(nodes: React.ReactNode[]): React.ReactNode {
  return nodes.map((node, index) => (
    <React.Fragment key={index}>
      {index > 0 && (index === nodes.length - 1 ? ' and ' : ', ')}
      {node}
    </React.Fragment>
  ));
}

/**
 * A lead the party has not learned: an ink bar where its name would be, and "Open it". While
 * covered the name is not in the page. Key it by the record and the lead, so it covers itself
 * for the next record.
 */
export const CoveredLead: React.FC<{ id: string; title: string; onNavigate?: Navigate }> = ({ id, title, onNavigate }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      {open ? (
        <>
          the lead{' '}
          <span className="bg-rw-plate box-decoration-clone px-1">
            <TieLink type="secret" id={id} name={title} onNavigate={onNavigate} />
          </span>
          , which the party has not learned
        </>
      ) : (
        <>
          a lead the party has not learned <span aria-hidden="true" className="inline-block h-[0.85em] w-24 translate-y-[0.1em] bg-rw-ink" />
        </>
      )}{' '}
      {/* One button for both states, so the reader's focus stays on it when it is pressed. */}
      <TextButton
        size="inline"
        tone="ink"
        underline
        className={INLINE_ACTION}
        aria-expanded={open}
        aria-label={open ? 'Cover it again: a lead the party has not learned' : 'Open it: a lead the party has not learned'}
        onClick={() => setOpen((was) => !was)}
      >
        {open ? 'Cover it again' : 'Open it'}
      </TextButton>
    </>
  );
};

/** How many names a sentence lists before it says "and n more". */
const NAMES_SHOWN = 6;

/** A list of names in a sentence, the first few shown and the rest behind "and n more". */
const Names: React.FC<{ entries: BacklinkEntry[]; onNavigate?: Navigate }> = ({ entries, onNavigate }) => {
  const [all, setAll] = useState(false);
  const shown = all ? entries : entries.slice(0, NAMES_SHOWN);
  const links = shown.map((entry) => (
    <TieLink key={`${entry.entityType}-${entry.id}`} type={entry.entityType as QuickCardEntityType} id={entry.id} name={entry.name} onNavigate={onNavigate} />
  ));
  if (entries.length <= NAMES_SHOWN) return <>{joinNodes(links)}</>;
  return (
    <>
      {all
        ? joinNodes(links)
        : links.map((link, index) => (
            <React.Fragment key={index}>
              {index > 0 && ', '}
              {link}
            </React.Fragment>
          ))}{' '}
      {/* One button for both states, so the reader's focus stays on it when it is pressed. */}
      <TextButton size="inline" underline className={INLINE_ACTION} aria-expanded={all} onClick={() => setAll((was) => !was)}>
        {all ? 'show fewer' : `and ${entries.length - shown.length} more`}
      </TextButton>
    </>
  );
};

/** One sentence that names records after its words; nothing when there are none. */
const NamedIn: React.FC<{ tie: string; words: string; entries: BacklinkEntry[]; onNavigate?: Navigate }> = ({ tie, words, entries, onNavigate }) =>
  entries.length > 0 ? <p data-tie={tie}>{words} <Names entries={entries} onNavigate={onNavigate} />.</p> : null;

interface RecordThreadsProps {
  campaign: Campaign | undefined;
  recordId: string;
  /** The record's kind, as `everythingNaming` takes it ('npc', 'location', 'faction'…). */
  recordType: string;
  onNavigate?: Navigate;
  /** The words for a scene this record is in: "Appears in" for a person, "The setting of" for a place. */
  sceneWords?: string;
}

/** Entries by the words that say how each is tied, in the order those words come up. */
function byLabel(entries: BacklinkEntry[]): Array<[string, BacklinkEntry[]]> {
  const byWay = new Map<string, BacklinkEntry[]>();
  for (const entry of entries) {
    byWay.set(entry.relationshipLabel, [...(byWay.get(entry.relationshipLabel) ?? []), entry]);
  }
  return [...byWay];
}

/** The words for a picture that shows the record, as `SHOWN_ON` says them. */
const SHOWN = new Set(Object.values(SHOWN_ON));
/** The sessions a record was in play in: "Met in", "Visited in", "In a fight in". */
const inPlay = (entry: BacklinkEntry) => !entry.openLine && entry.relationshipLabel !== MENTIONED_IN;

/** Where a record is mentioned: the ties other records store, then the sessions and notes whose words name it, each once. */
function mentionsOf(campaign: Campaign, recordId: string, recordType: string, { 'session-log': sessions = [], note: notes = [] }: GroupedBacklinks): BacklinkEntry[] {
  const inWords = [...sessions, ...notes].filter((entry) => entry.relationshipLabel === MENTIONED_IN);
  const seen = new Set<string>();
  return [...recordMentions(campaign, recordId, recordType), ...inWords].filter((entry) => {
    const key = `${entry.entityType}:${entry.id}`;
    return !seen.has(key) && seen.add(key);
  });
}

/**
 * What the rest of the book says about a record, as sentences: the promises still open that name
 * it, the plots and leads that do, the scenes it is in, the maps that show it, the sessions it was
 * met in, and where it is mentioned. Each is left out when there is nothing to say.
 */
export const RecordThreads: React.FC<RecordThreadsProps> = ({ campaign, recordId, recordType, onNavigate, sceneWords = 'Appears in' }) => {
  const backlinks = useMemo<GroupedBacklinks>(() => (campaign ? everythingNaming(campaign, recordId, recordType) : {}), [campaign, recordId, recordType]);
  const leads = useMemo(() => leadsNaming(campaign, recordId, recordType), [campaign, recordId, recordType]);

  // A plot names the record when it lists it (`relatedEntityIds`) or its text mentions it. Read
  // from the plots themselves: the backlink scan lists a plot for some kinds of record only.
  const plots = useMemo<BacklinkEntry[]>(
    () =>
      (campaign?.plots ?? [])
        .filter((plot) => (plot.relatedEntityIds ?? []).includes(recordId) || (plot.mentionedEntityIds ?? []).includes(recordId))
        .map((plot) => ({ id: plot.id, name: plot.title, entityType: 'plot', relationshipLabel: 'Involved in' })),
    [campaign, recordId],
  );
  const scenes = (backlinks.scene ?? []).filter((entry) => entry.relationshipLabel !== MENTIONED_IN);
  const shown = (backlinks.location ?? []).filter((entry) => SHOWN.has(entry.relationshipLabel));
  const sessions = backlinks['session-log'] ?? [];
  const madeFrom = (backlinks.note ?? []).filter((entry) => entry.relationshipLabel !== MENTIONED_IN);
  const mentions = useMemo(() => (campaign ? mentionsOf(campaign, recordId, recordType, backlinks) : []), [campaign, recordId, recordType, backlinks]);

  const threadNodes: React.ReactNode[] = [];
  if (plots.length > 0) {
    threadNodes.push(
      <>
        {plots.length === 1 ? 'the plot ' : 'the plots '}
        <Names entries={plots} onNavigate={onNavigate} />
      </>,
    );
  }
  const learned = leads.filter((lead) => lead.learned);
  if (learned.length > 0) {
    threadNodes.push(
      <>
        {learned.length === 1 ? 'the lead ' : 'the leads '}
        {joinNodes(learned.map((lead) => <TieLink key={lead.id} type="secret" id={lead.id} name={lead.title} onNavigate={onNavigate} />))}
      </>,
    );
  }
  for (const lead of leads) {
    if (!lead.learned) threadNodes.push(<CoveredLead key={`${recordType}-${recordId}-${lead.id}`} id={lead.id} title={lead.title} onNavigate={onNavigate} />);
  }

  return (
    <>
      {sessions.filter((entry) => entry.openLine).map((entry) => (
        <p key={`${entry.id}-${entry.openLine}`} data-tie="open">
          Still open from <TieLink type="session-log" id={entry.id} name={entry.name} onNavigate={onNavigate} />: {entry.openLine}
        </p>
      ))}
      {threadNodes.length > 0 && (
        <p data-tie="threads">
          {plots.length > 0 ? 'In ' : 'Named in '}
          {joinNodes(threadNodes)}.
        </p>
      )}
      <NamedIn tie="scenes" words={`${sceneWords} the scene${scenes.length === 1 ? '' : 's'}`} entries={scenes} onNavigate={onNavigate} />
      {byLabel(shown).map(([words, entries]) => <NamedIn key={words} tie="shown" words={words} entries={entries} onNavigate={onNavigate} />)}
      {byLabel(sessions.filter(inPlay)).map(([way, entries]) => <NamedIn key={way} tie="sessions" words={way} entries={entries} onNavigate={onNavigate} />)}
      <NamedIn tie="made-from" words={`Made from the note${madeFrom.length === 1 ? '' : 's'}`} entries={madeFrom} onNavigate={onNavigate} />
      <NamedIn tie="mentions" words="Mentioned in" entries={mentions} onNavigate={onNavigate} />
    </>
  );
};
