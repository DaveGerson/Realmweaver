/**
 * The fight the GM prepared for the scene on stage, read-only, with the button that brings it to the Combat
 * Tracker. Open it to change what the GM reads about a prepared fight before it starts.
 */
import React from 'react';
import type { EncounterPlan } from '@/types';
import type { PlaceZone } from '@/utils/placeZones';
import { Icons } from '@/components/common/Icons';
import { PlanBrief } from '@/components/tools/combat/PlanBrief';
import { PreparedFightButton, type PreparedFight } from '@/components/tools/combat/PreparedFightOffer';
import { PANEL, PANEL_HEADING } from './panelStyles';

interface PreparedFightPanelProps {
  plan: EncounterPlan;
  prepared: PreparedFight;
  /** The place's zones, in the GM's words. */
  zones: PlaceZone[];
}

/** What is at stake, who is in it and the turns it can take, as the GM wrote them. */
export const PreparedFightPanel: React.FC<PreparedFightPanelProps> = ({ plan, prepared, zones }) => (
  <section aria-label="Prepared fight" className={PANEL}>
    <h3 className={PANEL_HEADING}>
      <Icons.Combat className="h-3.5 w-3.5 text-red-300/80" aria-hidden="true" />
      Prepared fight
    </h3>
    <p className="mt-2 font-serif text-lg font-semibold leading-snug text-slate-50">{plan.title}</p>
    {prepared.foes && <p className="mt-0.5 text-[15px] text-slate-300">{prepared.foes}</p>}
    <PlanBrief plan={plan} zones={zones} className="mt-3" />
    <div className="mt-4">
      <PreparedFightButton state={prepared.state} onStart={prepared.onStart} onJoin={prepared.onJoin} />
    </div>
  </section>
);
