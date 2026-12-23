import React from 'react';
import { Button } from '@/components/common/Button';
import { DialogFooter } from '@/components/common/DialogFrame';
import { Icons } from '@/components/common/Icons';

/** The wizard's steps: the world, its cast, its places, the first adventure, done. */
export type WizardStep = 1 | 2 | 3 | 4 | 5;

const NEXT_LOADING_LABELS: Partial<Record<WizardStep, string>> = {
  1: 'Generating cast...',
  2: 'Generating locations...',
  3: 'Generating adventure...',
};

const REGENERATE_TITLES: Partial<Record<WizardStep, string>> = {
  2: 'Regenerate all NPCs',
  3: 'Regenerate all locations',
  4: 'Regenerate adventure',
};

function RegenerateStepButton({ title, isBusy, isRunning, onClick }: {
  title: string; isBusy: boolean; isRunning: boolean; onClick: () => void;
}) {
  return (
    <Button variant="secondary" onClick={onClick} disabled={isBusy} title={title}>
      {isRunning ? (
        <Icons.Loader className="w-4 h-4 animate-spin mr-1.5" aria-hidden="true" />
      ) : (
        <Icons.Sparkles className="w-4 h-4 mr-1.5" aria-hidden="true" />
      )}
      {isRunning ? 'Regenerating...' : 'Regenerate'}
    </Button>
  );
}

function NextStepButton({ loadingLabel, isBusy, isRunning, onClick }: {
  loadingLabel: string; isBusy: boolean; isRunning: boolean; onClick: () => void;
}) {
  return (
    <Button variant="primary" onClick={onClick} disabled={isBusy}>
      {isRunning ? (
        <>
          <Icons.Loader className="w-4 h-4 animate-spin mr-2" aria-hidden="true" />
          {loadingLabel}
        </>
      ) : (
        <>
          Next
          <Icons.ChevronRight className="w-4 h-4 ml-2" aria-hidden="true" />
        </>
      )}
    </Button>
  );
}

function SaveButton({ disabled, isSaving, onClick }: { disabled: boolean; isSaving: boolean; onClick: () => void }) {
  return (
    <Button variant="primary" onClick={onClick} disabled={disabled}>
      {isSaving ? (
        <>
          <Icons.Loader className="w-4 h-4 animate-spin mr-2" aria-hidden="true" />
          Saving...
        </>
      ) : (
        <>
          <Icons.CheckCircle className="w-4 h-4 mr-2" aria-hidden="true" />
          Save All & Finish
        </>
      )}
    </Button>
  );
}

function FinishedActions({ onComplete }: { onComplete: (view: 'npcs' | 'adventures') => void }) {
  return (
    <>
      <Button variant="secondary" onClick={() => onComplete('npcs')}>
        <Icons.NPCs className="w-4 h-4 mr-2" aria-hidden="true" />
        Explore Your World
      </Button>
      <Button variant="primary" onClick={() => onComplete('adventures')}>
        <Icons.Adventures className="w-4 h-4 mr-2" aria-hidden="true" />
        Go to Adventure
      </Button>
    </>
  );
}

interface WizardFooterProps {
  step: WizardStep;
  isLoading: boolean;
  /** Which of the step's two AI buttons is running, so only that one shows progress. */
  loadingAction: 'next' | 'regenerate' | null;
  isSaving: boolean;
  hasAdventure: boolean;
  onSkip: () => void;
  onBack: () => void;
  onCancel: () => void;
  onNext: () => void;
  onRegenerate: () => void;
  onSave: () => void;
  onComplete: (view: 'npcs' | 'adventures') => void;
}

type StepActionsProps = Omit<WizardFooterProps, 'onSkip' | 'onBack' | 'onCancel' | 'onComplete'>;

function StepActions(props: StepActionsProps) {
  const { step, isLoading, loadingAction, isSaving, hasAdventure, onNext, onRegenerate, onSave } = props;
  const regenerateTitle = REGENERATE_TITLES[step];
  const nextLoadingLabel = NEXT_LOADING_LABELS[step];
  return (
    <>
      {regenerateTitle && (
        <RegenerateStepButton
          title={regenerateTitle} isBusy={isLoading}
          isRunning={isLoading && loadingAction === 'regenerate'} onClick={onRegenerate}
        />
      )}
      {nextLoadingLabel && (
        <NextStepButton
          loadingLabel={nextLoadingLabel} isBusy={isLoading}
          isRunning={isLoading && loadingAction === 'next'} onClick={onNext}
        />
      )}
      {step === 4 && (
        <SaveButton disabled={isLoading || isSaving || !hasAdventure} isSaving={isSaving} onClick={onSave} />
      )}
    </>
  );
}

const FOOTER = 'justify-between max-sm:gap-1 max-sm:px-3 max-sm:py-2 max-sm:[&_button]:min-h-[44px] max-sm:[&_button]:whitespace-normal max-sm:[&_button]:px-2 max-sm:[&_button]:text-xs max-sm:[&_svg:not(.animate-spin)]:hidden';

/** The quiet way out and Back on the left, the one gilded step forward on the right. */
export function WizardFooter({ onSkip, onBack, onCancel, onComplete, ...actions }: WizardFooterProps) {
  const { step, isLoading } = actions;
  if (step === 5) {
    return (
      <DialogFooter className={FOOTER}>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <FinishedActions onComplete={onComplete} />
        </div>
      </DialogFooter>
    );
  }
  return (
    <DialogFooter className={FOOTER}>
      <div className="flex flex-wrap items-center gap-1 sm:gap-2">
        {/* On every step this closes the wizard and leaves the GM in the new
            campaign (it never navigated "back to campaigns"). */}
        <Button
          variant="ghost"
          size="sm"
          onClick={onSkip}
          className="-ml-2 min-h-9 text-slate-400 hover:text-slate-200"
        >
          Skip<span className="max-sm:sr-only">&nbsp;— I'll build my own</span>
        </Button>
        {step > 1 && (
          <Button variant="secondary" onClick={onBack} disabled={isLoading}>
            <Icons.ChevronLeft className="w-4 h-4 mr-1.5" aria-hidden="true" />
            Back
          </Button>
        )}
      </div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-1 sm:gap-2">
        {isLoading && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <StepActions key={step} {...actions} />
      </div>
    </DialogFooter>
  );
}
