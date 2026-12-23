import React, { useMemo } from 'react';
import { Icons } from './Icons';
import { quietChipClasses } from './fieldStyles';
import { numberSharedNames } from './linkSuggestions';
import { getMatchingEngine } from '../../services/linking/engineRegistry';
import { expandAmbiguousMatch } from '../../services/linking/matchingEngine';
import type { EntityCandidate, EntityMatch } from '../../services/linking/matchingEngine';

// ─── Re-export EntityMatch for consumers ─────────────────────────────────────
export type { EntityMatch };

// ─── Detection Function (exported for testing) ────────────────────────────────

function ambiguityNote(match: EntityMatch): string {
  const n = match.candidates?.length ?? 0;
  return match.ambiguous && n > 1 ? ` (ambiguous — ${n} entities share this name)` : '';
}

/** Find NPCs and locations mentioned in scene prose that are not yet linked or mentioned. */
export function findUnlinkedEntities(
  readAloudText: string,
  gmNotes: string,
  currentNpcIds: string[],
  currentLocationId: string | null,
  allNpcs: EntityCandidate[],
  allLocations: EntityCandidate[],
  mentionedEntityIds?: string[],
): { npcs: EntityMatch[]; locations: EntityMatch[] } {
  const combinedText = [readAloudText, gmNotes].filter(Boolean).join(' ');
  if (!combinedText.trim()) {
    return { npcs: [], locations: [] };
  }

  const engine = getMatchingEngine();

  // Find NPC matches, filter out already-linked, deduplicate by entityId
  // An ambiguous span (two NPCs both named "Marcus") is expanded into one
  // entry per candidate so the GM chooses, instead of the engine silently
  // picking by array order.
  const npcMatches = engine.findMatches(combinedText, allNpcs).flatMap(expandAmbiguousMatch);
  const seenNpcIds = new Set(mentionedEntityIds);
  const unlinkedNpcs: EntityMatch[] = [];
  for (const match of npcMatches) {
    if (!currentNpcIds.includes(match.entityId) && !seenNpcIds.has(match.entityId)) {
      seenNpcIds.add(match.entityId);
      unlinkedNpcs.push(match);
    }
  }

  // Find location matches, filter out already-linked, deduplicate by entityId
  const locationMatches = engine.findMatches(combinedText, allLocations).flatMap(expandAmbiguousMatch);
  const seenLocationIds = new Set(mentionedEntityIds);
  const unlinkedLocations: EntityMatch[] = [];
  for (const match of locationMatches) {
    if (match.entityId !== currentLocationId && !seenLocationIds.has(match.entityId)) {
      seenLocationIds.add(match.entityId);
      unlinkedLocations.push(match);
    }
  }

  return { npcs: unlinkedNpcs, locations: unlinkedLocations };
}

// ─── Component ────────────────────────────────────────────────────────────────

interface SceneSmartLinkBarProps {
  readAloudText: string;
  gmNotes: string;
  currentNpcIds: string[];
  currentLocationId: string | null;
  allNpcs: EntityCandidate[];
  allLocations: EntityCandidate[];
  mentionedEntityIds?: string[];
  onAddNpc: (npcId: string) => void;
  onSetLocation: (locationId: string) => void;
}

/** Quiet inline strip of detected unlinked NPCs and locations for one-tap scene linking. */
export const SceneSmartLinkBar: React.FC<SceneSmartLinkBarProps> = ({
  readAloudText,
  gmNotes,
  currentNpcIds,
  currentLocationId,
  allNpcs,
  allLocations,
  mentionedEntityIds,
  onAddNpc,
  onSetLocation,
}) => {
  const currentNpcKey = currentNpcIds.join('\x00');
  const mentionedKey = mentionedEntityIds?.join('\x00') ?? '';

  const detected = useMemo(
    () =>
      findUnlinkedEntities(
        readAloudText,
        gmNotes,
        currentNpcKey ? currentNpcKey.split('\x00') : [],
        currentLocationId,
        allNpcs,
        allLocations,
        mentionedKey ? mentionedKey.split('\x00') : undefined,
      ),
    [
      readAloudText,
      gmNotes,
      currentNpcKey,
      currentLocationId,
      allNpcs,
      allLocations,
      mentionedKey,
    ],
  );

  // Numbered from the whole roster, so linking one "Marcus" never renumbers the next.
  const npcLabel = useMemo(() => numberSharedNames(allNpcs), [allNpcs]);
  const locationLabel = useMemo(() => numberSharedNames(allLocations), [allLocations]);

  if (detected.npcs.length === 0 && detected.locations.length === 0) {
    return null;
  }

  const hasAmbiguous = detected.npcs.some(m => m.ambiguous) || detected.locations.some(m => m.ambiguous);

  // Quiet suggestion chips (the shared `quietChipClasses`: hairline pill, gold
  // edge on hover) in a quiet hairline row — suggestions, not calls to action.
  // Only the small icon carries the entity accent (NPC gold, location emerald).
  return (
    <div
      role="region"
      aria-label="Detected unlinked entities"
      className="flex flex-wrap items-center gap-2 px-3 py-2.5 mb-2 rounded-xl border border-white/[0.07] bg-white/[0.025] text-xs"
    >
      <span className="flex items-center gap-1 text-slate-300 font-medium shrink-0">
        <Icons.Sparkles className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
        Detected:
      </span>

      {detected.npcs.map(match => {
        const displayName = npcLabel(match);
        const note = ambiguityNote(match);
        const accessibleLabel = `Add NPC: ${displayName}${note}`;
        return (
          <button
            key={match.entityId}
            type="button"
            onClick={() => onAddNpc(match.entityId)}
            className={`${quietChipClasses} gap-1.5 pointer-coarse:min-h-11 ${
              match.ambiguous ? 'border-amber-400/35 bg-amber-400/[0.06]' : ''
            }`}
            title={accessibleLabel}
            aria-label={accessibleLabel}
          >
            <Icons.NPCs className="w-3 h-3 flex-shrink-0 text-amber-300" aria-hidden="true" />
            <span>{displayName}</span>
            {match.ambiguous && <span className="text-amber-300">· shared</span>}
            <Icons.Plus className="w-3 h-3 flex-shrink-0 text-slate-400" aria-hidden="true" />
          </button>
        );
      })}

      {detected.locations.map(match => {
        const displayName = locationLabel(match);
        const note = ambiguityNote(match);
        const accessibleLabel = `Set location: ${displayName}${note}`;
        return (
          <button
            key={match.entityId}
            type="button"
            onClick={() => onSetLocation(match.entityId)}
            className={`${quietChipClasses} gap-1.5 pointer-coarse:min-h-11 ${
              match.ambiguous ? 'border-amber-400/35 bg-amber-400/[0.06]' : ''
            }`}
            title={accessibleLabel}
            aria-label={accessibleLabel}
          >
            <Icons.MapPin className="w-3 h-3 flex-shrink-0 text-emerald-300" aria-hidden="true" />
            <span>{displayName}</span>
            {match.ambiguous && <span className="text-amber-300">· shared</span>}
            <Icons.Plus className="w-3 h-3 flex-shrink-0 text-slate-400" aria-hidden="true" />
          </button>
        );
      })}

      {hasAmbiguous && (
        <span className="text-amber-200/90">
          Shared names need a manual pick.
        </span>
      )}
    </div>
  );
};
