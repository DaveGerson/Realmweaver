import React, { useState } from 'react';
import type { Encounter, EncounterPlan, Zone } from '@/types/index';
import {
  addZoneToEncounter,
  assignCombatantZone,
  isHiddenCombatant,
  removeZoneFromEncounter,
} from '@/utils/encounterZones';
import { placeZones } from '@/utils/placeZones';
import { Button } from '../common/Button';
import { GmOnlyChip } from '../common/GmOnlyChip';
import { Icons } from '../common/Icons';
import { PlanBrief, hasPlanBrief } from './combat/PlanBrief';
import { ZoneNotes, hasZoneNotes } from './combat/ZoneNotes';

/** The plan's phases, ticked off as they happen, and its twists to reach for. */
function PlannedTurns({ plan, onChange }: { plan: EncounterPlan; onChange: (plan: EncounterPlan) => void }) {
  const phases = plan.phases ?? [];
  const twists = plan.twists ?? [];
  const setDone = (id: string, done: boolean) =>
    onChange({ ...plan, phases: phases.map((phase) => (phase.id === id ? { ...phase, status: done ? 'done' : 'waiting' } : phase)) });
  return (
    <>
      {phases.length > 0 && (
        <ul aria-label="Planned phases" className="space-y-2">
          {phases.map((phase) => (
            <li key={phase.id}>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={phase.status === 'done'}
                  onChange={(e) => setDone(phase.id, e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <span className={phase.status === 'done' ? 'text-slate-500' : ''}>
                  <span className="font-medium text-slate-200">{phase.title || 'Untitled phase'}</span>
                  {phase.trigger && <span className="text-amber-200"> when {phase.trigger}</span>}
                  {phase.changes && <span className="mt-0.5 block whitespace-pre-line">{phase.changes}</span>}
                  {phase.cue && <span className="mt-0.5 block font-serif italic text-slate-400">{phase.cue}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {twists.length > 0 && (
        <div>
          <span className="font-medium text-slate-200">Twists</span>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {twists.map((twist, index) => <li key={index}>{twist}</li>)}
          </ul>
        </div>
      )}
    </>
  );
}

export interface EncounterZonesPanelProps {
  encounter: Encounter;
  onUpdate: (encounter: Encounter) => void;
}

/** What the GM wrote to run the fight by, folded away when they want the room. */
const Notes: React.FC<{ heading: React.ReactNode; children: React.ReactNode }> = ({ heading, children }) => (
  <details open className="group rounded-lg border border-white/[0.07] bg-slate-950/40 px-3 py-1">
    <summary
      className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg text-sm font-medium text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 pointer-coarse:min-h-11"
    >
      {heading}
      <Icons.ChevronDown className="ml-auto h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
    </summary>
    {children}
  </details>
);

const AttachedPlan: React.FC<{ plan: EncounterPlan }> = ({ plan }) => (
  hasPlanBrief(plan) ? <Notes heading="What you prepared"><PlanBrief plan={plan} className="pb-2" /></Notes> : null
);

/**
 * The Combat Tracker's zones, prepared plan and tactics brief.
 */
export const EncounterZonesPanel: React.FC<EncounterZonesPanelProps> = ({
  encounter,
  onUpdate,
}) => {
  const [newZoneLabel, setNewZoneLabel] = useState('');
  const zones = Array.isArray(encounter?.zones) ? encounter.zones : [];
  const combatants = Array.isArray(encounter?.combatants) ? encounter.combatants : [];
  const zoneIds = new Set(zones.map((z) => z.id));
  // Two zones with one name are told apart, as they are at their place.
  const read = placeZones({ zones });
  const names = new Map(read.map((z) => [z.id, z.label]));
  const nameOf = (zone: Zone) => names.get(zone.id) ?? zone.label;

  const handleAddZone = () => {
    const trimmed = newZoneLabel.trim();
    if (!trimmed) return;
    onUpdate(addZoneToEncounter(encounter, trimmed, true));
    setNewZoneLabel('');
  };

  return (
    <section
      aria-label="Encounter zones and tactics brief"
      className="space-y-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 text-xs text-slate-300"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
          Zones &amp; Tactics Brief
        </span>
        {encounter?.encounterPlan?.title && (
          <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[11px] text-amber-200">
            Plan: {encounter.encounterPlan.title}
          </span>
        )}
      </div>

      {encounter?.encounterPlan && <AttachedPlan plan={encounter.encounterPlan} />}

      {zones.length === 0 && (
        <p className="text-slate-400">
          No zones set — add spatial areas (e.g. Rafters, Pier) to track who stands where.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {zones.map((zone) => {
          const occupants = combatants.filter((c) => c.zoneId === zone.id);
          return (
            <span
              key={zone.id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-900/70 py-0.5 pl-2.5 pr-1 text-slate-200"
            >
              <span className="font-medium">{nameOf(zone)}</span>
              <span className="text-slate-400">({occupants.length})</span>
              <button
                type="button"
                onClick={() => onUpdate(removeZoneFromEncounter(encounter, zone.id))}
                aria-label={`Remove zone ${nameOf(zone)}`}
                className="flex h-6 w-6 pointer-coarse:h-10 pointer-coarse:w-10 items-center justify-center rounded-full text-slate-400 hover:bg-white/10 hover:text-red-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
              >
                <Icons.X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          );
        })}
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={newZoneLabel}
            onChange={(e) => setNewZoneLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddZone();
              }
            }}
            placeholder="Add zone (e.g. Rafters, Pier)…"
            aria-label="New encounter zone"
            className="h-8 pointer-coarse:h-11 rounded-lg border border-white/10 bg-slate-950/70 px-2.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
          />
          <Button variant="secondary" size="sm" onClick={handleAddZone} disabled={!newZoneLabel.trim()}>
            Add zone
          </Button>
        </div>
      </div>

      {read.some(hasZoneNotes) && (
        <Notes heading={<>What the zones are like <GmOnlyChip /></>}>
          <ZoneNotes zones={read} className="pb-2" />
        </Notes>
      )}

      {zones.length > 0 && combatants.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {combatants.map((c) => {
            const displayName = c.name?.trim() || 'Unnamed combatant';
            const selectedZoneId = c.zoneId && zoneIds.has(c.zoneId) ? c.zoneId : '';
            const hidden = isHiddenCombatant(c);
            return (
              <label key={c.id} className="inline-flex items-center gap-1.5 text-slate-400">
                <span className="max-w-[9rem] truncate text-slate-200">
                  {displayName}
                  {hidden ? ' (hidden)' : ''}
                </span>
                <select
                  value={selectedZoneId}
                  onChange={(e) =>
                    onUpdate(assignCombatantZone(encounter, c.id, e.target.value || undefined))
                  }
                  aria-label={`Zone for ${displayName}`}
                  className="h-7 pointer-coarse:h-10 rounded border border-white/10 bg-slate-950/80 px-1.5 text-xs text-slate-200 focus:border-amber-400/60 focus:outline-none"
                >
                  <option value="">Unassigned</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {nameOf(z)}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      )}

      <input
        type="text"
        value={encounter?.tacticsBrief ?? ''}
        onChange={(e) => onUpdate({ ...encounter, combatants, tacticsBrief: e.target.value })}
        placeholder="Tactics brief (foe goals, triggers, morale, cover)…"
        aria-label="Encounter tactics brief"
        className="w-full pointer-coarse:min-h-10 rounded-lg border border-white/10 bg-slate-950/60 px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
      />

      {encounter.encounterPlan && (
        <PlannedTurns plan={encounter.encounterPlan} onChange={(encounterPlan) => onUpdate({ ...encounter, encounterPlan })} />
      )}
    </section>
  );
};
