import React, { useId, useState } from 'react';
import type { Location, NPC } from '@/types/index';
import { TextButton } from '@/components/common/page';
import { BattlefieldPanel } from '../BattlefieldPanel';
import type { RecordDraft } from '../record/useRecordDraft';

interface PlaceBattlefieldProps {
  draft: RecordDraft<Location>;
  npcs: NPC[];
}

export function PlaceBattlefield({ draft, npcs }: PlaceBattlefieldProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <TextButton
        underline
        className="min-h-11 pointer-coarse:min-h-11"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Close battlefield' : 'Edit battlefield'}
      </TextButton>
      <div id={panelId} hidden={!open} className="w-full min-w-0 rounded-lg border border-rw-rule bg-slate-950 p-3 text-slate-100 [color-scheme:dark]">
        {open && <BattlefieldPanel draft={draft} npcs={npcs} />}
      </div>
    </div>
  );
}
