import React, { useMemo, useState } from 'react';
import { Button } from '@/components/common/Button';
import { DialogBody, DialogFooter, DialogHeader, DialogPanel } from '@/components/common/DialogFrame';
import { DialogShell } from '@/components/common/DialogShell';
import { inputBaseClasses } from '@/components/common/Textarea';
import { campaignService } from '@/services/campaignService';
import type { Campaign } from '@/types/index';
import { modulePreparation, PREPARATION_LABELS, type PreparationKey } from '@/utils/modulePreparation';

interface AddSavedModuleDialogProps {
  campaign: Campaign;
  /** The other campaigns a module can come from. */
  sources: Campaign[];
  onClose: () => void;
  onAdded: (adventureIds: string[]) => void;
}

/** Pick modules from another campaign, see what comes along with them, and add fresh copies here. */
export function AddSavedModuleDialog({ campaign, sources, onClose, onAdded }: AddSavedModuleDialogProps) {
  const [sourceId, setSourceId] = useState(sources[0]?.id ?? '');
  const [chosen, setChosen] = useState<string[]>([]);
  const source = sources.find(c => c.id === sourceId);
  const alongside = useMemo(() => {
    if (!source || !chosen.length) return [];
    const copy = modulePreparation(source, chosen, campaign);
    return (Object.keys(PREPARATION_LABELS) as PreparationKey[]).flatMap(key =>
      (copy[key] ?? [])
        .filter(record => !chosen.includes(record.id))
        .map(record => ({ id: record.id, kind: PREPARATION_LABELS[key], name: 'name' in record ? record.name : record.title })));
  }, [source, chosen, campaign]);

  const add = () => {
    onAdded(campaignService.copyModules(sourceId, chosen));
    onClose();
  };

  return (
    <DialogShell isOpen onClose={onClose} ariaLabel="Add a saved module">
      <DialogPanel size="lg">
        <DialogHeader
          icon="Adventures"
          title="Add a saved module"
          eyebrow={campaign.title}
          onClose={onClose}
          description="Copy a module and everything it relies on from another campaign. The original stays as it is, and the copy starts unplayed."
        />
        <DialogBody className="space-y-5">
          <label className="block text-sm text-slate-200">
            From campaign
            <select
              className={`${inputBaseClasses} mt-1.5 min-h-11 w-full px-3 text-sm`}
              value={sourceId}
              onChange={event => { setSourceId(event.target.value); setChosen([]); }}
            >
              {sources.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-slate-200">Modules</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {source?.adventures.map(adventure => (
                <label key={adventure.id} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-white/10 p-3 transition-colors hover:border-white/20 has-checked:border-amber-300/40 has-checked:bg-amber-400/[0.06]">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 shrink-0"
                    checked={chosen.includes(adventure.id)}
                    onChange={event => setChosen(event.target.checked ? [...chosen, adventure.id] : chosen.filter(id => id !== adventure.id))}
                  />
                  <span className="min-w-0 break-words text-sm text-slate-200">
                    {adventure.title || 'Untitled'}
                    <span className="mt-1 block text-xs text-slate-400">
                      {adventure.scenes.length} {adventure.scenes.length === 1 ? 'scene' : 'scenes'}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            {!source?.adventures.length && <p className="text-sm text-slate-400">This campaign has no modules.</p>}
          </fieldset>
          {chosen.length > 0 && (
            <section aria-label="What comes along">
              <h3 className="text-sm font-medium text-slate-200">What comes along ({alongside.length})</h3>
              <p className="mt-1 text-xs text-slate-400">Records this campaign already has are linked, not copied. Player characters stay behind.</p>
              <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto rounded-xl border border-white/10 p-3 empty:hidden">
                {alongside.map(row => (
                  <li key={row.id} className="flex justify-between gap-3 py-1 text-sm">
                    <span className="min-w-0 break-words text-slate-200">{row.name || 'Untitled'}</span>
                    <span className="shrink-0 text-xs text-slate-400">{row.kind}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={!chosen.length} onClick={add}>
            {chosen.length > 1 ? `Add ${chosen.length} modules` : 'Add module'}
          </Button>
        </DialogFooter>
      </DialogPanel>
    </DialogShell>
  );
}
