
import React, { useState, useCallback, useLayoutEffect, useRef } from 'react';
import type { Campaign, Scene, NPC } from '@/types';
import type { Adventure } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { inputBaseClasses, textareaBaseClasses } from '@/components/common/Textarea';
import { twMerge } from 'tailwind-merge';
import { campaignService } from '@/services/campaignService';
import { generateNpc } from '@/services/aiService';
import { useAiRequest } from '@/hooks/useAiRequest';
import { CancelRequestButton } from '@/components/dialogs/CancelRequestButton';
import { requestErrorText } from '@/components/dialogs/requestErrorText';

interface QuickNpcGeneratorProps {
    campaign: Campaign;
    activeScene: Scene | null;
    adventure: Adventure | null;
    isMockMode: boolean;
    onNpcSaved: () => void;
    /**
     * Called with the new NPC's id right after it is created, before
     * `onNpcSaved`. The Session Runner uses it to put an improvised NPC on
     * the Stage when no prepped scene is active (unstructured play) — with a
     * scene active the NPC is linked to the scene below and this still fires.
     */
    onNpcCreated?: (npcId: string) => void;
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

export const QuickNpcGenerator: React.FC<QuickNpcGeneratorProps> = ({
    campaign,
    activeScene,
    adventure,
    isMockMode,
    onNpcSaved,
    onNpcCreated,
}) => {
    const [npcPrompt, setNpcPrompt] = useState('');
  const { run, cancel, isLoading: npcGenerating, error: requestError } =
    useAiRequest<Omit<NPC, 'id' | 'factionId'>>();
  const promptRowRef = useRef<HTMLDivElement>(null);
  const previewCardRef = useRef<HTMLDivElement>(null);
  const focusPreviewRef = useRef(false);
  const npcError = requestErrorText(requestError, 'Generation failed');
    const [npcPreview, setNpcPreview] = useState<Omit<NPC, 'id' | 'factionId'> | null>(null);
    const [npcEditMode, setNpcEditMode] = useState(false);
    const [npcEditData, setNpcEditData] = useState<{ name: string; description: string; traits: string }>({ name: '', description: '', traits: '' });

  useLayoutEffect(() => {
    if (npcPreview && !npcEditMode && focusPreviewRef.current) {
      focusPreviewRef.current = false;
      previewCardRef.current?.focus({ preventScroll: true });
    }
  }, [npcPreview, npcEditMode]);

  const handleGenerateQuickNpc = useCallback(async () => {
    const trimmed = npcPrompt.trim();
    if (!trimmed || npcGenerating) return;
    setNpcPreview(null);
    setNpcEditMode(false);
    const campaignContext = `Campaign: ${campaign.title}\nSetting: ${campaign.setting}`;
    const outcome = await run((signal) =>
      generateNpc(trimmed, isMockMode, campaignContext, signal),
    );
    if (outcome.status === 'success') {
      focusPreviewRef.current = Boolean(promptRowRef.current?.contains(document.activeElement));
      setNpcPreview(outcome.data);
    }
  }, [npcPrompt, npcGenerating, isMockMode, campaign.title, campaign.setting, run]);

    const handleSavePreviewNpc = useCallback(() => {
        if (!npcPreview) return;
        const dataToSave = npcEditMode
            ? { ...npcPreview, name: npcEditData.name, description: npcEditData.description, traits: npcEditData.traits }
            : npcPreview;
        const newNpcId = campaignService.createNpc(dataToSave);

        // Auto-link to current scene if there is one
        if (activeScene && adventure) {
            const updatedNpcIds = [...activeScene.npcIds, newNpcId];
            campaignService.updateScene(adventure.id, activeScene.id, { npcIds: updatedNpcIds });
        }

        // Auto-log NPC creation to running log
        const savedName = npcEditMode ? npcEditData.name : npcPreview.name;
        campaignService.addAutoEvent('npc-created', `NPC created: ${savedName}`);

        onNpcCreated?.(newNpcId);

        setNpcPreview(null);
        setNpcEditMode(false);
        setNpcPrompt('');
        onNpcSaved();
    }, [npcPreview, npcEditMode, npcEditData, activeScene, adventure, onNpcSaved, onNpcCreated]);

    const handleEditPreviewNpc = useCallback(() => {
        if (!npcPreview) return;
        setNpcEditData({ name: npcPreview.name, description: npcPreview.description, traits: npcPreview.traits });
        setNpcEditMode(true);
    }, [npcPreview]);

    return (
        <div className="space-y-2">
      {!npcPreview && (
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
            {npcPreview && !npcEditMode && (
        <div
          ref={previewCardRef}
          tabIndex={-1}
          className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 space-y-2 focus:outline-hidden"
        >
                    <p className="font-serif text-base font-semibold leading-snug text-amber-200">{npcPreview.name}</p>
                    {npcPreview.traits && <p className="text-xs italic leading-snug text-amber-100/80">{npcPreview.traits}</p>}
                    {npcPreview.description && <p className="text-xs leading-relaxed text-slate-300 line-clamp-3">{npcPreview.description}</p>}
                    {npcPreview.exampleQuote && <p className="font-serif text-xs italic leading-snug text-amber-100/70">"{npcPreview.exampleQuote}"</p>}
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
                        <div className="flex flex-wrap gap-1.5">
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={handleGenerateQuickNpc}
                                disabled={npcGenerating}
                                className="h-10 flex-auto px-2.5"
                            >
                                <Icons.Sparkles className="w-3.5 h-3.5 mr-1.5 flex-shrink-0" aria-hidden="true" />
                                {npcGenerating ? 'Generating...' : 'Regenerate'}
                            </Button>
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={handleEditPreviewNpc}
                                className="h-10 flex-auto px-2.5"
                            >
                                <Icons.Edit className="w-3.5 h-3.5 mr-1.5 flex-shrink-0" aria-hidden="true" />
                                Edit
                            </Button>
                        </div>
                    </div>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => { setNpcPreview(null); setNpcEditMode(false); }}
                        className="h-9 w-full text-slate-400 hover:text-slate-200"
                    >
                        Discard
                    </Button>
                </div>
            )}

            {/* NPC Edit Mode */}
            {npcPreview && npcEditMode && (
                <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 space-y-2">
                    <input
                        type="text"
                        value={npcEditData.name}
                        onChange={(e) => setNpcEditData(prev => ({ ...prev, name: e.target.value }))}
                        placeholder="Name"
                        aria-label="NPC name"
                        className={twMerge(fieldClasses, 'h-10 font-serif')}
                    />
                    <textarea
                        value={npcEditData.traits}
                        onChange={(e) => setNpcEditData(prev => ({ ...prev, traits: e.target.value }))}
                        placeholder="Traits"
                        aria-label="NPC traits"
                        rows={2}
                        className={twMerge(textareaBaseClasses, 'w-full px-3 py-2 text-xs')}
                    />
                    <textarea
                        value={npcEditData.description}
                        onChange={(e) => setNpcEditData(prev => ({ ...prev, description: e.target.value }))}
                        placeholder="Description"
                        aria-label="NPC description"
                        rows={3}
                        className={twMerge(textareaBaseClasses, 'w-full px-3 py-2 text-xs')}
                    />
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
                            onClick={() => setNpcEditMode(false)}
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
