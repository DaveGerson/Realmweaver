/**
 * A place's "Ties and threads": where it sits and who keeps it, and what the rest of the book
 * says of it. Every sentence is a fact a record holds:
 *   - the place it is part of (`parentLocationId`), a choice, and the places inside it
 *     (its `subLocationIds`, and every place whose `parentLocationId` names it; changed on
 *     those places' own pages);
 *   - who keeps it (`controllingFactionId`), a choice, and any faction whose headquarters it is;
 *   - the plots, leads, scenes and mentions (`RecordThreads`; a lead the party has not learned
 *     stands covered).
 */
import React, { useMemo } from 'react';
import type { Campaign, Faction, Location } from '@/types/index';
import { placeAtmosphere } from '@/utils/pageAtmosphere';
import { RecordAtmosphere } from '../record/RecordAtmosphere';
import { RecordChoiceLine } from '../record/RecordChoiceLine';
import { RecordThreads, RecordTies, TieLink, joinNodes, type Navigate } from '../record/RecordTies';
import type { RecordDraft } from '../record/useRecordDraft';

interface PlaceTiesProps {
  draft: RecordDraft<Location>;
  allLocations: Location[];
  allFactions: Faction[];
  campaign?: Campaign;
  onNavigate?: Navigate;
  /** A draft that is not saved yet: nothing in the book can name it. */
  isDraftPreview: boolean;
}

/**
 * The places this one can be part of: not itself, and nothing that sits inside it. The walk up
 * remembers where it has been: imported data can hold a ring of parents, and an unguarded walk
 * would never end.
 */
export function possibleParents(place: Location, allLocations: Location[]): Location[] {
  return allLocations.filter((candidate) => {
    if (candidate.id === place.id) return false;
    const visited = new Set<string>([candidate.id]);
    let current = candidate;
    while (current.parentLocationId) {
      if (current.parentLocationId === place.id) return false;
      if (visited.has(current.parentLocationId)) break;
      visited.add(current.parentLocationId);
      const parent = allLocations.find((other) => other.id === current.parentLocationId);
      if (!parent) break;
      current = parent;
    }
    return true;
  });
}

export const PlaceTies: React.FC<PlaceTiesProps> = ({ draft, allLocations, allFactions, campaign, onNavigate, isDraftPreview }) => {
  const place = draft.form;
  const parent = allLocations.find((other) => other.id === place.parentLocationId);
  const inheritedParentAtmosphere = useMemo(
    () => (parent ? placeAtmosphere(parent, allLocations) : undefined),
    [parent, allLocations],
  );
  // What it holds: the places its own list names, and every place that names it as its parent
  // (the two can disagree in old or imported data; either way the child is shown, never twice).
  // In a preview, a proposed parent can still be unchecked. The wizard supplies the approved child list.
  const inside = allLocations.filter(
    (other) => other.id !== place.id && ((place.subLocationIds || []).includes(other.id) || (!isDraftPreview && other.parentLocationId === place.id)),
  );
  const keeper = allFactions.find((faction) => faction.id === place.controllingFactionId);
  const headquartered = isDraftPreview ? [] : allFactions.filter((faction) => faction.headquartersLocationId === place.id);

  return (
    <RecordTies>
      <RecordChoiceLine
        label="Part of"
        prompt="Part of a larger place?"
        value={place.parentLocationId || undefined}
        options={possibleParents(place, allLocations)}
        resetOn={place.id}
        onChoose={(id) => draft.writeNow({ parentLocationId: id })}
      >
        {parent && (
          <p>
            Part of <TieLink type="location" id={parent.id} name={parent.name} onNavigate={onNavigate} />.
          </p>
        )}
      </RecordChoiceLine>
      {inside.length > 0 && (
        <p data-tie="holds">
          Holds{' '}
          {joinNodes(inside.map((other) => <TieLink key={other.id} type="location" id={other.id} name={other.name} onNavigate={onNavigate} />))}.
        </p>
      )}
      <RecordChoiceLine
        label="Kept by"
        prompt="Who keeps it?"
        value={place.controllingFactionId || undefined}
        options={allFactions}
        resetOn={place.id}
        onChoose={(id) => draft.writeNow({ controllingFactionId: id })}
      >
        {keeper && (
          <p>
            Kept by <TieLink type="faction" id={keeper.id} name={keeper.name} onNavigate={onNavigate} />.
          </p>
        )}
      </RecordChoiceLine>
      {headquartered.map((faction) => (
        <p key={faction.id}>
          Headquarters of <TieLink type="faction" id={faction.id} name={faction.name} onNavigate={onNavigate} />.
        </p>
      ))}
      {!isDraftPreview && (
        <RecordThreads campaign={campaign} recordId={place.id} recordType="location" onNavigate={onNavigate} sceneWords="The setting of" />
      )}
      <RecordAtmosphere
        draft={draft}
        parentName={parent?.name}
        inherited={inheritedParentAtmosphere}
      />
    </RecordTies>
  );
};
