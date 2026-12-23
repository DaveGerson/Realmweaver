import React from 'react';
import type { PlayerCharacter } from '@/types/index';
import { characterNameOf, Panel } from './characterSheet/sheetParts';
import { PicturePicker } from './PicturePicker';

interface PcPortraitSectionProps {
  pc: PlayerCharacter;
  onUpdate: (id: string, updatedData: Partial<PlayerCharacter>) => void;
}

/** A character's portrait on their sheet. */
export function PcPortraitSection({ pc, onUpdate }: PcPortraitSectionProps) {
  return (
    <Panel title="Portrait">
      <PicturePicker
        name={characterNameOf(pc)}
        noun="portrait"
        url={pc.portraitUrl}
        onChange={(portraitUrl) => onUpdate(pc.id, { portraitUrl })}
      />
    </Panel>
  );
}
