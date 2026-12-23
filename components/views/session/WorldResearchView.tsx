import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import type { Campaign, NPC } from '@/types';
import { Button } from '@/components/common/Button';
import { EntityLink } from '@/components/common/EntityLink';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { Icons } from '@/components/common/Icons';
import { IncrementalListFooter } from '@/components/common/IncrementalListFooter';
import { inputBaseClasses } from '@/components/common/Textarea';
import { useIncrementalList } from '@/hooks/useIncrementalList';
import { MENTIONED_IN, recordMentions } from '@/utils/backlinkUtils';
import { lineOf, lookUp, loreEntries, type LoreEntry } from '@/utils/loreLookup';

type Go = (entityType: QuickCardEntityType, entityId: string) => void;

/** What the lore lookup reads, and where a result opens. */
export interface WorldResearchViewProps {
  campaign: Campaign;
  presentLocationName?: string | null;
  presentNpcs?: NPC[];
  onNavigate?: Go;
}

/** How many entries show before anything is typed, and how many answers at a time. */
const AT_FIRST = 8;
const AT_A_TIME = 12;

/** The kinds whose open row says where else they are mentioned. */
const MENTIONED_KINDS: ReadonlySet<string> = new Set(['npc', 'location', 'faction', 'item']);

/** More answers come at a press, never by scrolling. */
const onlyAtAPress = () => {};

/** An open row's texts in full, with the field the words were found in when it is not one of them. */
const FullText: React.FC<{ entry: LoreEntry; words: string }> = ({ entry, words }) => {
  const line = lineOf(entry, words);
  const texts = line && !entry.about.includes(line.whole) ? [line.label ? `${line.label}: ${line.whole}` : line.whole, ...entry.about] : entry.about;
  return texts.map((text, index) => <p key={index} className="whitespace-pre-wrap text-sm leading-relaxed text-slate-300">{text}</p>);
};

interface LoreRowProps {
  campaign: Campaign;
  entry: LoreEntry;
  words: string;
  onLookUp: (name: string) => void;
  onNavigate?: Go;
}

/** Where an open person, place, faction or item is mentioned: each name goes in the box. */
const Mentions: React.FC<Pick<LoreRowProps, 'campaign' | 'onLookUp'> & { record: NonNullable<LoreEntry['opens']> }> = ({ campaign, record, onLookUp }) => {
  const mentions = MENTIONED_KINDS.has(record.type) ? recordMentions(campaign, record.id, record.type) : [];
  if (mentions.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-slate-400">{MENTIONED_IN}</span>
      {mentions.map(({ id, entityType, name }) => (
        <Button key={`${entityType}:${id}`} variant="ghost" size="sm" onClick={() => onLookUp(name)} className="h-7 px-2.5 text-xs">{name}</Button>
      ))}
    </div>
  );
};

/** One answer. A press opens it where it is, so nobody leaves the table to read the rest. */
const LoreRow: React.FC<LoreRowProps> = ({ campaign, entry, words, onLookUp, onNavigate }) => {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const { title, kind, state, when, about, opens } = entry;
  const line = lineOf(entry, words);
  const preview = line ? [line.label, line.text].filter(Boolean).join(': ') : about.join(' · ');
  return (
    <li className="rounded-xl border border-white/[0.08] bg-slate-800/60">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen(was => !was)}
        className="block w-full space-y-1 rounded-xl p-3 text-left transition-colors hover:bg-white/[0.04] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
      >
        <span className="flex items-center justify-between gap-2">
          <span className="min-w-0 break-words font-serif text-base font-semibold text-amber-100">{title}</span>
          <span className="shrink-0 rounded-full border border-white/10 bg-slate-900/70 px-2 py-0.5 text-[11px] font-medium text-slate-300">
            {state ? `${kind}, ${state}` : kind}
          </span>
        </span>
        {when && <span className="block text-xs text-slate-400">{when}</span>}
        {!open && preview && <span className="line-clamp-3 text-sm leading-relaxed text-slate-300">{preview}</span>}
      </button>
      <div id={bodyId} hidden={!open} className="space-y-2 px-3 pb-3">
        {open && (
          <>
            <FullText entry={entry} words={words} />
            {opens && onNavigate && (
              <p className="text-xs text-slate-400">More on <EntityLink entityType={opens.type} entityId={opens.id} label={title} onNavigate={onNavigate} /></p>
            )}
            {opens && <Mentions campaign={campaign} record={opens} onLookUp={onLookUp} />}
          </>
        )}
      </div>
    </li>
  );
};

/** The live session's lore lookup: what the GM wrote and what came up in play. */
export const WorldResearchView: React.FC<WorldResearchViewProps> = ({
  campaign,
  presentLocationName,
  presentNpcs = [],
  onNavigate,
}) => {
  const [query, setQuery] = useState('');
  const words = query.trim();
  const box = useRef<HTMLInputElement>(null);
  const answers = useRef<HTMLUListElement>(null);

  // Not `autoFocus`: `DialogShell` notes first where focus was, to give it back when the lookup closes.
  useEffect(() => box.current?.focus(), []);

  const entries = useMemo(() => loreEntries(campaign), [campaign]);
  const found = useMemo(() => (words ? lookUp(entries, words) : entries.slice(0, AT_FIRST)), [entries, words]);
  const list = useIncrementalList(found, { threshold: AT_A_TIME, initialCount: AT_A_TIME, pageSize: AT_A_TIME, resetKey: words });

  // The name pressed in an open row may be gone from the list it brings up, so its own row takes the focus.
  const [lookedUp, setLookedUp] = useState(0);
  useLayoutEffect(() => {
    if (lookedUp > 0) answers.current?.querySelector('button')?.focus();
  }, [lookedUp]);
  const lookUpName = (name: string) => {
    setQuery(name);
    setLookedUp(times => times + 1);
  };

  const quickPrompts = useMemo(() => {
    const chips: string[] = [];
    if (presentLocationName) chips.push(presentLocationName);
    for (const npc of presentNpcs.slice(0, 4)) {
      if (npc.name && !chips.includes(npc.name)) chips.push(npc.name);
    }
    return chips;
  }, [presentLocationName, presentNpcs]);

  return (
    <section aria-label="Lore Research" className="space-y-4">
      <div className="space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-[0.16em] text-amber-300/90" htmlFor="session-lore-search">
          Search campaign lore
        </label>
        <div className="relative">
          <Icons.Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            ref={box}
            id="session-lore-search"
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="A name, a lead, something from an old session…"
            aria-label="Search campaign lore"
            className={twMerge(inputBaseClasses, 'w-full pl-9 pr-3 py-2 text-sm')}
          />
        </div>
        {quickPrompts.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-xs text-slate-400">On stage:</span>
            {quickPrompts.map(label => (
              <Button
                key={label}
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setQuery(label)}
                className="h-7 px-2.5 text-xs text-amber-200 hover:text-amber-100"
              >
                {label}
              </Button>
            ))}
          </div>
        )}
      </div>

      {found.length > 0 ? (
        <div>
          <ul ref={answers} className="space-y-2" aria-label="Campaign lore matches">
            {list.visibleItems.map(entry => (
              <LoreRow key={entry.key} campaign={campaign} entry={entry} words={words} onLookUp={lookUpName} onNavigate={onNavigate} />
            ))}
          </ul>
          <IncrementalListFooter {...list} sentinelRef={onlyAtAPress} noun="matches" />
        </div>
      ) : (
        <p className="text-sm italic text-slate-400">
          {words ? `Nothing here matches “${words}”.` : 'Nothing is written in this campaign yet.'}
        </p>
      )}
    </section>
  );
};
