
import React, { useState, useCallback, useLayoutEffect, useRef } from 'react';
import type { Campaign } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { inputBaseClasses } from '@/components/common/Textarea';
import { twMerge } from 'tailwind-merge';
import { campaignService } from '@/services/campaignService';
import { generateNpc } from '@/services/aiService';
import { useAiRequest } from '@/hooks/useAiRequest';
import { resolveSceneById } from '@/utils/storyDerivations';
import { CancelRequestButton } from '@/components/dialogs/CancelRequestButton';
import { requestErrorText } from '@/components/dialogs/requestErrorText';
import { NpcDraftForm, NpcDraftPreview, type NpcDraft } from './QuickNpcDraft';

interface QuickNpcGeneratorProps {
    campaign: Campaign;
    isMockMode: boolean;
    onNpcSaved: () => void;
  /** Folded, it shows nothing and keeps the prompt, the draft and the GM's changes. */
  open?: boolean;
}

const fieldClasses = twMerge(inputBaseClasses, 'w-full px-3 text-sm');

interface PromptRowProps {
  rowRef: React.RefObject<HTMLDivElement | null>;
  prompt: string;
  onPrompt: (prompt: string) => void;
  generating: boolean;
  onGenerate: () => void;
  onCancel: () => void;
}

/** Who the GM needs, and Generate, with Cancel beside it while it runs. */
function PromptRow({ rowRef, prompt, onPrompt, generating, onGenerate, onCancel }: PromptRowProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div ref={rowRef} className="space-y-2">
      <input
        ref={inputRef}
        type="text"
        value={prompt}
        onChange={(e) => onPrompt(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !generating) onGenerate(); }}
        placeholder="A suspicious merchant..."
        aria-label="Who do you need?"
        className={twMerge(fieldClasses, 'h-10')}
        autoFocus
      />
      <div className="flex items-center gap-1.5">
        <Button
          variant="primary"
          size="sm"
          onClick={onGenerate}
          disabled={!prompt.trim() || generating}
          className="h-10 flex-1"
        >
          {generating ? (
            <>
              <Icons.Loader className="w-4 h-4 animate-spin mr-2" aria-hidden="true" />
              Generating...
            </>
          ) : (
            <>
              <Icons.Sparkles className="w-4 h-4 mr-2" aria-hidden="true" />
              Generate
            </>
          )}
        </Button>
        {generating && (
          <CancelRequestButton onCancel={onCancel} focusAfter={inputRef} className="h-10 flex-shrink-0" />
        )}
      </div>
    </div>
  );
}

/** Under Save: another draft, or changes to this one. */
function AnotherOrEdit({ generating, onAnother, onCancel, onEdit }: {
  generating: boolean;
  onAnother: () => void;
  onCancel: () => void;
  onEdit: () => void;
}) {
  const anotherRef = useRef<HTMLButtonElement>(null);
  const Glyph = generating ? Icons.Loader : Icons.Sparkles;
  return (
    <div className="flex flex-wrap gap-1.5">
      <Button ref={anotherRef} variant="secondary" size="sm" onClick={onAnother} disabled={generating} className="h-10 flex-auto px-2.5">
        <Glyph className={`w-3.5 h-3.5 mr-1.5 flex-shrink-0 ${generating ? 'animate-spin' : ''}`} aria-hidden="true" />
        {generating ? 'Generating...' : 'Regenerate'}
      </Button>
      {/* Cancel stands where Edit does: the draft on its way would replace changes begun now. */}
      {generating ? (
        <CancelRequestButton onCancel={onCancel} focusAfter={anotherRef} className="h-10 flex-auto px-2.5" />
      ) : (
        <Button variant="secondary" size="sm" onClick={onEdit} className="h-10 flex-auto px-2.5">
          <Icons.Edit className="w-3.5 h-3.5 mr-1.5 flex-shrink-0" aria-hidden="true" />
          Edit
        </Button>
      )}
    </div>
  );
}

/** Someone the GM needs now: a few words become a draft, and the draft a person in the scene, not yet met. */
export const QuickNpcGenerator: React.FC<QuickNpcGeneratorProps> = ({ campaign, isMockMode, onNpcSaved, open = true }) => {
    const [npcPrompt, setNpcPrompt] = useState('');
  const { run, cancel, isLoading: npcGenerating, error: requestError } =
    useAiRequest<NpcDraft>();
  const promptRowRef = useRef<HTMLDivElement>(null);
  const previewCardRef = useRef<HTMLDivElement>(null);
  const focusPreviewRef = useRef(false);
  const npcError = requestErrorText(requestError, 'Generation failed');
  /** The draft as it was generated. It stays, with the GM's changes, until another arrives. */
  const [npcPreview, setNpcPreview] = useState<NpcDraft | null>(null);
  /** The draft as the GM has changed it, if they have. */
  const [npcEdited, setNpcEdited] = useState<NpcDraft | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const draft = npcEdited ?? npcPreview;

  useLayoutEffect(() => {
    if (npcPreview && focusPreviewRef.current) {
      focusPreviewRef.current = false;
      previewCardRef.current?.focus({ preventScroll: true });
    }
  }, [npcPreview]);

  const showDraft = useCallback((next: NpcDraft | null) => {
    setNpcPreview(next);
    setNpcEdited(null);
    setIsEditing(false);
  }, []);

  const handleGenerateQuickNpc = useCallback(async () => {
    const trimmed = npcPrompt.trim();
    if (!trimmed || npcGenerating) return;
    const campaignContext = `Campaign: ${campaign.title}\nSetting: ${campaign.setting}`;
    const outcome = await run((signal) =>
      generateNpc(trimmed, isMockMode, campaignContext, signal),
    );
    if (outcome.status === 'success') {
      focusPreviewRef.current = Boolean(promptRowRef.current?.contains(document.activeElement));
      showDraft(outcome.data);
    }
  }, [npcPrompt, npcGenerating, isMockMode, campaign.title, campaign.setting, run, showDraft]);

  /** The GM settles on the draft on screen, to keep it or not: one still on its way is dropped. */
  const settleDraft = () => {
    cancel();
    showDraft(null);
  };

  const handleSavePreviewNpc = () => {
    if (!draft) return;
    // The scene open has them from now on, and the party has not met them. With none they go on the Stage.
    const noScene = !resolveSceneById(campaign, campaign.activeSceneId);
    campaignService.bringIntoScene(campaignService.createNpc(draft), noScene);
    settleDraft();
    setNpcPrompt('');
    onNpcSaved();
  };

  if (!open) return null;
    return (
        <div className="space-y-2">
      {!draft && (
        <PromptRow
          rowRef={promptRowRef}
          prompt={npcPrompt}
          onPrompt={setNpcPrompt}
          generating={npcGenerating}
          onGenerate={handleGenerateQuickNpc}
          onCancel={cancel}
        />
      )}

            {/* NPC Preview Card */}
      {draft && !isEditing && (
        <div
          ref={previewCardRef}
          tabIndex={-1}
          className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 space-y-2 focus:outline-hidden"
        >
          <NpcDraftPreview draft={draft} />
                    {/* Save on its own line, the two alternatives under it; they wrap
                        rather than clip in a narrow column. */}
                    <div className="space-y-1.5 pt-1">
                        <Button
                            variant="primary"
                            size="sm"
                            onClick={handleSavePreviewNpc}
                            className="h-10 w-full"
                        >
                            <Icons.CheckCircle className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                            Save
                        </Button>
            <AnotherOrEdit
              generating={npcGenerating}
              onAnother={handleGenerateQuickNpc}
              onCancel={cancel}
              onEdit={() => setIsEditing(true)}
            />
                    </div>
                    <Button
                        variant="ghost"
                        size="sm"
            onClick={settleDraft}
                        className="h-9 w-full text-slate-400 hover:text-slate-200"
                    >
                        Discard
                    </Button>
                </div>
            )}

            {/* NPC Edit Mode */}
      {draft && npcPreview && isEditing && (
                <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 space-y-2">
          <NpcDraftForm original={npcPreview} draft={draft} onChange={setNpcEdited} />
                    <div className="flex flex-wrap gap-1.5">
                        <Button
                            variant="primary"
                            size="sm"
                            onClick={handleSavePreviewNpc}
                            className="h-10 flex-auto px-3"
                        >
                            <Icons.CheckCircle className="w-3.5 h-3.5 mr-1.5 flex-shrink-0" aria-hidden="true" />
                            Save
                        </Button>
                        <Button
                            variant="secondary"
                            size="sm"
              onClick={() => setIsEditing(false)}
                            className="h-10 flex-auto px-3"
                        >
                            Back to Preview
                        </Button>
                    </div>
                </div>
            )}

            {npcError && (
                <p role="alert" className="text-xs text-red-300">{npcError}</p>
            )}
        </div>
    );
};
