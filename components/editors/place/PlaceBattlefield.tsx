import React, { useId, useState } from 'react';
import type { Campaign, Location } from '@/types/index';
import { TextButton } from '@/components/common/page';
import { useZoneAsked } from '@/hooks/useAskedZone';
import { BattlefieldPanel } from '../BattlefieldPanel';
import type { RecordDraft } from '../record/useRecordDraft';
import { useZoneDrafts } from './useZoneDrafts';

interface PlaceBattlefieldProps {
  draft: RecordDraft<Location>;
  campaign?: Campaign;
  isMockMode: boolean;
  campaignContext?: string;
}

/** The illustrated page's battlefield, closed at first. It holds the drafted zones, which outlast its closing. */
export function PlaceBattlefield({ draft, campaign, isMockMode, campaignContext }: PlaceBattlefieldProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const zoneDrafts = useZoneDrafts({ draft, docId: campaign?.id, isMockMode, campaignContext });
  useZoneAsked(draft.form.id, () => setOpen(true));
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
      <div id={panelId} hidden={!open} className="w-full min-w-0 rounded-lg border border-rw-rule p-3">
        {open && <BattlefieldPanel look="page" draft={draft} npcs={campaign?.npcs ?? []} zoneDrafts={zoneDrafts} />}
      </div>
    </div>
  );
}
