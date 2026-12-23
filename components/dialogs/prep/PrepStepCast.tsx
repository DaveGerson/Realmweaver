import React, { useMemo } from 'react';
import { twMerge } from 'tailwind-merge';
import type { Adventure, Campaign, Location, NPC } from '@/types/index';
import { useEntitySearch } from '@/hooks/useEntitySearch';
import { Icons } from '@/components/common/Icons';
import { inputBaseClasses } from '@/components/common/Textarea';
import { EYEBROW_CLASSES, FOCUS_RING, STEP_LEDE_CLASSES, STEP_TITLE_CLASSES } from './PrepStepScenes';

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

export interface PrepStepCastProps {
  campaign: Campaign;
  sceneLinkedNpcIds: ReadonlySet<string>;
  sceneLinkedLocationIds: ReadonlySet<string>;
  activeNpcIds: ReadonlySet<string>;
  activeLocationIds: ReadonlySet<string>;
  extraNpcIds: ReadonlySet<string>;
  extraLocationIds: ReadonlySet<string>;
  resolvedNpcs: ReadonlyArray<{ npc: NPC | null; id: string }>;
  resolvedLocations: ReadonlyArray<{ loc: Location | null; id: string }>;
  onToggleNpc: (id: string, wasAutoLinked: boolean) => void;
  onToggleLocation: (id: string, wasAutoLinked: boolean) => void;
}

export const PrepStepCast: React.FC<PrepStepCastProps> = ({
  campaign,
  sceneLinkedNpcIds,
  sceneLinkedLocationIds,
  activeNpcIds,
  activeLocationIds,
  extraNpcIds,
  extraLocationIds,
  resolvedNpcs,
  resolvedLocations,
  onToggleNpc,
  onToggleLocation,
}) => {
  const missingNpcs = resolvedNpcs.filter((r) => r.npc === null);
  const missingLocations = resolvedLocations.filter((r) => r.loc === null);
  const resolvedNpcCount = resolvedNpcs.filter((r) => r.npc !== null).length;
  const resolvedLocationCount = resolvedLocations.filter((r) => r.loc !== null).length;

  const extraNpcPool = useMemo(
    () => campaign.npcs.filter((n) => !sceneLinkedNpcIds.has(n.id)),
    [campaign.npcs, sceneLinkedNpcIds],
  );
  const extraLocationPool = useMemo(
    () => campaign.locations.filter((l) => !sceneLinkedLocationIds.has(l.id)),
    [campaign.locations, sceneLinkedLocationIds],
  );

  const {
    filteredEntities: filteredExtraNpcs,
    searchTerm: npcSearchTerm,
    setSearchTerm: setNpcSearchTerm,
  } = useEntitySearch(extraNpcPool, ['name', 'description']);

  const {
    filteredEntities: filteredExtraLocations,
    searchTerm: locationSearchTerm,
    setSearchTerm: setLocationSearchTerm,
  } = useEntitySearch(extraLocationPool, ['name', 'description']);

  return (
    <div className="space-y-6">
      <div>
        <h3 className={STEP_TITLE_CLASSES}>NPCs &amp; Locations</h3>
        <p className={STEP_LEDE_CLASSES}>These are gathered automatically from your selected scenes. Add or remove as needed.</p>
      </div>

      {(missingNpcs.length > 0 || missingLocations.length > 0) && (
        <div className="space-y-1 rounded-xl border border-red-400/30 bg-red-500/10 p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-red-200">
            <Icons.AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> Missing References
          </p>
          {missingNpcs.map((r) => (
            <p key={r.id} className="break-all text-xs text-red-200/90">
              NPC ID <code className="rounded bg-red-500/10 px-1 font-mono">{r.id}</code> not found in campaign.
            </p>
          ))}
          {missingLocations.map((r) => (
            <p key={r.id} className="break-all text-xs text-red-200/90">
              Location ID <code className="rounded bg-red-500/10 px-1 font-mono">{r.id}</code> not found in campaign.
            </p>
          ))}
        </div>
      )}

      {/* NPCs */}
      <div>
        <h4 className={twMerge(EYEBROW_CLASSES, 'mb-2')}>
          <Icons.NPCs className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" /> NPCs <span className="tabular-nums">({resolvedNpcCount})</span>
        </h4>
        <div className="mb-3 space-y-2">
          {resolvedNpcs.filter((r) => r.npc !== null).map(({ npc, id }) => {
            const wasAuto = sceneLinkedNpcIds.has(id);
            const isActive = activeNpcIds.has(id);
            return (
              // `rounded-lg` is load-bearing: the curation test finds this row by it.
              <div
                key={id}
                className={twMerge(
                  'flex items-center gap-3 rounded-lg border p-3 transition-opacity',
                  isActive ? 'border-white/[0.07] bg-white/[0.025]' : 'border-white/[0.05] bg-transparent opacity-50',
                )}
              >
                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-amber-400/10 ring-1 ring-inset ring-amber-400/25" aria-hidden="true">
                  <Icons.NPCs className="h-3.5 w-3.5 text-amber-300" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-[15px] text-slate-100">{npc!.name}</p>
                  {npc!.description && <p className="truncate text-xs text-slate-400">{npc!.description}</p>}
                </div>
                {wasAuto && <span className="flex-shrink-0 text-[10px] uppercase tracking-wider text-slate-500">auto</span>}
                <button
                  type="button"
                  onClick={() => onToggleNpc(id, wasAuto)}
                  className={rosterToggleClasses(isActive)}
                  title={isActive ? 'Remove from session' : 'Add back to session'}
                  aria-label={`${isActive ? 'Remove from session' : 'Add back to session'}: ${npc!.name}`}
                >
                  {isActive ? <Icons.Minus className="h-4 w-4" /> : <Icons.Plus className="h-4 w-4" />}
                </button>
              </div>
            );
          })}
          {resolvedNpcCount === 0 && (
            <p className="text-sm italic text-slate-400">No NPCs from selected scenes — add anyone who might turn up below.</p>
          )}
        </div>

        {extraNpcPool.length > 0 && (
          <div className="space-y-1.5">
            <div className="relative">
              <Icons.Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <input
                type="text"
                value={npcSearchTerm}
                onChange={(e) => setNpcSearchTerm(e.target.value)}
                placeholder="Search NPCs to add..."
                aria-label="Search NPCs to add"
                className={`${inputBaseClasses} w-full py-2 pl-9 pr-3 text-sm`}
              />
            </div>
            {filteredExtraNpcs.length === 0 ? (
              <p className="px-1 text-sm italic text-slate-400">No NPCs match your search.</p>
            ) : (
              filteredExtraNpcs.map((npc) => {
                const isAdded = extraNpcIds.has(npc.id);
                return (
                  <button
                    type="button"
                    key={npc.id}
                    onClick={() => onToggleNpc(npc.id, false)}
                    aria-pressed={isAdded}
                    className={extraRowClasses(isAdded)}
                  >
                    {isAdded ? (
                      <Icons.Check className="h-3.5 w-3.5 flex-shrink-0 text-amber-300" aria-hidden="true" />
                    ) : (
                      <Icons.Plus className="h-3.5 w-3.5 flex-shrink-0 text-slate-400" aria-hidden="true" />
                    )}
                    <span className="truncate">{npc.name}</span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Locations */}
      <div>
        <h4 className={twMerge(EYEBROW_CLASSES, 'mb-2')}>
          <Icons.Locations className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" /> Locations <span className="tabular-nums">({resolvedLocationCount})</span>
        </h4>
        <div className="mb-3 space-y-2">
          {resolvedLocations.filter((r) => r.loc !== null).map(({ loc, id }) => {
            const wasAuto = sceneLinkedLocationIds.has(id);
            const isActive = activeLocationIds.has(id);
            return (
              <div
                key={id}
                className={twMerge(
                  'flex items-center gap-3 rounded-lg border p-3 transition-opacity',
                  isActive ? 'border-white/[0.07] bg-white/[0.025]' : 'border-white/[0.05] bg-transparent opacity-50',
                )}
              >
                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-emerald-400/10 ring-1 ring-inset ring-emerald-400/25" aria-hidden="true">
                  <Icons.MapPin className="h-3.5 w-3.5 text-emerald-300" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-[15px] text-slate-100">{loc!.name}</p>
                  {loc!.description && <p className="truncate text-xs text-slate-400">{loc!.description}</p>}
                </div>
                {wasAuto && <span className="flex-shrink-0 text-[10px] uppercase tracking-wider text-slate-500">auto</span>}
                <button
                  type="button"
                  onClick={() => onToggleLocation(id, wasAuto)}
                  className={rosterToggleClasses(isActive)}
                  title={isActive ? 'Remove from session' : 'Add back to session'}
                  aria-label={`${isActive ? 'Remove from session' : 'Add back to session'}: ${loc!.name}`}
                >
                  {isActive ? <Icons.Minus className="h-4 w-4" /> : <Icons.Plus className="h-4 w-4" />}
                </button>
              </div>
            );
          })}
          {resolvedLocationCount === 0 && (
            <p className="text-sm italic text-slate-400">No locations from selected scenes — add the places tonight might go below.</p>
          )}
        </div>

        {extraLocationPool.length > 0 && (
          <div className="space-y-1.5">
            <div className="relative">
              <Icons.Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <input
                type="text"
                value={locationSearchTerm}
                onChange={(e) => setLocationSearchTerm(e.target.value)}
                placeholder="Search locations to add..."
                aria-label="Search locations to add"
                className={`${inputBaseClasses} w-full py-2 pl-9 pr-3 text-sm`}
              />
            </div>
            {filteredExtraLocations.length === 0 ? (
              <p className="px-1 text-sm italic text-slate-400">No locations match your search.</p>
            ) : (
              filteredExtraLocations.map((loc) => {
                const isAdded = extraLocationIds.has(loc.id);
                return (
                  <button
                    type="button"
                    key={loc.id}
                    onClick={() => onToggleLocation(loc.id, false)}
                    aria-pressed={isAdded}
                    className={extraRowClasses(isAdded)}
                  >
                    {isAdded ? (
                      <Icons.Check className="h-3.5 w-3.5 flex-shrink-0 text-amber-300" aria-hidden="true" />
                    ) : (
                      <Icons.Plus className="h-3.5 w-3.5 flex-shrink-0 text-slate-400" aria-hidden="true" />
                    )}
                    <span className="truncate">{loc.name}</span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export function deriveSessionCast(params: {
  campaign: Campaign;
  selectedAdventure: Adventure | null;
  selectedSceneIds: ReadonlySet<string>;
  extraNpcIds: ReadonlySet<string>;
  removedNpcIds: ReadonlySet<string>;
  extraLocationIds: ReadonlySet<string>;
  removedLocationIds: ReadonlySet<string>;
}) {
  const {
    campaign,
    selectedAdventure,
    selectedSceneIds,
    extraNpcIds,
    removedNpcIds,
    extraLocationIds,
    removedLocationIds,
  } = params;

  const sceneLinkedNpcIds = new Set<string>();
  const sceneLinkedLocationIds = new Set<string>();
  if (selectedAdventure) {
    selectedAdventure.scenes
      .filter((s) => selectedSceneIds.has(s.id))
      .forEach((s) => {
        s.npcIds.forEach((id) => sceneLinkedNpcIds.add(id));
        if (s.locationId) sceneLinkedLocationIds.add(s.locationId);
      });
  }

  const activeNpcIds = new Set(sceneLinkedNpcIds);
  extraNpcIds.forEach((id) => activeNpcIds.add(id));
  removedNpcIds.forEach((id) => activeNpcIds.delete(id));

  const activeLocationIds = new Set(sceneLinkedLocationIds);
  extraLocationIds.forEach((id) => activeLocationIds.add(id));
  removedLocationIds.forEach((id) => activeLocationIds.delete(id));

  const resolvedNpcs: Array<{ npc: NPC | null; id: string }> = Array.from(activeNpcIds).map((id) => ({
    id,
    npc: campaign.npcs.find((n) => n.id === id) ?? null,
  }));

  const resolvedLocations: Array<{ loc: Location | null; id: string }> = Array.from(activeLocationIds).map((id) => ({
    id,
    loc: campaign.locations.find((l) => l.id === id) ?? null,
  }));

  return {
    sceneLinkedNpcIds,
    sceneLinkedLocationIds,
    activeNpcIds,
    activeLocationIds,
    resolvedNpcs,
    resolvedLocations,
    resolvedNpcCount: resolvedNpcs.filter((r) => r.npc !== null).length,
    resolvedLocationCount: resolvedLocations.filter((r) => r.loc !== null).length,
  };
}
