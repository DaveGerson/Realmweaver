import React from 'react';
import type { Encounter, EncounterPlan, NPC, Zone } from '@/types/index';
import { groupName, stagePlannedFight } from '@/utils/plannedFight';
import { Button } from '../common/Button';

interface PlannedFightBarProps {
  /** The fight prepared on the scene being played. */
  plan: EncounterPlan;
  encounter: Encounter;
  npcs: NPC[];
  /** The battlefield of the place the party is in. */
  zones: Zone[] | undefined;
  onUpdate: (encounter: Encounter) => void;
}

/** Offers the scene's prepared fight until a prepared fight is in the tracker. */
export function PlannedFightBar({ plan, encounter, npcs, zones, onUpdate }: PlannedFightBarProps) {
  if (encounter.encounterPlan) return null;
  return (
    <section aria-label="Prepared fight" className="mx-4 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300/25 bg-amber-400/[0.06] px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-serif text-sm font-semibold text-amber-200">{plan.title}</p>
        <p className="mt-0.5 text-xs text-slate-300">
          {plan.groups.map(group => `${group.count ?? 1} × ${groupName(group, npcs)}`).join(', ')}
        </p>
      </div>
      <Button size="sm" onClick={() => onUpdate(stagePlannedFight(encounter, plan, npcs, zones))}>Bring them in</Button>
    </section>
  );
}
