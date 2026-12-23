import React, { useId, useState } from 'react';
import { Button } from '@/components/common/Button';
import { DialogBody, DialogFooter, DialogHeader, DialogPanel } from '@/components/common/DialogFrame';
import { DialogShell } from '@/components/common/DialogShell';
import { inputBaseClasses } from '@/components/common/Textarea';
import type { Campaign } from '@/types/index';

export interface NewTable {
  title: string;
  scheduleLabel?: string;
}

interface StartTableDialogProps {
  campaign: Campaign;
  onClose: () => void;
  onStart: (table: NewTable) => void;
}

const FIELD = `${inputBaseClasses} mt-1.5 min-h-11 w-full px-3 text-sm`;

/** Run a campaign for another group: name the table, and it starts from the preparation, unplayed. */
export function StartTableDialog({ campaign, onClose, onStart }: StartTableDialogProps) {
  const [title, setTitle] = useState(`${campaign.title} (second table)`);
  const [schedule, setSchedule] = useState('');
  const formId = useId();

  const start = (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    onStart({ title: title.trim(), scheduleLabel: schedule.trim() || undefined });
  };

  return (
    <DialogShell isOpen onClose={onClose} ariaLabel="Start another table">
      <DialogPanel size="md">
        <DialogHeader
          icon="PlayerCharacters"
          title="Start another table"
          eyebrow={campaign.title}
          onClose={onClose}
          description="Run this campaign for a different group, with its own sessions, characters and discoveries."
        />
        <DialogBody>
          <form id={formId} onSubmit={start} className="space-y-5">
            <label className="block text-sm text-slate-200">
              Name for this table
              <input className={FIELD} value={title} maxLength={200} required onChange={event => setTitle(event.target.value)} />
            </label>
            <label className="block text-sm text-slate-200">
              When you play <span className="text-slate-500">(optional)</span>
              <input className={FIELD} value={schedule} maxLength={120} placeholder="e.g. Tuesdays 7pm" onChange={event => setSchedule(event.target.value)} />
            </label>
            <div className="space-y-2 rounded-xl border border-white/10 p-3 text-xs leading-relaxed text-slate-400">
              <p><span className="font-medium text-slate-200">Comes along:</span> your world, adventures, plots, leads, notes and planned sessions.</p>
              <p><span className="font-medium text-slate-200">Starts fresh:</span> played sessions, player characters, who has died, what the party has learned, and plot countdowns.</p>
              <p>People and places you added while running the first table come along too. Changes at one table never reach the other.</p>
            </div>
          </form>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form={formId} disabled={!title.trim()}>Start this table</Button>
        </DialogFooter>
      </DialogPanel>
    </DialogShell>
  );
}
