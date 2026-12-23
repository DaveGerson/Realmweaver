import React, { useState } from 'react';
import type { Campaign, PinTarget } from '@/types/index';
import { Button } from '@/components/common/Button';
import { askForZone } from '@/hooks/useAskedZone';
import { nameOfRecord } from '@/utils/recordLabels';
import { PlaceMap } from './PlaceMap';
import { RelationshipGraph } from './RelationshipGraph';

interface WorldGraphViewProps {
  campaign: Campaign;
  /** Opens a record on its own page. */
  onNodeSelect: (type: string, id: string) => void;
}

const MODES = [
  { id: 'map', label: 'Relationship map' },
  { id: 'places', label: 'Region maps' },
] as const;

/** The World Graph: how the campaign's records are tied, or what they say laid over a place's own map. */
export const WorldGraphView: React.FC<WorldGraphViewProps> = ({ campaign, onNodeSelect }) => {
  const [mode, setMode] = useState<(typeof MODES)[number]['id']>('map');

  /** What a pin marks: a zone opens its place at the battlefield, a record its page; nothing for one that is gone. */
  const openPinned = ({ type, id }: PinTarget, placeId: string) => {
    if (type === 'zone') {
      return () => {
        askForZone(placeId, id);
        onNodeSelect('location', placeId);
      };
    }
    return nameOfRecord(campaign, type, id) === null ? undefined : () => onNodeSelect(type, id);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div role="group" aria-label="World Graph view" className="flex flex-wrap gap-1">
        {MODES.map(({ id, label }) => (
          <Button key={id} type="button" size="sm" variant={mode === id ? 'secondary' : 'ghost'} aria-pressed={mode === id} onClick={() => setMode(id)}>
            {label}
          </Button>
        ))}
      </div>
      {mode === 'map' ? (
        <div className="min-h-0 flex-1">
          <RelationshipGraph campaign={campaign} onNodeSelect={onNodeSelect} />
        </div>
      ) : (
        <PlaceMap campaign={campaign} opens={openPinned} />
      )}
    </div>
  );
};
