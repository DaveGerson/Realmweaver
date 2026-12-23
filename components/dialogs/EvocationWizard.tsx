
import React, { useState, useRef, useEffect } from 'react';
import { DialogShell } from '../common/DialogShell';

import type { Campaign, SceneType, NPC, Location, Faction, Item, Adventure } from '../../types/index';
import type { BatchAddData } from '../../types/index';
import { generateChatResponse } from '../../services/aiService';
import { resolveBatchLinks } from '../../services/linking/batchLinks';
import { DraftLinkReview, reviewDraftLinks } from '../common/DraftLinkReview';
import { buildCampaignContext } from '../../services/contextBuilder';
import { useAiRequest } from '../../hooks/useAiRequest';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { Switch } from '../common/Switch';
import { DialogPanel, DialogHeader } from '../common/DialogFrame';
import { inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import { twMerge } from 'tailwind-merge';
import { produce } from 'immer';

// Editors
import { NpcEditor } from '../editors/NpcEditor';
import { LocationEditor } from '../editors/LocationEditor';
import { FactionEditor } from '../editors/FactionEditor';
import { ItemEditor } from '../editors/ItemEditor';
import { AdventureEditor } from '../editors/AdventureEditor';
import { ArticleEditor } from '../editors/ArticleEditor';
import { newId } from '../../utils/newId';
import {
  evokeBatch, isReadyAdventure,
  type AdventureDetailedPrompt, type ChatMessage, type DetailedPrompts, type EvocationRequest, type EvokedBatch,
  type SceneDetailedPrompt, type SimpleDetailedPrompt,
} from './evocationBatch';
import { requestErrorText } from './requestErrorText';
import { useCancellableChat } from './useCancellableChat';

interface EvocationWizardProps {
  campaign: Campaign;
  onClose: () => void;
  onAddToCampaign: (data: BatchAddData) => void;
  isMockMode: boolean;
}

type Mode = 'simple' | 'detailed' | 'ingest' | 'chat';
type EntityType = 'npcs' | 'locations' | 'factions' | 'items'; // Adventures handled separately now

// Extended types to include IDs for local editing state
interface WizardStateData {
    npcs: NPC[];
    locations: Location[];
    factions: Faction[];
    adventures: Adventure[];
    items: Item[];
}

// Keep all proposals editable on their own records. Other records should
// show only memberships and children the GM has actually chosen to save.
function previewDrafts(drafts: WizardStateData, approved: ReturnType<typeof reviewDraftLinks>['data']) {
  return {
    ...drafts,
    locations: drafts.locations.map(place => ({
      ...place, subLocationIds: approved.locations.filter(l => l.parentLocationId === place.id).map(l => l.id),
    })),
    factions: drafts.factions.map(group => ({
      ...group, memberIds: approved.npcs.filter(n => n.factionId === group.id).map(n => n.id),
    })),
  };
}

function withDrafts(campaign: Campaign, drafts: WizardStateData): Campaign {
  return {
    ...campaign,
    npcs: [...campaign.npcs, ...drafts.npcs],
    locations: [...campaign.locations, ...drafts.locations],
    factions: [...campaign.factions, ...drafts.factions],
    items: [...campaign.items, ...drafts.items],
    adventures: [...campaign.adventures, ...drafts.adventures],
  };
}

type SelectionState = {
    npcs: boolean[];
    locations: boolean[];
    factions: boolean[];
    adventures: boolean[];
    items: boolean[];
}

const initialDetailedPrompts: DetailedPrompts = {
    npcs: [], locations: [], factions: [], adventures: [], items: []
};

const LOADING_MESSAGES: Record<Mode, string> = {
  simple: 'Generating from theme...',
  detailed: 'Generating from prompts...',
  ingest: 'Parsing document...',
  chat: 'Generating from chat...',
};

/** What each mode would ask for if the GM pressed Generate on it now. */
type RequestsByMode = { [M in Mode]: Extract<EvocationRequest, { mode: M }> };

/** Whether the GM has given the mode anything to work from. */
function hasSomethingToEvoke(request: EvocationRequest): boolean {
  switch (request.mode) {
    case 'simple': return !!request.prompt.trim();
    case 'ingest': return !!request.text.trim();
    case 'chat': return request.history.length > 0;
    case 'detailed': {
      const { npcs, locations, factions, items, adventures } = request.prompts;
      return [npcs, locations, factions, items].flat().some(p => p.prompt.trim() !== '') || adventures.some(isReadyAdventure);
    }
  }
}

/** Whether closing would lose work: a batch not added or on its way, or any mode's words, a chat line not sent yet included. */
function holdsWork(batch: WizardStateData | null, { simple, detailed, ingest, chat }: RequestsByMode, chatInput: string, isLoading: boolean): boolean {
  const { npcs, locations, factions, items, adventures } = detailed.prompts;
  const prompts = [npcs, locations, factions, items, adventures, ...adventures.map(a => a.scenes)].flat().map(p => p.prompt);
  return isLoading || batch !== null || chat.history.length > 0
    || [simple.prompt, ...Object.values(simple.qualifiers), ingest.text, chatInput, ...prompts].some(text => text.trim() !== '');
}

/** The wizard's way out, whichever control is used: it asks first when there is work that closing would lose. */
function useDismiss(hasUnsavedWork: boolean, onClose: () => void) {
  const { confirm } = useConfirmDialog();
  return async () => {
    if (hasUnsavedWork) {
      const discard = await confirm(
        'Discard this evocation?',
        "What you've written or generated here hasn't been added to your campaign. Closing now loses it.",
        { confirmLabel: 'Discard', cancelLabel: 'Keep working', variant: 'danger' },
      );
      if (!discard) return;
    }
    onClose();
  };
}

/** The wizard's brainstorming chat, held by the wizard so a reply still lands while another mode is shown. */
function useWizardChat(campaign: Campaign, useCampaignContext: boolean, isMockMode: boolean) {
  const chat = useCancellableChat<ChatMessage, string>();
  async function send() {
    if (!chat.input.trim()) return;
    const line: ChatMessage = { role: 'user', text: chat.input };
    const history = [...chat.messages, line];
    const campaignContext = useCampaignContext ? buildCampaignContext({ variant: 'generation', campaign }) : undefined;
    const outcome = await chat.ask(line, signal => generateChatResponse(history, campaignContext, isMockMode, signal));
    if (outcome.status === 'cancelled') return;
    const text = outcome.status === 'success' ? outcome.data : 'Sorry, I encountered an error. Please try again.';
    chat.setMessages(shown => [...shown, { role: 'model', text }]);
  }
  return { ...chat, send };
}

export const EvocationWizard: React.FC<EvocationWizardProps> = ({ campaign, onClose, onAddToCampaign, isMockMode }) => {
    const [mode, setMode] = useState<Mode>('simple');
    const [useCampaignContext, setUseCampaignContext] = useState(true);

    // Mode-specific State
    const [simplePrompt, setSimplePrompt] = useState('');
    const [qualifiers, setQualifiers] = useState({ theme: '', conflict: '', locations: '' });
    const [detailedPrompts, setDetailedPrompts] = useState<DetailedPrompts>(initialDetailedPrompts);
    const [ingestedText, setIngestedText] = useState('');
  const chat = useWizardChat(campaign, useCampaignContext, isMockMode);

    // Generation State
  const generateRequest = useAiRequest<EvokedBatch>();
  const isLoading = generateRequest.isLoading;
  const [loadingMessage, setLoadingMessage] = useState('Evoking...');
  const [detailedProgress, setDetailedProgress] = useState<{ completed: number; total: number } | null>(null);
  // About the batch under review, so it goes only when that batch is replaced.
  const [batchWarning, setBatchWarning] = useState<string | null>(null);
  const error = requestErrorText(generateRequest.error, 'An error occurred during generation.') ?? batchWarning;
    const [generatedData, setGeneratedData] = useState<WizardStateData | null>(null);
    const [selection, setSelection] = useState<SelectionState | null>(null);

    // Editing State
    const [editingEntity, setEditingEntity] = useState<{ type: keyof WizardStateData, index: number } | null>(null);


    const fileInputRef = useRef<HTMLInputElement>(null);
    // The scrolling body (panels stacked on a phone), the results panel, and a
    // flag set by a fresh generation so the body can bring the results up.
    const bodyRef = useRef<HTMLDivElement>(null);
    const resultsRef = useRef<HTMLElement>(null);
    const revealResultsRef = useRef(false);

  const [unchecked, setUnchecked] = useState<string[]>([]);
  const [unresolved, setUnresolved] = useState<string[]>([]);

  const processGeneratedData = (data: BatchAddData) => {
    const warnings: string[] = [];
    const hydratedData = resolveBatchLinks(campaign, data, issue => warnings.push(issue));
    setUnresolved(warnings);
    // Detailed mode uses links explicitly picked by the GM. All inferred
    // relationships start unchecked. Manual edits in the preview are choices.
    // Only these two fields are overwritten from the Detailed form's selectors.
    const inferred = reviewDraftLinks(hydratedData, campaign, (_, field) =>
      mode === 'detailed' && (field === 'faction' || field === 'parent'));
    setUnchecked(inferred.choices.filter(choice => !choice.checked).map(choice => choice.key));

    revealResultsRef.current = true;
    // An edit left open belongs to the batch this one replaces.
    setEditingEntity(null);
        setGeneratedData(hydratedData);
        setSelection({
            npcs: Array(hydratedData.npcs.length).fill(true),
            locations: Array(hydratedData.locations.length).fill(true),
            factions: Array(hydratedData.factions.length).fill(true),
            adventures: Array(hydratedData.adventures.length).fill(true),
            items: Array(hydratedData.items.length).fill(true),
        });
    }

  const requests: RequestsByMode = {
    simple: { mode: 'simple', prompt: simplePrompt, qualifiers },
    detailed: { mode: 'detailed', prompts: detailedPrompts },
    ingest: { mode: 'ingest', text: ingestedText },
    chat: { mode: 'chat', history: chat.messages },
  };

  // The batch under review stays until a new one arrives: a Cancel or a failure leaves it as it was.
  const handleGenerate = async () => {
    setDetailedProgress(null);
    setLoadingMessage(LOADING_MESSAGES[mode]);
    const campaignContext = useCampaignContext ? buildCampaignContext({ variant: 'generation', campaign, sceneLinks: 'roster' }) : undefined;
    const outcome = await generateRequest.run(signal => evokeBatch(requests[mode], {
      isMockMode, campaignContext, signal,
      onProgress: (completed, total) => setDetailedProgress({ completed, total }),
    }));
    if (outcome.status === 'cancelled') return;
    if (outcome.status === 'error') {
      console.error(outcome.error);
      return;
    }
    setBatchWarning(outcome.data.warning);
    processGeneratedData(outcome.data.data);
  };

  const reviewed = React.useMemo(() => {
    if (!generatedData || !selection) return null;
    const selected = {
      npcs: generatedData.npcs.filter((_, i) => selection.npcs[i]),
      locations: generatedData.locations.filter((_, i) => selection.locations[i]),
      factions: generatedData.factions.filter((_, i) => selection.factions[i]),
      items: generatedData.items.filter((_, i) => selection.items[i]),
    };
    const { choices, data, incomplete } = reviewDraftLinks(selected, campaign, key => !unchecked.includes(key));
    const adventures = generatedData.adventures.filter((_, i) => selection.adventures[i]);
    return { choices, incomplete, data: { ...data, adventures }, drafts: previewDrafts(generatedData, data) };
  }, [generatedData, selection, campaign, unchecked]);

    const handleSelectionChange = (type: keyof SelectionState, index: number, isChecked: boolean) => {
        if (!selection) return;
        setSelection(produce(draft => {
            if (draft) {
                draft[type][index] = isChecked;
            }
        }));
    };

    const handleSelectAll = (type: keyof SelectionState, checked: boolean) => {
        if (!selection) return;
        setSelection(produce(draft => {
            if (draft) {
                draft[type] = draft[type].map(() => checked);
            }
        }));
    };

  // A single editor action may flush a text change and then change a link.
  // Apply both to the latest draft, even when React batches their updates.
  const handleUpdateEntity = (type: keyof WizardStateData, id: string, updates: object) => {
    setGeneratedData(previous => previous && produce(previous, draft => {
      const row = draft[type].find(record => record.id === id);
      if (row) Object.assign(row, updates);
    }));
  };

  const handleDeleteEntity = (type: keyof WizardStateData, index: number) => {
    setGeneratedData(previous => previous && produce(previous, draft => {
      draft[type].splice(index, 1);
    }));
    setSelection(previous => previous && produce(previous, draft => {
      draft[type].splice(index, 1);
    }));
    setEditingEntity(null);
  };

  const hasPrompts = hasSomethingToEvoke(requests[mode]);
  const handleDismiss = useDismiss(holdsWork(generatedData, requests, chat.input, isLoading), onClose);
    const hasGeneratedData = generatedData && selection;
    
  const preview = React.useMemo(() => reviewed ? withDrafts(campaign, reviewed.drafts) : campaign,
    [campaign, reviewed]);

    // On a narrow screen the two panels stack inside one scrolling body, so a
    // finished generation lands below the fold. Bring the results up by
    // scrolling that body — never scrollIntoView, which would also drag the
    // page behind the dialog. Only for a fresh generation, not for edits.
    useEffect(() => {
        if (!generatedData || !revealResultsRef.current) return;
        revealResultsRef.current = false;
        const body = bodyRef.current;
        const results = resultsRef.current;
        if (!body || !results || body.scrollHeight <= body.clientHeight + 1) return;
        const top = body.scrollTop + results.getBoundingClientRect().top - body.getBoundingClientRect().top;
        const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (typeof body.scrollTo === 'function') {
            body.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
        } else {
            body.scrollTop = top;
        }
    }, [generatedData]);

    const generateLabel = mode === 'chat' ? 'Generate Entities from Chat' : 'Generate';

    return (
    <DialogShell isOpen={true} onClose={() => void handleDismiss()} ariaLabel="Evocation Wizard">
            <DialogPanel size="xl" className="h-[calc(100dvh-1rem)] sm:h-[min(56rem,calc(100dvh-3rem))]">
                <DialogHeader
                    icon="Wizard"
                    eyebrow="Fill your world"
                    title="Evocation Wizard"
          onClose={() => void handleDismiss()}
                    closeLabel="Close Wizard"
                    actions={
                        <Switch
                            checked={useCampaignContext}
                            onChange={setUseCampaignContext}
                            label="Use Campaign Context"
                            hideLabelOnPhone
                            title="Ground the generation in your campaign's existing world"
                        />
                    }
                />

                {/* Phone: the two panels stack and this body scrolls. From lg: side by side, each panel scrolls on its own. */}
                <div ref={bodyRef} className="custom-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
                    {/* --- Left Panel: Controls --- */}
                    <section aria-label="Evocation controls" className="flex flex-shrink-0 flex-col border-b border-white/[0.06] lg:min-h-0 lg:w-1/2 lg:flex-shrink lg:border-b-0 lg:border-r">
                        <div className="flex-shrink-0 px-5 pt-4 sm:px-6">
                            <div className="grid grid-cols-4 gap-1 rounded-xl border border-white/[0.07] bg-slate-950/50 p-1">
                                <ModeButton label="Simple" icon={Icons.Sparkles} isActive={mode === 'simple'} onClick={() => setMode('simple')} />
                                <ModeButton label="Detailed" icon={Icons.Setting} isActive={mode === 'detailed'} onClick={() => setMode('detailed')} />
                                <ModeButton label="Ingest" icon={Icons.FileText} isActive={mode === 'ingest'} onClick={() => setMode('ingest')} />
                                <ModeButton label="Chat" icon={Icons.Social} isActive={mode === 'chat'} onClick={() => setMode('chat')} />
                            </div>
                        </div>
                        <div className="custom-scrollbar px-5 py-5 sm:px-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                            {mode === 'simple' && <SimpleModeView prompt={simplePrompt} onPromptChange={setSimplePrompt} qualifiers={qualifiers} onQualifiersChange={setQualifiers} />}
                            {mode === 'detailed' && <DetailedModeView campaign={campaign} prompts={detailedPrompts} onPromptsChange={setDetailedPrompts} />}
                            {mode === 'ingest' && <IngestModeView text={ingestedText} onTextChange={setIngestedText} fileInputRef={fileInputRef} />}
              {mode === 'chat' && <ChatModeView chat={chat} />}
                        </div>
                        <div className="flex-shrink-0 border-t border-white/[0.06] px-5 py-4 sm:px-6">
                            {error && <p className="mb-2.5 text-center text-xs leading-relaxed text-red-300" role="alert">{error}</p>}
                            {/* The gilded action is whichever step comes next: Generate until there are results, then Add Selected. */}
              <div className="flex items-center gap-2">
                <Button
                  onClick={handleGenerate}
                  disabled={isLoading || !hasPrompts}
                  variant={hasGeneratedData ? 'secondary' : 'primary'}
                  className="flex-1"
                >
                  {isLoading
                    ? <><Icons.Sparkles className="mr-2 h-4 w-4 animate-ember" />{loadingMessage}</>
                    : <><Icons.Sparkles className="mr-2 h-4 w-4" />{generateLabel}</>}
                </Button>
                {isLoading && (
                  <Button variant="ghost" size="sm" onClick={generateRequest.cancel} className="flex-shrink-0">
                    Cancel
                  </Button>
                )}
              </div>
                        </div>
                    </section>

                    {/* --- Right Panel: Results --- */}
                    <section ref={resultsRef} aria-labelledby="evocation-results-heading" className="flex flex-shrink-0 flex-col lg:min-h-0 lg:w-1/2 lg:flex-shrink">
                        <div className="flex-shrink-0 border-b border-white/[0.06] px-5 py-3.5 sm:px-6">
                            <h3 id="evocation-results-heading" className="text-base font-semibold text-slate-50">Generated Entities</h3>
                        </div>
                        <div className="custom-scrollbar px-5 py-5 sm:px-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
              {isLoading && <EvocationProgress message={loadingMessage} progress={detailedProgress} aboveResults={!!hasGeneratedData} />}
                            {!isLoading && !hasGeneratedData && (
                                <div className="flex h-full min-h-[10rem] flex-col items-center justify-center px-4 text-center">
                                    <Icons.Wizard className="mb-3 h-8 w-8 text-slate-500" aria-hidden="true" />
                                    <p className="max-w-xs text-sm italic text-slate-400">
                                        Your generated world entities will appear here once the evocation is complete.
                                    </p>
                                </div>
                            )}
                            {hasGeneratedData && (
                                <div className="animate-fade-in space-y-3">
                  {reviewed && (
                    <DraftLinkReview choices={reviewed.choices} warnings={[...unresolved, ...reviewed.incomplete]}
                      onChoice={(key, keep) => setUnchecked(prev => keep ? prev.filter(k => k !== key) : [...prev, key])} />
                  )}
                                    <ResultsSection title="NPCs" items={generatedData.npcs} selection={selection.npcs} onSelect={(i, c) => handleSelectionChange('npcs', i, c)} onSelectAll={(c) => handleSelectAll('npcs', c)} onEdit={(i) => setEditingEntity({ type: 'npcs', index: i })} />
                                    <ResultsSection title="Locations" items={generatedData.locations} selection={selection.locations} onSelect={(i, c) => handleSelectionChange('locations', i, c)} onSelectAll={(c) => handleSelectAll('locations', c)} onEdit={(i) => setEditingEntity({ type: 'locations', index: i })} />
                                    <ResultsSection title="Factions" items={generatedData.factions} selection={selection.factions} onSelect={(i, c) => handleSelectionChange('factions', i, c)} onSelectAll={(c) => handleSelectAll('factions', c)} onEdit={(i) => setEditingEntity({ type: 'factions', index: i })} />
                                    <ResultsSection title="Items" items={generatedData.items} selection={selection.items} onSelect={(i, c) => handleSelectionChange('items', i, c)} onSelectAll={(c) => handleSelectAll('items', c)} onEdit={(i) => setEditingEntity({ type: 'items', index: i })} />
                                    <ResultsSection title="Adventures" items={generatedData.adventures} selection={selection.adventures} onSelect={(i, c) => handleSelectionChange('adventures', i, c)} onSelectAll={(c) => handleSelectAll('adventures', c)} onEdit={(i) => setEditingEntity({ type: 'adventures', index: i })} />
                                </div>
                            )}
                        </div>
            {reviewed && (
                            // Sticks to the bottom of the stacked (phone) body while the results are in view.
                            <div className="sticky bottom-0 flex-shrink-0 border-t border-white/[0.06] bg-slate-900/95 px-5 py-4 backdrop-blur-sm sm:px-6 lg:static lg:bg-transparent lg:backdrop-blur-none">
                <Button onClick={() => onAddToCampaign(reviewed.data)} className="w-full">
                                    <Icons.Plus className="mr-2 h-4 w-4" />Add Selected to Campaign
                                </Button>
                            </div>
                        )}
                    </section>
                </div>

                {/* --- Editing overlay --- */}
        {editingEntity && reviewed && (
                    <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/90 p-2 backdrop-blur-sm animate-in fade-in duration-200 sm:p-4">
                        <div className="relative flex h-full w-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-900 shadow-float">
                            <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3 sm:px-5">
                                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300/90">Edit before adding</p>
                                <Button size="sm" onClick={() => setEditingEntity(null)}>
                                    <Icons.Check className="mr-1.5 h-4 w-4" /> Done
                                </Button>
                            </div>
                            <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-2 sm:p-4">
                {editingEntity.type === 'npcs' && (
                  <NpcEditor
                    isPreview campaign={preview}
                    npc={reviewed.drafts.npcs[editingEntity.index]}
                    factions={preview.factions}
                    allNpcs={preview.npcs}
                    playerCharacters={campaign.playerCharacters}
                    onUpdate={(id, data) => handleUpdateEntity('npcs', id, data)}
                    onDelete={() => handleDeleteEntity('npcs', editingEntity.index)}
                    isMockMode={isMockMode}
                  />
                )}
                {editingEntity.type === 'locations' && (
                  <LocationEditor
                    isPreview campaign={preview}
                    location={reviewed.drafts.locations[editingEntity.index]}
                    allLocations={preview.locations}
                    allFactions={preview.factions}
                    onUpdate={(id, data) => handleUpdateEntity('locations', id, data)}
                    onDelete={() => handleDeleteEntity('locations', editingEntity.index)}
                    isMockMode={isMockMode}
                  />
                )}
                {editingEntity.type === 'factions' && (
                  <FactionEditor
                    isPreview campaign={preview}
                    allLocations={preview.locations}
                    faction={reviewed.drafts.factions[editingEntity.index]}
                    allNpcs={preview.npcs}
                    onUpdate={(id, data) => handleUpdateEntity('factions', id, data)}
                    onDelete={() => handleDeleteEntity('factions', editingEntity.index)}
                    isMockMode={isMockMode}
                  />
                )}
                {editingEntity.type === 'items' && (
                  <ItemEditor
                    isPreview campaign={preview}
                    item={reviewed.drafts.items[editingEntity.index]}
                    onUpdate={(id, data) => handleUpdateEntity('items', id, data)}
                    onDelete={() => handleDeleteEntity('items', editingEntity.index)}
                    isMockMode={isMockMode}
                  />
                )}
                {editingEntity.type === 'adventures' && (
                  <AdventureEditor
                    adventure={reviewed.drafts.adventures[editingEntity.index]}
                    isPreview
                    campaign={preview}
                    onUpdate={(id, data) => handleUpdateEntity('adventures', id, data)}
                    isMockMode={isMockMode}
                  />
                )}
                            </div>
                        </div>
                    </div>
                )}
            </DialogPanel>
        </DialogShell>
    );
};

/** The wait for a batch. Its Cancel is the one beside Generate. */
function EvocationProgress({ message, progress, aboveResults }: {
  message: string;
  progress: { completed: number; total: number } | null;
  /** The last batch is still listed below, so this takes only the room it needs. */
  aboveResults: boolean;
}) {
  return (
    <div
      className={twMerge('flex h-full min-h-[14rem] flex-col items-center justify-center text-center', aboveResults && 'mb-5 h-auto min-h-0')}
      role="status"
    >
      <Icons.Wizard className="mb-4 h-12 w-12 animate-ember text-amber-300" aria-hidden="true" />
      <p className="font-serif text-lg text-slate-200">The mists of creation swirl...</p>
      <p className="mt-1 text-sm text-slate-400">{message}</p>
      {progress && progress.total > 0 && (
        <div className="mt-4 w-48 space-y-2">
          <p className="text-center text-xs tabular-nums text-amber-200">
            Generating... {progress.completed} of {progress.total} complete
          </p>
          <div className="h-1.5 w-full rounded-full bg-white/[0.08]">
            <div
              className="h-1.5 rounded-full bg-amber-400 transition-all duration-300"
              style={{ width: `${Math.round((progress.completed / progress.total) * 100)}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Mode views ───────────────────────────────────────────────────────────────

const MODE_TITLE_CLASSES = 'text-lg font-semibold text-slate-50';
const MODE_LEDE_CLASSES = 'text-sm leading-relaxed text-slate-400';
const FIELD_LABEL_CLASSES = 'mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400';

const SimpleModeView = ({ prompt, onPromptChange, qualifiers, onQualifiersChange }) => (
    <div className="space-y-4">
        <h3 className={MODE_TITLE_CLASSES}>Simple Generation</h3>
        <p className={MODE_LEDE_CLASSES}>Provide a central theme or idea. The AI will generate a cohesive set of entities to flesh out your world based on this concept.</p>
        <textarea value={prompt} onChange={(e) => onPromptChange(e.target.value)} placeholder="e.g., A floating city powered by a trapped storm elemental." rows={4} aria-label="Theme" className={twMerge(textareaBaseClasses, 'w-full resize-y px-3 py-2 text-sm')} />
        <div>
            <p className={FIELD_LABEL_CLASSES}>Optional Qualifiers</p>
            <div className="space-y-2">
                <input type="text" value={qualifiers.theme} onChange={e => onQualifiersChange(p => ({...p, theme: e.target.value}))} placeholder="Theme/Genre (e.g., Political Intrigue, Cosmic Horror)" aria-label="Theme or genre" className={`${inputBaseClasses} w-full px-3 py-2 text-sm`} />
                <input type="text" value={qualifiers.conflict} onChange={e => onQualifiersChange(p => ({...p, conflict: e.target.value}))} placeholder="Central Conflict (e.g., A brewing civil war)" aria-label="Central conflict" className={`${inputBaseClasses} w-full px-3 py-2 text-sm`} />
                <input type="text" value={qualifiers.locations} onChange={e => onQualifiersChange(p => ({...p, locations: e.target.value}))} placeholder="Key Locations (e.g., The Obsidian Spire, Sunken Market)" aria-label="Key locations" className={`${inputBaseClasses} w-full px-3 py-2 text-sm`} />
            </div>
        </div>
    </div>
);

const DetailedModeView = ({ campaign, prompts, onPromptsChange }) => {
    // --- Detailed Prompt Handlers ---
    // FIX: Explicitly type the `draft` object in `produce` callbacks to resolve type inference issues. This fixes errors and removes the need for type casting.
    const handleAddSimplePrompt = (type: EntityType) => onPromptsChange(produce((draft: DetailedPrompts) => { draft[type].push({ id: newId(), prompt: '' }); }));
    const handleRemoveSimplePrompt = (type: EntityType, id: string) => onPromptsChange(produce((draft: DetailedPrompts) => {
        const items = draft[type];
        const index = items.findIndex(p => p.id === id);
        if (index > -1) {
            items.splice(index, 1);
        }
    }));
    const handleSimplePromptChange = (type: EntityType, id: string, prompt: string, linkId?: string) => {
        onPromptsChange(produce((draft: DetailedPrompts) => {
            const item = draft[type].find(p => p.id === id);
            if (item) {
                item.prompt = prompt;
                if (linkId !== undefined) {
                    item.linkId = (linkId && linkId !== 'none') ? linkId : undefined;
                }
            }
        }));
    };
    const handleAddAdventure = () => onPromptsChange(produce((draft: DetailedPrompts) => { draft.adventures.push({ id: newId(), prompt: '', scenes: [{ id: newId(), prompt: '' }] }); }));
    const handleRemoveAdventure = (id: string) => onPromptsChange(produce((draft: DetailedPrompts) => { draft.adventures = draft.adventures.filter(a => a.id !== id); }));
    const handleAdventureChange = (id: string, prompt: string) => onPromptsChange(produce((draft: DetailedPrompts) => { const adv = draft.adventures.find(a => a.id === id); if(adv) adv.prompt = prompt; }));
    const handleAddScene = (adventureId: string) => onPromptsChange(produce((draft: DetailedPrompts) => { const adv = draft.adventures.find(a => a.id === adventureId); if(adv) adv.scenes.push({ id: newId(), prompt: '' }); }));
    const handleRemoveScene = (adventureId: string, sceneId: string) => onPromptsChange(produce((draft: DetailedPrompts) => { const adv = draft.adventures.find(a => a.id === adventureId); if(adv) adv.scenes = adv.scenes.filter(s => s.id !== sceneId); }));
    const handleSceneChange = (adventureId: string, sceneId: string, prompt: string, type: SceneType | 'none') => {
        onPromptsChange(produce((draft: DetailedPrompts) => {
            const adv = draft.adventures.find(a => a.id === adventureId);
            if(adv) { const scene = adv.scenes.find(s => s.id === sceneId); if(scene) { scene.prompt = prompt; scene.type = type === 'none' ? undefined : type; } }
        }));
    };

    return (
        <div className="space-y-4">
            <h3 className={MODE_TITLE_CLASSES}>Detailed Generation</h3>
            <p className={MODE_LEDE_CLASSES}>Add specific prompts for each entity you want to create. You can link new NPCs to existing factions and new locations to parent locations.</p>
            <div className="space-y-2.5">
                <SimpleDetailedSection title="NPCs" items={prompts.npcs} onAdd={() => handleAddSimplePrompt('npcs')} onRemove={(id) => handleRemoveSimplePrompt('npcs', id)} onChange={(id, p, l) => handleSimplePromptChange('npcs', id, p, l)} linkOptions={campaign.factions.map(f => ({ value: f.id, label: f.name }))} linkNoun="Faction" />
                <SimpleDetailedSection title="Locations" items={prompts.locations} onAdd={() => handleAddSimplePrompt('locations')} onRemove={(id) => handleRemoveSimplePrompt('locations', id)} onChange={(id, p, l) => handleSimplePromptChange('locations', id, p, l)} linkOptions={campaign.locations.map(l => ({ value: l.id, label: l.name }))} linkNoun="Parent" />
                <SimpleDetailedSection title="Factions" items={prompts.factions} onAdd={() => handleAddSimplePrompt('factions')} onRemove={(id) => handleRemoveSimplePrompt('factions', id)} onChange={(id, p) => handleSimplePromptChange('factions', id, p)} />
                <SimpleDetailedSection title="Items" items={prompts.items} onAdd={() => handleAddSimplePrompt('items')} onRemove={(id) => handleRemoveSimplePrompt('items', id)} onChange={(id, p) => handleSimplePromptChange('items', id, p)} />
                <AdventureDetailedSection items={prompts.adventures} onAdd={handleAddAdventure} onRemove={handleRemoveAdventure} onChange={handleAdventureChange} onAddScene={handleAddScene} onRemoveScene={handleRemoveScene} onSceneChange={handleSceneChange} />
            </div>
        </div>
    );
};

const IngestModeView = ({ text, onTextChange, fileInputRef }) => {
    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (event) => onTextChange(event.target?.result as string);
            reader.readAsText(file);
        }
    };
    return (
        <div className="space-y-4">
            <h3 className={MODE_TITLE_CLASSES}>Ingest Document</h3>
            <p className={MODE_LEDE_CLASSES}>Paste your existing campaign notes or upload a text file (.txt, .md, .json). The AI will read the document and extract any recognizable entities like NPCs, locations, and adventures.</p>
            <textarea value={text} onChange={(e) => onTextChange(e.target.value)} placeholder="Paste your campaign notes here..." rows={12} aria-label="Campaign notes to ingest" className={twMerge(textareaBaseClasses, 'w-full resize-y px-3 py-2 text-sm leading-relaxed')} />
            <input type="file" ref={fileInputRef} onChange={handleFileChange} accept=".txt,.md,.json" className="hidden" />
            <Button onClick={() => fileInputRef.current?.click()} variant="secondary" className="w-full"><Icons.FileUp className="mr-2 h-4 w-4" />Upload File</Button>
        </div>
    );
};

function ChatModeView({ chat }: { chat: ReturnType<typeof useWizardChat> }) {
  const { messages: history, input, isAnswering: isChatting } = chat;
    const listRef = useRef<HTMLDivElement>(null);

    // Keep the newest message in view by scrolling the transcript itself
    // (scrollIntoView would also scroll the dialog body and the page).
    useEffect(() => {
        const el = listRef.current;
        if (!el) return;
        const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (typeof el.scrollTo === 'function') {
            el.scrollTo({ top: el.scrollHeight, behavior: reduceMotion ? 'auto' : 'smooth' });
        } else {
            el.scrollTop = el.scrollHeight;
        }
    }, [history, isChatting]);

    return (
        <div className="flex h-full flex-col gap-4">
            <div className="space-y-2">
                <h3 className={MODE_TITLE_CLASSES}>Chat Assistant</h3>
                <p className={MODE_LEDE_CLASSES}>Describe your ideas conversationally. The assistant will help you brainstorm and develop them. When you're ready, click "Generate Entities from Chat" below.</p>
            </div>
            <div ref={listRef} className="surface-inset custom-scrollbar flex min-h-[16rem] flex-1 flex-col gap-3 overflow-y-auto rounded-xl p-3 lg:min-h-[12rem]">
                {history.length === 0 && !isChatting && (
                    <p className="m-auto max-w-xs text-center text-sm italic text-slate-400">
                        Start with a place, a feud or a mood — and build on it together.
                    </p>
                )}
                {history.map((msg, index) => (
                    <div
                        key={index}
                        className={twMerge(
                            'w-fit max-w-[85%] rounded-2xl px-3.5 py-2.5',
                            msg.role === 'user'
                                ? 'self-end rounded-br-md border border-amber-300/25 bg-amber-400/[0.14] text-amber-50'
                                : 'self-start rounded-bl-md border border-white/[0.07] bg-white/[0.04] text-slate-100'
                        )}
                    >
                        <p className={twMerge('whitespace-pre-wrap text-sm leading-relaxed', msg.role === 'model' && 'font-serif text-[15px]')}>{msg.text}</p>
                    </div>
                ))}
                {isChatting && (
          <div className="flex items-center gap-2 self-start" role="status" aria-label="The assistant is writing">
            <div className="rounded-2xl rounded-bl-md border border-white/[0.07] bg-white/[0.04] px-3.5 py-2.5">
              <Icons.Sparkles className="h-4 w-4 animate-ember text-amber-300" aria-hidden="true" />
            </div>
            <Button variant="ghost" size="sm" onClick={chat.cancel}>
              Cancel
            </Button>
                    </div>
                )}
            </div>
            <div className="flex items-center gap-2">
        <input type="text" value={input} onChange={e => chat.setInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && void chat.send()} disabled={isChatting} placeholder="Let's create a mysterious forest..." aria-label="Message the assistant" className={`${inputBaseClasses} min-w-0 flex-1 px-3 py-2 text-sm`} />
        <Button onClick={chat.send} disabled={isChatting || !input.trim()} variant="secondary" className="flex-shrink-0"><Icons.Send className="mr-1.5 h-4 w-4" />Send</Button>
            </div>
        </div>
    )
}

/** One segment of the mode switcher — a segmented control, never a solid gold fill. */
const ModeButton = ({ label, icon: Icon, isActive, onClick }: { label: string; icon: React.ElementType, isActive: boolean; onClick: () => void; }) => (
    <button
        type="button"
        onClick={onClick}
        aria-pressed={isActive}
        className={twMerge(
            'flex min-h-11 w-full flex-col items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-xs font-semibold transition-colors sm:flex-row sm:gap-2 sm:px-3 sm:text-sm',
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70',
            isActive ? 'bg-white/[0.08] text-slate-50 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
        )}
    >
        <Icon className={twMerge('h-4 w-4 flex-shrink-0', isActive && 'text-amber-300')} aria-hidden="true" />
        {label}
    </button>
);

interface SimpleDetailedSectionProps {
    title: string;
    items: SimpleDetailedPrompt[];
    onAdd: () => void;
    onRemove: (id: string) => void;
    onChange: (id: string, prompt: string, linkId?: string) => void;
    linkOptions?: { value: string; label: string }[];
    linkNoun?: string;
}

/** The collapsible header row shared by the Detailed-mode sections. */
const SectionToggle: React.FC<{ title: string; count: number; isExpanded: boolean; onToggle: () => void }> = ({ title, count, isExpanded, onToggle }) => (
    <button
        type="button"
        onClick={onToggle}
        aria-expanded={isExpanded}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70"
    >
        <span className="text-sm font-semibold text-slate-100">{title}</span>
        <span className="flex items-center gap-2">
            {count > 0 && <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-xs tabular-nums text-slate-300">{count}</span>}
            <Icons.ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${isExpanded ? 'rotate-0' : '-rotate-90'}`} aria-hidden="true" />
        </span>
    </button>
);

const SimpleDetailedSection: React.FC<SimpleDetailedSectionProps> = ({ title, items, onAdd, onRemove, onChange, linkOptions, linkNoun }) => {
    const [isExpanded, setIsExpanded] = useState(items.length > 0);
    const noun = title.slice(0, -1);
    return (
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.025]">
            <SectionToggle title={title} count={items.length} isExpanded={isExpanded} onToggle={() => setIsExpanded(p => !p)} />
            {isExpanded && (
                <div className="space-y-3 border-t border-white/[0.06] p-3.5">
                    {items.map(p => (
                        <div key={p.id} className="space-y-1.5">
                            <div className="flex items-start gap-2">
                                <textarea value={p.prompt} onChange={(e) => onChange(p.id, e.target.value)} placeholder={`Prompt for new ${noun}...`} rows={2} className={twMerge(textareaBaseClasses, 'min-w-0 flex-1 resize-y px-3 py-2 text-sm')} />
                                <Button variant="icon" onClick={() => onRemove(p.id)} aria-label={`Remove this ${noun} prompt`} title="Remove" className="mt-0.5 flex-shrink-0 text-slate-400 hover:text-red-300"><Icons.Trash className="h-4 w-4" /></Button>
                            </div>
                            {linkOptions && linkNoun && (
                                <div className="flex items-center gap-2">
                                    <Icons.Link className="h-3.5 w-3.5 flex-shrink-0 text-slate-500" aria-hidden="true" />
                                    <select value={p.linkId || ''} onChange={(e) => onChange(p.id, p.prompt, e.target.value)} aria-label={`Link to ${linkNoun} (optional)`} className={`${inputBaseClasses} w-full px-2.5 py-1.5 text-xs`}>
                                        <option value="">-- Link to {linkNoun} (Optional) --</option>
                                        {linkOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                    </select>
                                </div>
                            )}
                        </div>
                    ))}
                    <Button onClick={onAdd} variant="secondary" size="sm" className="w-full"><Icons.Plus className="mr-1.5 h-3.5 w-3.5" />Add {noun}</Button>
                </div>
            )}
        </div>
    );
};

// --- New Components for Adventure Detailed View ---
const sceneTypeOptions: SceneType[] = ['combat', 'social', 'exploration', 'puzzle'];

const ScenePromptItem: React.FC<{
    scene: SceneDetailedPrompt;
    onRemove: () => void;
    onChange: (prompt: string, type: SceneType | 'none') => void;
}> = ({ scene, onRemove, onChange }) => {
    return (
        <div className="space-y-1.5">
            <div className="flex items-start gap-2">
                <textarea value={scene.prompt} onChange={(e) => onChange(e.target.value, scene.type || 'none')} placeholder="Scene prompt..." rows={2} className={twMerge(textareaBaseClasses, 'min-w-0 flex-1 resize-y px-3 py-2 text-sm')} />
                <Button variant="icon" onClick={onRemove} aria-label="Remove this scene prompt" title="Remove" className="mt-0.5 flex-shrink-0 text-slate-400 hover:text-red-300"><Icons.Trash className="h-4 w-4" /></Button>
            </div>
            <select value={scene.type || 'none'} onChange={(e) => onChange(scene.prompt, e.target.value as SceneType | 'none')} aria-label="Scene type (optional)" className={`${inputBaseClasses} w-full px-2.5 py-1.5 text-xs`}>
                <option value="none">-- Scene Type (Optional) --</option>
                {sceneTypeOptions.map(opt => <option key={opt} value={opt} className="capitalize">{opt}</option>)}
            </select>
        </div>
    );
};

interface AdventureDetailedSectionProps {
    items: AdventureDetailedPrompt[];
    onAdd: () => void;
    onRemove: (id: string) => void;
    onChange: (id: string, prompt: string) => void;
    onAddScene: (adventureId: string) => void;
    onRemoveScene: (adventureId: string, sceneId: string) => void;
    onSceneChange: (adventureId: string, sceneId: string, prompt: string, type: SceneType | 'none') => void;
}

const AdventureDetailedSection: React.FC<AdventureDetailedSectionProps> = ({ items, onAdd, onRemove, onChange, onAddScene, onRemoveScene, onSceneChange }) => {
    const [isExpanded, setIsExpanded] = useState(true);
    return (
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.025]">
            <SectionToggle title="Adventures" count={items.length} isExpanded={isExpanded} onToggle={() => setIsExpanded(p => !p)} />
            {isExpanded && (
                <div className="space-y-4 border-t border-white/[0.06] p-3.5">
                    {items.map(adventure => (
                        <div key={adventure.id} className="space-y-2">
                            <div className="flex items-start gap-2">
                                <textarea value={adventure.prompt} onChange={(e) => onChange(adventure.id, e.target.value)} placeholder="Adventure concept prompt..." rows={2} className={twMerge(textareaBaseClasses, 'min-w-0 flex-1 resize-y px-3 py-2 text-sm')} />
                                <Button variant="icon" onClick={() => onRemove(adventure.id)} aria-label="Remove this adventure prompt" title="Remove" className="mt-0.5 flex-shrink-0 text-slate-400 hover:text-red-300"><Icons.Trash className="h-4 w-4" /></Button>
                            </div>
                            {/* The adventure's scenes hang off a hairline rule, not another box. */}
                            <div className="ml-1.5 space-y-2 border-l border-white/10 pl-3.5">
                                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Scenes</p>
                                {adventure.scenes.length === 0 && <p className="text-xs italic text-amber-200/90">At least one scene is required for the adventure.</p>}
                                {adventure.scenes.map(scene => (
                                    <ScenePromptItem
                                        key={scene.id}
                                        scene={scene}
                                        onRemove={() => onRemoveScene(adventure.id, scene.id)}
                                        onChange={(prompt, type) => onSceneChange(adventure.id, scene.id, prompt, type)}
                                    />
                                ))}
                                <Button onClick={() => onAddScene(adventure.id)} variant="ghost" size="sm" className="w-full"><Icons.Plus className="mr-1.5 h-3.5 w-3.5" />Add Scene</Button>
                            </div>
                        </div>
                    ))}
                    <Button onClick={onAdd} variant="secondary" size="sm" className="w-full"><Icons.Plus className="mr-1.5 h-3.5 w-3.5" />Add Adventure</Button>
                </div>
            )}
        </div>
    );
};


interface ResultsSectionProps {
    title: string;
    items: { name?: string, title?: string }[];
    selection: boolean[];
    onSelect: (index: number, isChecked: boolean) => void;
    onSelectAll: (checked: boolean) => void;
    onEdit: (index: number) => void;
}
const ResultsSection: React.FC<ResultsSectionProps> = ({ title, items, selection, onSelect, onSelectAll, onEdit }) => {
    const [isExpanded, setIsExpanded] = useState(true);
    if (items.length === 0) return null;
    const selectedCount = selection.filter(Boolean).length;
    const allSelected = selectedCount === items.length;
    return (
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.025]">
            <button
                type="button"
                onClick={() => setIsExpanded(p => !p)}
                aria-expanded={isExpanded}
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70"
            >
                <span className="text-sm font-semibold text-slate-100">{title}</span>
                <span className="flex items-center gap-2">
                    <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-xs tabular-nums text-slate-300">{selectedCount}/{items.length}</span>
                    <Icons.ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${isExpanded ? 'rotate-0' : '-rotate-90'}`} aria-hidden="true" />
                </span>
            </button>
            {isExpanded && (
                <div className="border-t border-white/[0.06] px-2 pb-2 pt-1">
                    {/* Select all / Deselect all toggle */}
                    <div className="flex justify-end px-1 py-0.5">
                        <button
                            type="button"
                            onClick={() => onSelectAll(!allSelected)}
                            className="min-h-8 rounded-md px-2 text-xs font-medium text-amber-300 transition-colors hover:text-amber-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                        >
                            {allSelected ? 'Deselect all' : 'Select all'}
                        </button>
                    </div>
                    {items.map((item, index) => {
                        const name = item.name || item.title || 'Untitled';
                        return (
                            <div key={index} className="group flex items-center justify-between gap-2 rounded-lg px-2 transition-colors hover:bg-white/[0.04]">
                                <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer select-none items-center gap-3 text-slate-200">
                                    <input type="checkbox" checked={selection[index]} onChange={(e) => onSelect(index, e.target.checked)} className="h-4 w-4 flex-shrink-0" />
                                    <span className="truncate font-serif text-[15px]" title={name}>{name}</span>
                                </label>
                                <Button
                                    variant="icon"
                                    onClick={() => onEdit(index)}
                                    className="flex-shrink-0 text-slate-400 opacity-100 hover:text-slate-100 md:opacity-0 md:focus-visible:opacity-100 md:group-focus-within:opacity-100 md:group-hover:opacity-100"
                                    aria-label={`Edit ${name}`}
                                    title="Edit before adding"
                                >
                                    <Icons.FileText className="h-4 w-4" />
                                </Button>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    )
}
