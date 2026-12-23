import React, { useId, useRef } from 'react';
import { twMerge } from 'tailwind-merge';
import type { Secret } from '@/types/index';
import type { LeadsForTonight } from '@/utils/storyDerivations';
import { Button } from '@/components/common/Button';
import { Icons } from '@/components/common/Icons';
import { inputBaseClasses } from '@/components/common/Textarea';
import { ROW_CLASSES, STEP_LEDE_CLASSES, STEP_TITLE_CLASSES } from './PrepStepScenes';

// ── Leads for tonight ─────────────────────────────────
/** The step's lede: what it lists, what can be added here, and where the leads are edited. */
export const LEADS_FOR_TONIGHT_LEDE = 'What the party could still learn tonight. Thought of another clue? Add it below. To change one, open Leads & Lore.';
/** The step with no lead to list. */
export const LEADS_FOR_TONIGHT_EMPTY = 'No leads for tonight.';
/** The group of leads linked to nothing, which drop into any scene. */
export const LEADS_FOR_ANY_SCENE = 'For any scene';
/** The one-line box that jots a clue linked to nothing (persona story LAZ-J1-S3). */
export const ADD_CLUE_LABEL = 'Add a clue for any scene';

const LeadList: React.FC<{ leads: Secret[]; label: string }> = ({ leads, label }) => (
  <ul className="space-y-2" aria-label={label}>
    {leads.map((lead) => (
      <li key={lead.id} className={twMerge(ROW_CLASSES, 'flex items-start gap-3 p-3.5')}>
        <Icons.Lock className="mt-0.5 h-4 w-4 flex-shrink-0 text-fuchsia-300" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-serif text-[15px] text-slate-100">{lead.title}</p>
          {lead.content && <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{lead.content}</p>}
        </div>
      </li>
    ))}
  </ul>
);

export interface PrepStepSecretsProps {
  tonightsLeads: LeadsForTonight;
  /** The clue line being typed, kept by the wizard so it survives a change of step. */
  clueDraft: string;
  onChangeClueDraft: (value: string) => void;
  /** Saves `clueDraft`, trimmed, as a clue linked to nothing, then clears it; a blank line saves nothing. */
  onAddClue: () => void;
  stepTitle?: string;
}

export const PrepStepSecrets: React.FC<PrepStepSecretsProps> = ({
  tonightsLeads,
  clueDraft,
  onChangeClueDraft,
  onAddClue,
  stepTitle = 'Leads for tonight',
}) => {
  const anySceneHeadingId = useId();
  const clueFieldId = useId();
  const clueFieldRef = useRef<HTMLInputElement>(null);
  const count = tonightsLeads.tied.length + tonightsLeads.anyScene.length;

  const addClue = () => {
    if (!clueDraft.trim()) return;
    onAddClue();
    clueFieldRef.current?.focus();
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className={STEP_TITLE_CLASSES}>{stepTitle}</h3>
        <p className={STEP_LEDE_CLASSES}>{LEADS_FOR_TONIGHT_LEDE}</p>
      </div>

      {count === 0 ? (
        <p className="py-2 text-sm italic text-slate-400">{LEADS_FOR_TONIGHT_EMPTY}</p>
      ) : (
        <>
          {tonightsLeads.tied.length > 0 && <LeadList leads={tonightsLeads.tied} label={stepTitle} />}
          {tonightsLeads.anyScene.length > 0 && (
            <section aria-labelledby={anySceneHeadingId} className="space-y-2">
              <h4 id={anySceneHeadingId} className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                {LEADS_FOR_ANY_SCENE}
              </h4>
              <LeadList leads={tonightsLeads.anyScene} label={LEADS_FOR_ANY_SCENE} />
            </section>
          )}
        </>
      )}

      <div className="flex gap-2">
        <label htmlFor={clueFieldId} className="sr-only">{ADD_CLUE_LABEL}</label>
        <input
          ref={clueFieldRef}
          id={clueFieldId}
          type="text"
          value={clueDraft}
          onChange={(e) => onChangeClueDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) addClue();
          }}
          placeholder={`${ADD_CLUE_LABEL}...`}
          className={`${inputBaseClasses} min-w-0 flex-1 px-3 py-2 text-base sm:text-sm`}
        />
        <Button variant="secondary" onClick={addClue} disabled={!clueDraft.trim()} className="flex-shrink-0">
          <Icons.Plus className="mr-1 h-4 w-4" />
          Add clue
        </Button>
      </div>
    </div>
  );
};
