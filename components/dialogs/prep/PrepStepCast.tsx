import React, { useDeferredValue, useMemo } from 'react';
import { twMerge } from 'tailwind-merge';
import type { Adventure, Campaign, Location, NPC } from '@/types/index';
import { useEntitySearch } from '@/hooks/useEntitySearch';
import { Icons } from '@/components/common/Icons';
import { inputBaseClasses } from '@/components/common/Textarea';
import { EYEBROW_CLASSES, FOCUS_RING, STEP_LEDE_CLASSES, STEP_TITLE_CLASSES } from './PrepStepScenes';

/** A pool no longer than this is listed whole; a longer one waits for a name. */
const LISTED_WHOLE = 8;

const rosterToggleClasses = (isActive: boolean) =>
  twMerge(
    'flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg transition-colors md:h-8 md:w-8',
    FOCUS_RING,
    isActive
      ? 'text-slate-400 hover:bg-red-500/10 hover:text-red-300'
      : 'text-emerald-300 hover:bg-emerald-400/10',
  );

const extraRowClasses = (isAdded: boolean) =>
  twMerge(
    'flex min-h-10 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors md:min-h-0',
    FOCUS_RING,
    isAdded
      ? 'bg-amber-400/[0.08] text-amber-100 ring-1 ring-inset ring-amber-300/30'
      : 'text-slate-300 hover:bg-white/[0.04] hover:text-slate-100',
  );

type CastRecord = NPC | Location;
type ToggleCast = (id: string, wasAutoLinked: boolean) => void;

/** What the step says and shows for people, and for places. */
const KINDS = {
  npc: {
    heading: 'NPCs',
    HeadingIcon: Icons.NPCs,
    RowIcon: Icons.NPCs,
    iconClass: 'text-amber-300',
    discClass: 'bg-amber-400/10 ring-amber-400/25',
    search: 'Search NPCs to add',
    noMatch: 'No NPCs match your search.',
    noneInScenes: 'No NPCs from selected scenes — add anyone who might turn up below.',
    noneAtAll: 'Nobody in your world yet.',
    others: (count: number) => `Type a name to add one of your other ${count} people.`,
  },
  location: {
    heading: 'Locations',
    HeadingIcon: Icons.Locations,
    RowIcon: Icons.MapPin,
    iconClass: 'text-emerald-300',
    discClass: 'bg-emerald-400/10 ring-emerald-400/25',
    search: 'Search locations to add',
    noMatch: 'No locations match your search.',
    noneInScenes: 'No locations from selected scenes — add the places tonight might go below.',
    noneAtAll: 'No places in your world yet.',
    others: (count: number) => `Type a name to add one of your other ${count} places.`,
  },
};
type CastKind = typeof KINDS.npc;

interface RosterRowProps {
  kind: CastKind;
  record: CastRecord;
  isFromScene: boolean;
  isActive: boolean;
  onToggle: ToggleCast;
}

function RosterRow({ kind, record, isFromScene, isActive, onToggle }: RosterRowProps) {
  const { RowIcon } = kind;
  const action = isActive ? 'Remove from session' : 'Add back to session';
  return (
    // `rounded-lg` is load-bearing: the curation test finds this row by it.
    <div
      className={twMerge(
        'flex items-center gap-3 rounded-lg border p-3 transition-opacity',
        isActive ? 'border-white/[0.07] bg-white/[0.025]' : 'border-white/[0.05] bg-transparent',
      )}
    >
      <span
        className={twMerge('flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full ring-1 ring-inset', kind.discClass, !isActive && 'opacity-50')}
        aria-hidden="true"
      >
        <RowIcon className={twMerge('h-3.5 w-3.5', kind.iconClass)} />
      </span>
      <div className={twMerge('min-w-0 flex-1', !isActive && 'opacity-50')}>
        <p className="truncate font-serif text-[15px] text-slate-100">{record.name}</p>
        {record.description && <p className="truncate text-xs text-slate-400">{record.description}</p>}
      </div>
      {isFromScene && <span className="flex-shrink-0 text-[10px] uppercase tracking-wider text-slate-500">auto</span>}
      <button
        type="button"
        onClick={() => onToggle(record.id, isFromScene)}
        className={rosterToggleClasses(isActive)}
        title={action}
        aria-label={`${action}: ${record.name}`}
      >
        {isActive ? <Icons.Minus className="h-4 w-4" /> : <Icons.Plus className="h-4 w-4" />}
      </button>
    </div>
  );
}

interface AddListProps {
  kind: CastKind;
  pool: CastRecord[];
  addedIds: ReadonlySet<string>;
  onToggle: ToggleCast;
}

/** Everyone, or everywhere, no chosen scene brings along, found by any of their names. */
function AddList({ kind, pool, addedIds, onToggle }: AddListProps) {
  const { filteredEntities, searchTerm, setSearchTerm } = useEntitySearch(pool, ['name', 'aliases', 'description']);
  const isListed = useDeferredValue(searchTerm).trim() !== '' || pool.length <= LISTED_WHOLE;
  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Icons.Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder={`${kind.search}...`}
          aria-label={kind.search}
          className={`${inputBaseClasses} w-full py-2 pl-9 pr-3 text-sm`}
        />
      </div>
      {!isListed && <p className="px-1 text-sm text-slate-400">{kind.others(pool.filter((record) => !addedIds.has(record.id)).length)}</p>}
      {isListed && filteredEntities.length === 0 && <p className="px-1 text-sm italic text-slate-400">{kind.noMatch}</p>}
      {isListed && filteredEntities.map((record) => {
        const isAdded = addedIds.has(record.id);
        return (
          <button
            type="button"
            key={record.id}
            onClick={() => onToggle(record.id, false)}
            aria-pressed={isAdded}
            className={extraRowClasses(isAdded)}
          >
            {isAdded ? (
              <Icons.Check className="h-3.5 w-3.5 flex-shrink-0 text-amber-300" aria-hidden="true" />
            ) : (
              <Icons.Plus className="h-3.5 w-3.5 flex-shrink-0 text-slate-400" aria-hidden="true" />
            )}
            <span className="truncate">{record.name}</span>
          </button>
        );
      })}
    </div>
  );
}

interface CastSectionProps {
  kind: CastKind;
  /** Every person, or place, in the campaign. */
  records: CastRecord[];
  /** Tonight's, with those taken out still among them. */
  roster: ReadonlyArray<CastRecord>;
  sceneLinkedIds: ReadonlySet<string>;
  activeIds: ReadonlySet<string>;
  addedIds: ReadonlySet<string>;
  hasScenes: boolean;
  onToggle: ToggleCast;
}

function CastSection({ kind, records, roster, sceneLinkedIds, activeIds, addedIds, hasScenes, onToggle }: CastSectionProps) {
  const { HeadingIcon } = kind;
  const pool = useMemo(() => records.filter((record) => !sceneLinkedIds.has(record.id)), [records, sceneLinkedIds]);
  const count = roster.filter((record) => activeIds.has(record.id)).length;
  const emptyLine = (hasScenes && kind.noneInScenes) || (pool.length === 0 && kind.noneAtAll);
  return (
    <div>
      <h4 className={twMerge(EYEBROW_CLASSES, 'mb-2')}>
        <HeadingIcon className={twMerge('h-3.5 w-3.5', kind.iconClass)} aria-hidden="true" /> {kind.heading} <span className="tabular-nums">({count})</span>
      </h4>
      <div className="mb-3 space-y-2">
        {roster.map((record) => (
          <RosterRow
            key={record.id}
            kind={kind}
            record={record}
            isFromScene={sceneLinkedIds.has(record.id)}
            isActive={activeIds.has(record.id)}
            onToggle={onToggle}
          />
        ))}
        {roster.length === 0 && emptyLine && <p className="text-sm italic text-slate-400">{emptyLine}</p>}
      </div>
      {pool.length > 0 && <AddList kind={kind} pool={pool} addedIds={addedIds} onToggle={onToggle} />}
    </div>
  );
}

function MissingReferences({ npcIds, locationIds }: { npcIds: string[]; locationIds: string[] }) {
  const missing = [...npcIds.map((id) => ({ id, label: 'NPC' })), ...locationIds.map((id) => ({ id, label: 'Location' }))];
  if (missing.length === 0) return null;
  return (
    <div className="space-y-1 rounded-xl border border-red-400/30 bg-red-500/10 p-3.5">
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-red-200">
        <Icons.AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> Missing References
      </p>
      {missing.map(({ id, label }) => (
        <p key={`${label}-${id}`} className="break-all text-xs text-red-200/90">
          {label} ID <code className="rounded bg-red-500/10 px-1 font-mono">{id}</code> not found in campaign.
        </p>
      ))}
    </div>
  );
}

/** What the people and places step reads and changes. */
export interface PrepStepCastProps {
  campaign: Campaign;
  cast: SessionCast;
  extraNpcIds: ReadonlySet<string>;
  extraLocationIds: ReadonlySet<string>;
  /** Whether any scene is chosen for tonight, so people and places can come from one. */
  hasScenes: boolean;
  onToggleNpc: ToggleCast;
  onToggleLocation: ToggleCast;
}

/** Who might turn up tonight, and where it might go. */
export const PrepStepCast: React.FC<PrepStepCastProps> = ({ campaign, cast, extraNpcIds, extraLocationIds, hasScenes, onToggleNpc, onToggleLocation }) => (
  <div className="space-y-6">
    <div>
      <h3 className={STEP_TITLE_CLASSES}>NPCs &amp; Locations</h3>
      <p className={STEP_LEDE_CLASSES}>
        {hasScenes
          ? 'These are gathered automatically from your selected scenes. Add or remove as needed.'
          : 'Add anyone and anywhere you expect tonight. It\'s only a reminder; you can go off it.'}
      </p>
    </div>

    <MissingReferences
      npcIds={cast.resolvedNpcs.filter((r) => r.npc === null).map((r) => r.id)}
      locationIds={cast.resolvedLocations.filter((r) => r.loc === null).map((r) => r.id)}
    />

    <CastSection
      kind={KINDS.npc}
      records={campaign.npcs}
      roster={cast.rosterNpcs}
      sceneLinkedIds={cast.sceneLinkedNpcIds}
      activeIds={cast.activeNpcIds}
      addedIds={extraNpcIds}
      hasScenes={hasScenes}
      onToggle={onToggleNpc}
    />
    <CastSection
      kind={KINDS.location}
      records={campaign.locations}
      roster={cast.rosterLocations}
      sceneLinkedIds={cast.sceneLinkedLocationIds}
      activeIds={cast.activeLocationIds}
      addedIds={extraLocationIds}
      hasScenes={hasScenes}
      onToggle={onToggleLocation}
    />
  </div>
);

/** Tonight's ids after the GM's additions and removals, and the records of all of them, removed or not. */
function curate<T extends CastRecord>(records: T[], linked: ReadonlySet<string>, extra: ReadonlySet<string>, removed: ReadonlySet<string>) {
  const everyId = [...new Set([...linked, ...extra])];
  const active = new Set(everyId.filter((id) => !removed.has(id)));
  const find = (id: string) => records.find((record) => record.id === id) ?? null;
  return {
    active,
    resolved: [...active].map((id) => ({ id, record: find(id) })),
    roster: everyId.map(find).filter((record): record is T => record !== null),
  };
}

/** Who and where the chosen scenes and the GM's own changes put in tonight's session. */
export function deriveSessionCast(params: {
  campaign: Campaign;
  selectedAdventure: Adventure | null;
  selectedSceneIds: ReadonlySet<string>;
  extraNpcIds: ReadonlySet<string>;
  removedNpcIds: ReadonlySet<string>;
  extraLocationIds: ReadonlySet<string>;
  removedLocationIds: ReadonlySet<string>;
}) {
  const { campaign, selectedAdventure, selectedSceneIds } = params;
  const scenes = (selectedAdventure?.scenes ?? []).filter((s) => selectedSceneIds.has(s.id));
  const sceneLinkedNpcIds = new Set(scenes.flatMap((s) => s.npcIds));
  const sceneLinkedLocationIds = new Set(scenes.flatMap((s) => (s.locationId ? [s.locationId] : [])));
  const npcs = curate(campaign.npcs, sceneLinkedNpcIds, params.extraNpcIds, params.removedNpcIds);
  const locations = curate(campaign.locations, sceneLinkedLocationIds, params.extraLocationIds, params.removedLocationIds);
  return {
    sceneLinkedNpcIds,
    sceneLinkedLocationIds,
    activeNpcIds: npcs.active,
    activeLocationIds: locations.active,
    /** Everyone and everywhere on the step, with those taken out still among them. */
    rosterNpcs: npcs.roster,
    rosterLocations: locations.roster,
    resolvedNpcs: npcs.resolved.map(({ id, record }) => ({ id, npc: record })),
    resolvedLocations: locations.resolved.map(({ id, record }) => ({ id, loc: record })),
    resolvedNpcCount: npcs.resolved.filter((r) => r.record !== null).length,
    resolvedLocationCount: locations.resolved.filter((r) => r.record !== null).length,
  };
}

/** Tonight's people and places, as `deriveSessionCast` works them out. */
export type SessionCast = ReturnType<typeof deriveSessionCast>;
