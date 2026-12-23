
import React, { useId, useState } from 'react';
import { useKeepRecordLayout } from '@/components/common/RecordLayout';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { textareaBaseClasses } from '@/components/common/Textarea';

interface GenerateHerePanelProps {
  /** Label shown on the trigger button */
  buttonLabel: string;
  /** Default value for the prompt textarea */
  defaultPrompt: string;
  /** Whether a generation is currently in progress */
  isGenerating: boolean;
  /** Called when the user submits the prompt */
  onGenerate: (prompt: string) => void;
  /** Cancels the generation in flight. Its Cancel button shows only when this is given */
  onCancel?: () => void;
  /** Optional: disable the trigger button (e.g. no adventures exist) */
  disabled?: boolean;
  /** Optional message shown when disabled */
  disabledReason?: string;
}

function ButtonLabel({ isGenerating, idleIcon: IdleIcon, children }: {
  isGenerating: boolean;
  idleIcon: typeof Icons.Sparkles;
  children: React.ReactNode;
}) {
  return (
    <>
      {isGenerating
        ? <Icons.Loader className="w-3.5 h-3.5 animate-spin mr-2" />
        : <IdleIcon className="w-3.5 h-3.5 mr-2" />}
      {isGenerating ? 'Generating...' : children}
    </>
  );
}

type TriggerRowProps = Pick<GenerateHerePanelProps, 'buttonLabel' | 'isGenerating' | 'onCancel' | 'disabled'> & {
  onOpen: () => void;
};

function TriggerRow({ buttonLabel, isGenerating, onCancel, disabled, onOpen }: TriggerRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="primary" size="sm" onClick={onOpen} disabled={disabled || isGenerating}>
        <ButtonLabel isGenerating={isGenerating} idleIcon={Icons.Sparkles}>{buttonLabel}</ButtonLabel>
      </Button>
      {isGenerating && onCancel && (
        <Button variant="secondary" size="sm" onClick={onCancel} aria-label={`Cancel ${buttonLabel}`}>
          Cancel
        </Button>
      )}
    </div>
  );
}

type PromptFormProps = Pick<GenerateHerePanelProps, 'buttonLabel' | 'isGenerating'> & {
  prompt: string;
  onPrompt: (prompt: string) => void;
  onSubmit: () => void;
  onClose: () => void;
  closeDisabled: boolean;
};

function PromptForm({ buttonLabel, isGenerating, prompt, onPrompt, onSubmit, onClose, closeDisabled }: PromptFormProps) {
  const titleId = useId();
  return (
    <div
      role="group"
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
      className="w-full max-w-full sm:w-[26rem] rounded-xl border border-white/10 bg-slate-900/80 p-4 space-y-3 shadow-card animate-in fade-in duration-200"
    >
      <div className="flex items-center gap-2">
        <Icons.Sparkles className="w-4 h-4 text-amber-300 flex-shrink-0" aria-hidden="true" />
        <span id={titleId} className="text-sm font-semibold text-slate-100">{buttonLabel}</span>
      </div>
      <textarea
        value={prompt}
        onChange={(e) => onPrompt(e.target.value)}
        rows={3}
        aria-labelledby={titleId}
        className={`${textareaBaseClasses} w-full resize-y px-3 py-2 text-sm leading-relaxed`}
        placeholder="Describe what to generate..."
        autoFocus
      />
      <div className="flex flex-col sm:flex-row gap-2">
        <Button
          variant="primary"
          size="sm"
          onClick={onSubmit}
          disabled={!prompt.trim() || isGenerating}
          className="flex-1 sm:flex-none"
        >
          <ButtonLabel isGenerating={isGenerating} idleIcon={Icons.Wizard}>Generate</ButtonLabel>
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={onClose}
          disabled={closeDisabled}
          className="flex-1 sm:flex-none"
        >
          Cancel
        </Button>
      </div>
      <p className="text-xs text-slate-400">
        Edit the prompt above to customize what gets generated, then click Generate.
      </p>
    </div>
  );
}

/**
 * Contextual "Generate Here" inline panel.
 *
 * Renders a small gilded trigger button (the AI action on its row). On click
 * it expands into a quiet hairline panel with a pre-filled, editable context
 * prompt and Generate / Cancel — Generate being the panel's one gold action.
 */
export const GenerateHerePanel: React.FC<GenerateHerePanelProps> = ({
  buttonLabel,
  defaultPrompt,
  isGenerating,
  onGenerate,
  onCancel,
  disabled = false,
  disabledReason,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  useKeepRecordLayout(isOpen);
  const [prompt, setPrompt] = useState(defaultPrompt);

  const handleOpen = () => {
    setPrompt(defaultPrompt);
    setIsOpen(true);
  };

  const handleCancel = () => {
    if (isGenerating) onCancel?.();
    setIsOpen(false);
  };

  const handleSubmit = () => {
    if (!prompt.trim() || isGenerating) return;
    onGenerate(prompt.trim());
    setIsOpen(false);
  };

  if (disabled && disabledReason) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-400 italic">
        <Icons.AlertTriangle className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" aria-hidden="true" />
        {disabledReason}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {isOpen ? (
        <PromptForm
          buttonLabel={buttonLabel}
          isGenerating={isGenerating}
          prompt={prompt}
          onPrompt={setPrompt}
          onSubmit={handleSubmit}
          onClose={handleCancel}
          closeDisabled={isGenerating && !onCancel}
        />
      ) : (
        <TriggerRow
          buttonLabel={buttonLabel}
          isGenerating={isGenerating}
          onCancel={onCancel}
          disabled={disabled}
          onOpen={handleOpen}
        />
      )}
    </div>
  );
};
