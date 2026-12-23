/**
 * What zones are like and how far apart they are, in the GM's words, read-only. The prepared fight and the Combat
 * Tracker show it to the GM, and so do the drafts at a place's battlefield.
 */
import React from 'react';
import { twMerge } from 'tailwind-merge';
import type { PlaceZone, ZoneWay } from '@/utils/placeZones';

/** Whether there is more to say of a zone than its name. */
export const hasZoneNotes = ({ tags, ground, leadsTo, reachedFrom }: PlaceZone): boolean =>
  !!ground || tags.length > 0 || leadsTo.length > 0 || reachedFrom.length > 0;

type NameOf = (id: string) => string;

/** The ways out of a zone and the drops into it. A way with words only at its far end is told as it is written there. */
function wayLines({ leadsTo, reachedFrom }: PlaceZone, nameOf: NameOf): string[] {
  const there = ({ to, back }: ZoneWay) => `${nameOf(to)}${back ? '' : ' (one way)'}`;
  const bare = leadsTo.filter(way => !way.words && !way.theirs).map(there);
  return [
    ...leadsTo.filter(way => way.words || way.theirs).map(way => (
      way.words ? `To ${there(way)}: ${way.words}` : `From ${nameOf(way.to)}: ${way.theirs}`
    )),
    ...(bare.length > 0 ? [`To ${bare.join(', ')}`] : []),
    ...reachedFrom.map(({ from, words }) => `From ${nameOf(from)} (one way)${words && `: ${words}`}`),
  ];
}

const NOTE_LOOKS = {
  form: { name: 'font-medium text-slate-100', tags: 'text-slate-400', ground: 'text-slate-200' },
  page: { name: 'font-semibold', tags: 'text-rw-soft', ground: undefined },
};

/** One zone: its name and tags, its ground and its ways, a line each. `look="page"` is for the illustrated page. */
export const ZoneNote: React.FC<{ zone: PlaceZone; nameOf: NameOf; look?: keyof typeof NOTE_LOOKS }> = ({ zone, nameOf, look = 'form' }) => (
  <>
    <p>
      <span className={NOTE_LOOKS[look].name}>{zone.label}</span>
      {zone.tags.length > 0 && <span className={NOTE_LOOKS[look].tags}> ({zone.tags.join(', ')})</span>}
    </p>
    {zone.ground && <p className={NOTE_LOOKS[look].ground}>{zone.ground}</p>}
    {wayLines(zone, nameOf).map(line => <p key={line}>{line}</p>)}
  </>
);

interface ZoneNotesProps {
  /** Every zone of the fight. */
  zones: PlaceZone[];
  className?: string;
}

/** Each zone that has more than a name, with its tags, its ground and its ways. */
export const ZoneNotes: React.FC<ZoneNotesProps> = ({ zones, className }) => {
  const nameOf = (id: string) => zones.find(zone => zone.id === id)?.label ?? '';
  return (
    <ul aria-label="What the zones are like" className={twMerge('space-y-2.5', className)}>
      {zones.filter(hasZoneNotes).map(zone => (
        <li key={zone.id} className="space-y-0.5 break-words border-l-2 border-white/10 pl-3 text-sm leading-relaxed text-slate-300">
          <ZoneNote zone={zone} nameOf={nameOf} />
        </li>
      ))}
    </ul>
  );
};
