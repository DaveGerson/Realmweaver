import React from 'react';
import { twMerge } from 'tailwind-merge';
import type { SessionLog } from '../../../types/index';
import { Button } from '../../common/Button';
import { Icons } from '../../common/Icons';
import { AiTextarea, textareaBaseClasses } from '../../common/Textarea';
import { fieldLabelClasses } from '../../common/fieldStyles';
import { ReplacedWords } from '../../common/ReplacedWords';
import type { useSessionLogDrafts } from '../useSessionLogDrafts';

type RecapDraft = ReturnType<typeof useSessionLogDrafts>['recap'];

interface WrapUpSectionProps {
  log: Pick<SessionLog, 'id' | 'recap' | 'playerRecap' | 'looseEnds'>;
  /** Once the session is over this is what the page is for: a taller recap, then what is still open. */
  isFinished: boolean;
  recapDraft: RecapDraft;
  onChange: React.ChangeEventHandler<HTMLTextAreaElement>;
  onBlur: React.FocusEventHandler<HTMLTextAreaElement>;
}

function RecapDrafting({ recap }: { recap: RecapDraft }) {
  if (!recap.isLoading) return null;
  return (
    <div className="flex items-center justify-between gap-2" role="status">
      <span className="flex items-center gap-1.5 text-xs text-slate-400">
        <Icons.Sparkles className="h-3.5 w-3.5 animate-ember text-amber-300" aria-hidden="true" />
        Drafting GM recap…
      </span>
      <Button variant="ghost" size="sm" onClick={recap.cancel}>Cancel</Button>
    </div>
  );
}

/** What happened and what is still open: the GM's recap, the players' and the loose ends. */
export function WrapUpSection({ log, isFinished, recapDraft, onChange, onBlur }: WrapUpSectionProps) {
  const recapId = `session-recap-${log.id}`;
  const looseEndsId = `session-loose-ends-${log.id}`;
  const playerRecap = (
    <AiTextarea
      label="Player-facing recap" aria-label="Player-facing recap" name="playerRecap" rows={4} className="font-serif text-[15px]"
      value={log.playerRecap ?? ''} onChange={onChange} onBlur={onBlur} placeholder="What your players can read about the session..."
    />
  );
  return (
    <section className="space-y-4 rounded-2xl border border-white/[0.06] bg-slate-900/55 p-4">
      <div>
        <AiTextarea
          id={recapId} label="GM recap" aria-label="GM recap" name="recap" rows={isFinished ? 12 : 4} className="font-serif text-[15px]"
          value={log.recap} onChange={onChange} onBlur={onBlur} placeholder="What happened, including details for your own preparation..."
          onAiGenerate={recapDraft.start} isGenerating={recapDraft.isLoading}
        />
        <ReplacedWords boxId={recapId} putMineBack={recapDraft.putMineBack} />
      </div>
      <RecapDrafting recap={recapDraft} />
      {!isFinished && playerRecap}
      <div>
        <label htmlFor={looseEndsId} className={twMerge(fieldLabelClasses, 'mb-1.5 block')}>Loose Ends</label>
        <textarea
          id={looseEndsId} name="looseEnds" rows={3} value={log.looseEnds} onChange={onChange} onBlur={onBlur}
          className={twMerge(textareaBaseClasses, 'w-full resize-y px-3 py-2 text-sm leading-relaxed')}
          placeholder="What needs to be resolved next time?"
        />
      </div>
      {isFinished && playerRecap}
    </section>
  );
}
