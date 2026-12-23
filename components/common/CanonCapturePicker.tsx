
import React, { useState } from 'react';
import { twMerge } from 'tailwind-merge';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { inputBaseClasses } from '@/components/common/Textarea';
import { splitCanonNote } from '@/utils/canonCapture';
import type { CanonEntityKind } from '@/utils/canonCapture';

const KIND_OPTIONS: { kind: CanonEntityKind; label: string; icon: typeof Icons.NPCs }[] = [
    { kind: 'npc', label: 'New NPC', icon: Icons.NPCs },
    { kind: 'location', label: 'New Location', icon: Icons.Locations },
    { kind: 'item', label: 'New Item', icon: Icons.Items },
    { kind: 'note', label: 'New Note', icon: Icons.Notes },
];

export interface CanonCapturePickerProps {
    /** The note text this canon entity is captured from — used only to derive the pre-filled name suggestion. */
    content: string;
  /** Called with the chosen kind, the (possibly DM-edited) name and whether the party met them when Save is confirmed. */
  onSave: (kind: CanonEntityKind, name: string, met: boolean) => void;
    onCancel: () => void;
    /** Kind selected when the picker first opens. Defaults to 'npc' — the most common improv capture. */
    defaultKind?: CanonEntityKind;
  /** Ask whether the party met a new NPC. A plan's log has nobody to have met them. */
  askMet?: boolean;
}

/**
 * Monte Cook's "improv canon capture" — the shared inline picker behind
 * "Make this canon" in both `components/views/session/RunningLog.tsx` (live
 * session) and `components/editors/SessionLogEditor.tsx` (post-hoc review),
 * so the kind-selection + name-editing UI lives exactly once.
 *
 * Purely presentational: it never touches `campaignService` itself. `onSave`
 * is the host's cue to actually build a draft (`utils/canonCapture`'s
 * `buildCanonDraft`) and call the matching `campaignService.create*` — each
 * host owns its own follow-up (scene-link / Stage placement / auto-log /
 * toast), since a live session and a past one need different follow-ups.
 *
 * The name field is pre-filled from `splitCanonNote(content)` once, at open
 * time — it does not stay live-synced against `content` while the picker is
 * open, so a DM who edits the suggested name keeps that edit until Save or
 * Cancel closes the picker.
 */
export const CanonCapturePicker: React.FC<CanonCapturePickerProps> = ({
    content,
    onSave,
    onCancel,
    defaultKind = 'npc',
  askMet = false,
}) => {
    const [kind, setKind] = useState<CanonEntityKind>(defaultKind);
    const [name, setName] = useState(() => splitCanonNote(content).name);

  const [met, setMet] = useState(false);

    const trimmedName = name.trim();
  const asksMet = askMet && kind === 'npc';

    const handleSave = () => {
        if (!trimmedName) return;
    onSave(kind, trimmedName, asksMet && met);
    };

    // Built to live in a narrow column (the Session Runner's running log): the
    // chips wrap, the name field takes the full width, and Save / Cancel sit
    // under it and wrap rather than squeeze.
    return (
        <div className="min-w-0 space-y-2 rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5">
            <div role="radiogroup" aria-label="Canon entity type" className="flex flex-wrap gap-1.5">
                {KIND_OPTIONS.map(({ kind: optionKind, label, icon: Icon }) => {
                    const selected = kind === optionKind;
                    return (
                        <button
                            key={optionKind}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => setKind(optionKind)}
                            className={twMerge(
                                'flex min-h-10 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 md:min-h-8',
                                selected
                                    ? 'border-amber-300/40 bg-amber-400/[0.08] text-amber-100'
                                    : 'border-white/[0.08] bg-white/[0.04] text-slate-300 hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-slate-100'
                            )}
                        >
                            <Icon className={twMerge('w-3.5 h-3.5 flex-shrink-0', selected ? 'text-amber-300' : 'text-slate-400')} aria-hidden="true" />
                            {label}
                        </button>
                    );
                })}
            </div>
            <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSave();
                    if (e.key === 'Escape') onCancel();
                }}
                placeholder="Name"
                aria-label="Canon entity name"
                autoFocus
                className={twMerge(inputBaseClasses, 'block w-full min-w-0 px-2.5 py-1.5 text-sm')}
            />
      {asksMet && (
        <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={met} onChange={(e) => setMet(e.target.checked)} className="h-4 w-4 flex-shrink-0 accent-amber-400" />
          The party met them in this session
        </label>
      )}
            <div className="flex flex-wrap gap-1.5">
                <Button variant="primary" size="sm" onClick={handleSave} disabled={!trimmedName} className="min-h-10 min-w-[6rem] flex-1 sm:flex-none md:min-h-8">
                    <Icons.Check className="w-3.5 h-3.5 mr-1" />
                    Save
                </Button>
                <Button variant="secondary" size="sm" onClick={onCancel} className="min-h-10 min-w-[6rem] flex-1 sm:flex-none md:min-h-8">
                    Cancel
                </Button>
            </div>
        </div>
    );
};
