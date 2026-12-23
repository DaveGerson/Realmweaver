import React, { useSyncExternalStore } from 'react';
import type { Note } from '@/types/index';
import { campaignService } from '@/services/campaignService';
import { resolveContinuityEntity } from '@/utils/continuityThreads';
import { Button } from '../common/Button';
import { EntityLink } from '../common/EntityLink';
import type { QuickCardEntityType } from '../common/EntityQuickCard';

/** The records an import made from this note's words, by name; nothing for a note nothing was made from. */
export const NoteRecords: React.FC<{
  note: Note;
  onUpdate: (id: string, updatedData: Partial<Note>) => void;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}> = ({ note, onUpdate, onNavigate }) => {
  const heading = React.useId();
  const { campaigns, activeCampaignId } = useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  const campaign = campaigns.find((one) => one.id === activeCampaignId);
  const ids = note.madeRecordIds ?? [];
  if (!campaign || ids.length === 0) return null;

  const here = ids.flatMap((id) => {
    const record = resolveContinuityEntity(campaign, id);
    return record ? [{ id, ...record }] : [];
  });
  const missing = ids.length - here.length;
  return (
    <section aria-labelledby={heading} className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-3">
      <h3 id={heading} className="text-sm font-semibold text-slate-200">Made from this text</h3>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {here.map(({ id, type, name }) => (
          <li key={id}>
            {onNavigate
              ? <EntityLink entityType={type} entityId={id} label={name} onNavigate={onNavigate} />
              : <span className="text-slate-300">{name}</span>}
          </li>
        ))}
      </ul>
      {missing > 0 && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
          {missing} more {missing === 1 ? 'is' : 'are'} no longer in this campaign.
          <Button variant="ghost" size="sm" onClick={() => onUpdate(note.id, { madeRecordIds: here.map(({ id }) => id) })}>
            {missing === 1 ? 'Clear the missing one' : 'Clear the missing ones'}
          </Button>
        </p>
      )}
    </section>
  );
};
