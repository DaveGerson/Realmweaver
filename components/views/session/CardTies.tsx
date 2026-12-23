/**
 * What the campaign already ties to the people and the place on stage, as short lines on their
 * cards: where they are mentioned, what they carry, what is kept there. Every tie is one a record
 * stores (`recordMentions`, `itemsHeldBy`); a line with nothing to say is left out.
 */
import React, { useState } from 'react';
import type { Campaign, Item, Location } from '@/types';
import { Button } from '@/components/common/Button';
import { EntityLink } from '@/components/common/EntityLink';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { itemsHeldBy, recordMentions, type BacklinkEntry } from '@/utils/backlinkUtils';

type Go = (entityType: QuickCardEntityType, entityId: string) => void;

/** How many mentions a card names before "and N more". */
const MENTIONS_SHOWN = 3;

/** One labelled line. The label looks as the card's "Voice" does. */
const Line: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <p className="mt-1.5 text-[13px] leading-snug text-slate-300">
    <span className="mr-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">{label}</span>
    {children}
  </p>
);

/** Another record's name: a link where the screen can go there, plain words where it cannot. */
const Name: React.FC<{ entry: BacklinkEntry; onNavigate?: Go }> = ({ entry, onNavigate }) => onNavigate
  ? (
    <EntityLink
      entityType={entry.entityType as QuickCardEntityType}
      entityId={entry.id}
      label={entry.name}
      onNavigate={onNavigate}
      className="pointer-coarse:leading-10"
    />
  )
  : <>{entry.name}</>;

/** Things in a row. Each keeps its own mark beside it, so no line starts with a comma. */
const Listed: React.FC<{ children: React.ReactNode[]; mark?: string }> = ({ children, mark = ',' }) => (
  <>
    {children.map((child, index) => (
      <React.Fragment key={index}>
        <span className="inline-block">{child}{index < children.length - 1 && mark}</span>{' '}
      </React.Fragment>
    ))}
  </>
);

const itemEntry = (item: Item): BacklinkEntry => ({ id: item.id, name: item.name, entityType: 'item', relationshipLabel: '' });

interface TiesProps {
  campaign: Campaign;
  onNavigate?: Go;
}

/** "Mentioned in": the first few records that mention this one, and a button for the rest. */
const Mentions: React.FC<TiesProps & { id: string; type: 'npc' | 'location' }> = ({ campaign, id, type, onNavigate }) => {
  const [all, setAll] = useState(false);
  const mentions = recordMentions(campaign, id, type);
  if (mentions.length === 0) return null;
  const shown = all ? mentions : mentions.slice(0, MENTIONS_SHOWN);
  return (
    <Line label="Mentioned in">
      <Listed>
        {shown.map(entry => <Name key={entry.id} entry={entry} onNavigate={onNavigate} />)}
      </Listed>
      {/* One button for both states, so the keyboard stays on it when it is pressed. */}
      {mentions.length > MENTIONS_SHOWN && (
        <Button variant="ghost" size="sm" aria-expanded={all} onClick={() => setAll(was => !was)} className="h-7 px-1.5 text-xs">
          {all ? 'show fewer' : `and ${mentions.length - MENTIONS_SHOWN} more`}
        </Button>
      )}
    </Line>
  );
};

/** A person's lines: where they are mentioned and what they carry. */
export const PersonTies: React.FC<TiesProps & { npcId: string }> = ({ npcId, ...ties }) => {
  const carried = itemsHeldBy(ties.campaign, npcId);
  return (
    <>
      <Mentions id={npcId} type="npc" {...ties} />
      {carried.length > 0 && (
        <Line label="Carries">
          <Listed>{carried.map(item => <Name key={item.id} entry={itemEntry(item)} onNavigate={ties.onNavigate} />)}</Listed>
        </Line>
      )}
    </>
  );
};

/** A place's lines: the items kept there with the place's own finds, and where it is mentioned. */
export const PlaceTies: React.FC<TiesProps & { place: Location }> = ({ place, ...ties }) => {
  const finds = (place.loot ?? []).map(find => find.description?.trim()).filter(Boolean);
  const kept = [
    ...itemsHeldBy(ties.campaign, place.id).map(item => <Name key={item.id} entry={itemEntry(item)} onNavigate={ties.onNavigate} />),
    ...finds,
  ];
  // A find is the GM's own sentence and may hold commas, so these are set apart with semicolons.
  return (
    <>
      {kept.length > 0 && <Line label="Kept here"><Listed mark=";">{kept}</Listed></Line>}
      <Mentions id={place.id} type="location" {...ties} />
    </>
  );
};

/** How a person looks, in a few lines: their quick card and their page hold the rest. */
export const PersonLook: React.FC<{ description?: string }> = ({ description }) => (
  description?.trim() ? <p className="mt-1.5 line-clamp-3 text-[13px] leading-snug text-slate-300">{description}</p> : null
);
