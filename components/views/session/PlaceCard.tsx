import React from 'react';
import type { Campaign, Location } from '@/types';
import { EntityLink } from '@/components/common/EntityLink';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { Icons } from '@/components/common/Icons';
import { PlaceTies } from './CardTies';
import { PANEL, PANEL_HEADING } from './panelStyles';

interface PlaceCardProps {
  /** The place in effect, the scene's or the Stage's. */
  place: Location;
  campaign: Campaign;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

/** Where the party is: its aspects, its description, what is kept there and where it is mentioned. */
export const PlaceCard: React.FC<PlaceCardProps> = ({ place, campaign, onNavigate }) => {
  const aspects = (place.aspects ?? []).filter(aspect => aspect.trim());
  return (
    <section className={PANEL}>
      <h3 className={PANEL_HEADING}>
        <Icons.Locations className="w-3.5 h-3.5 text-emerald-400/80" aria-hidden="true" />
        Location
      </h3>
      <p className="mt-2 font-serif text-lg font-semibold leading-snug text-emerald-200">
        {onNavigate
          ? <EntityLink entityType="location" entityId={place.id} label={place.name} onNavigate={onNavigate} className="text-emerald-200 hover:text-emerald-100" />
          : place.name}
      </p>
      {/* Aspects (Lazy DM step 5): the sensory one-liners, read before the paragraph. */}
      {aspects.length > 0 && (
        <ul className="mt-2 space-y-1" aria-label={`Aspects of ${place.name}`}>
          {aspects.map((aspect, idx) => (
            <li key={idx} className="flex gap-2 font-serif text-[15px] italic text-emerald-100/90">
              <span aria-hidden="true" className="text-emerald-400/70">•</span>
              <span>{aspect}</span>
            </li>
          ))}
        </ul>
      )}
      {place.description && <p className="mt-2 text-sm leading-relaxed text-slate-300">{place.description}</p>}
      <PlaceTies place={place} campaign={campaign} onNavigate={onNavigate} />
    </section>
  );
};
