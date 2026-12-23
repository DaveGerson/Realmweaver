/**
 * A prepared fight as the GM wrote it, read-only: what is at stake, its place's zones, the twists and the turns it can
 * take. The live scene and the Combat Tracker both show it.
 */
import React from 'react';
import { twMerge } from 'tailwind-merge';
import type { EncounterPlan } from '@/types/index';
import type { PlaceZone } from '@/utils/placeZones';
import { GmOnlyChip } from '@/components/common/GmOnlyChip';
import { captionClasses } from '@/components/common/fieldStyles';
import { PlanPhases } from './PlanPhases';
import { ZoneNotes, hasZoneNotes } from './ZoneNotes';

const twistsOf = ({ twists = [] }: EncounterPlan): string[] => twists.filter(twist => twist.trim());

/** Whether the plan says anything to read beside its title and who is in it. */
export const hasPlanBrief = (plan: EncounterPlan): boolean =>
  !!plan.stakes?.trim() || twistsOf(plan).length > 0 || !!plan.phases?.length;

const Fact: React.FC<{ label: string; aside?: React.ReactNode; children: React.ReactNode }> = ({ label, aside, children }) => (
  <div>
    <dt className={twMerge(captionClasses, 'flex flex-wrap items-center gap-1.5')}>{label}{aside}</dt>
    <dd className="mt-0.5 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-200">{children}</dd>
  </div>
);

/** The place's zones by name, then what the GM wrote of them. */
const Zones: React.FC<{ zones: PlaceZone[] }> = ({ zones }) => {
  const noted = zones.some(hasZoneNotes);
  return (
    <Fact label="Zones" aside={noted && <GmOnlyChip />}>
      {zones.map(zone => zone.label).join(', ')}
      {noted && <ZoneNotes zones={zones} className="mt-2" />}
    </Fact>
  );
};

interface PlanBriefProps {
  plan: EncounterPlan;
  /** The place's zones. The Combat Tracker leaves them out: it lists its own, with who stands where. */
  zones?: PlaceZone[];
  className?: string;
}

/** What the GM wrote to run the fight by. */
export const PlanBrief: React.FC<PlanBriefProps> = ({ plan, zones = [], className }) => {
  const stakes = plan.stakes?.trim();
  const twists = twistsOf(plan);
  return (
    <div className={twMerge('space-y-3', className)}>
      <dl className="space-y-3 empty:hidden">
        {stakes && <Fact label="At stake">{stakes}</Fact>}
        {zones.length > 0 && <Zones zones={zones} />}
        {twists.length > 0 && <Fact label="Twists">{twists.join('\n')}</Fact>}
      </dl>
      <PlanPhases phases={plan.phases} />
    </div>
  );
};
