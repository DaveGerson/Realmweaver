
import React, { useState, useCallback, useId, useMemo, useRef } from 'react';
import { twMerge } from 'tailwind-merge';
import type { NPC, Location, AdventureForBatchAdd } from '@/types/index';
import { SceneLinkReview } from '@/components/common/SceneLinkReview';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { inputBaseClasses, textareaBaseClasses } from '@/components/common/Textarea';
import {
    generateStarterNpcs,
    generateStarterLocations,
    generateStarterAdventure,
} from '@/services/aiService';
import { campaignService } from '@/services/campaignService';
import { sceneLinkResolver, type SceneLinkRoster } from '@/services/linking/sceneLinks';
import { resolveBatchLinks } from '@/services/linking/batchLinks';
import { DraftLinkReview, reviewDraftLinks } from '@/components/common/DraftLinkReview';
import { DialogShell } from '@/components/common/DialogShell';
import { DialogPanel, DialogHeader, DialogBody } from '@/components/common/DialogFrame';
import { WizardFooter, type WizardStep } from '@/components/views/FirstCampaignWizardFooter';
import { getWintersDaughterTemplate } from '@/utils/demoTemplates';
import { useAiRequest } from '@/hooks/useAiRequest';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { useToast } from '@/hooks/useToast';

// ── Props ──────────────────────────────────────────────────────────────────

interface FirstCampaignWizardProps {
    worldSetting: string;            // Pre-filled from the campaign's setting field
  officialSetting?: string;        // The published setting the campaign is in, when it is in one
  campaignContext?: string;        // What the campaign already says of itself, for the AI
    isMockMode: boolean;
    onDismiss: () => void;           // Marks wizard dismissed without completing
    onComplete: (view: 'npcs' | 'adventures') => void; // Navigate after completion
}

// ── Utility ────────────────────────────────────────────────────────────────

/** Step 1 needs a sentence or two before the AI can build a cast from it. */
const MIN_WORLD_CHARS = 20;

// ── Shared looks ──────────────────────────────────────────────────────────
// Hairline rows on the panel (never a grey box in a grey box) and the app's
// recessed ink-well fields.

const CARD_CLASSES = 'rounded-xl border border-white/[0.07] bg-white/[0.025]';
const FIELD_CLASSES = `${inputBaseClasses} w-full px-3 py-2 max-sm:py-2.5 text-sm`;
const AREA_CLASSES = `${textareaBaseClasses} w-full px-3 py-2 text-sm leading-relaxed`;
const LABEL_CLASSES = 'block text-xs font-medium text-slate-400 mb-1';

// ── Sub-components ────────────────────────────────────────────────────────

interface ProgressBarProps {
    step: WizardStep;
    totalSteps: number;
}

/** Decorative — the "Step n of 5" eyebrow carries the same information in text. */
const ProgressBar: React.FC<ProgressBarProps> = ({ step, totalSteps }) => {
  const pct = Math.round((step / totalSteps) * 100);
  return (
    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/[0.07] sm:mt-4" aria-hidden="true">
      <div
        className="h-full rounded-full bg-amber-400/90 transition-[width] duration-500 ease-out"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
};

interface NpcCardProps {
  npc: NPC;
  onUpdate: (key: string, field: keyof NPC, value: string) => void;
    onRemove: (key: string) => void;
}

const NpcCard: React.FC<NpcCardProps> = ({ npc, onUpdate, onRemove }) => {
    const [expanded, setExpanded] = useState(false);
    const uid = useId();
    const detailsId = `${uid}-details`;
    const displayName = npc.name.trim() || 'this NPC';
    return (
        <div className={`${CARD_CLASSES} p-4 space-y-3`}>
            <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                    <input
                        value={npc.name}
            onChange={e => onUpdate(npc.id, 'name', e.target.value)}
                        aria-label="NPC name"
                        className={`${FIELD_CLASSES} font-semibold text-slate-50`}
                        placeholder="NPC name"
                    />
                </div>
                <Button
                    variant="icon"
                    onClick={() => setExpanded(p => !p)}
                    className="flex-shrink-0"
                    title={expanded ? 'Collapse' : 'Expand'}
                    aria-label={expanded ? `Hide details for ${displayName}` : `Show details for ${displayName}`}
                    aria-expanded={expanded}
                    aria-controls={expanded ? detailsId : undefined}
                >
                    {expanded ? <Icons.ChevronUp className="w-4 h-4" aria-hidden="true" /> : <Icons.ChevronDown className="w-4 h-4" aria-hidden="true" />}
                </Button>
                <Button
                    variant="icon"
          onClick={() => onRemove(npc.id)}
                    className="flex-shrink-0 hover:text-red-300"
                    title="Remove NPC"
                    aria-label={`Remove ${displayName}`}
                >
                    <Icons.Trash className="w-4 h-4" aria-hidden="true" />
                </Button>
            </div>

            <textarea
                value={npc.description}
        onChange={e => onUpdate(npc.id, 'description', e.target.value)}
                rows={2}
                aria-label={`Description of ${displayName}`}
                className={AREA_CLASSES}
                placeholder="Physical description..."
            />

            {expanded && (
                <div id={detailsId} className="space-y-3 pt-1">
                    <div>
                        <label htmlFor={`${uid}-traits`} className={LABEL_CLASSES}>Traits</label>
                        <input
                            id={`${uid}-traits`}
                            value={npc.traits}
              onChange={e => onUpdate(npc.id, 'traits', e.target.value)}
                            className={FIELD_CLASSES}
                            placeholder="Distinctive personality traits..."
                        />
                    </div>
                    <div>
                        <label htmlFor={`${uid}-motivations`} className={LABEL_CLASSES}>Motivations</label>
                        <input
                            id={`${uid}-motivations`}
                            value={npc.motivations}
              onChange={e => onUpdate(npc.id, 'motivations', e.target.value)}
                            className={FIELD_CLASSES}
                            placeholder="What do they want?"
                        />
                    </div>
                    <div>
                        <label htmlFor={`${uid}-secret`} className={LABEL_CLASSES}>Secret</label>
                        <input
                            id={`${uid}-secret`}
                            value={npc.secrets}
              onChange={e => onUpdate(npc.id, 'secrets', e.target.value)}
                            className={FIELD_CLASSES}
                            placeholder="What are they hiding?"
                        />
                    </div>
                    <div>
                        <label htmlFor={`${uid}-quote`} className={LABEL_CLASSES}>Example Quote</label>
                        <input
                            id={`${uid}-quote`}
                            value={npc.exampleQuote}
              onChange={e => onUpdate(npc.id, 'exampleQuote', e.target.value)}
                            className={FIELD_CLASSES}
                            placeholder='"A memorable line of dialogue..."'
                        />
                    </div>
                </div>
            )}
        </div>
    );
};

interface LocationCardProps {
  loc: Location;
  onUpdate: (key: string, field: keyof Location, value: string) => void;
    onRemove: (key: string) => void;
}

const LocationCard: React.FC<LocationCardProps> = ({ loc, onUpdate, onRemove }) => {
    const [expanded, setExpanded] = useState(false);
    const uid = useId();
    const detailsId = `${uid}-details`;
    const displayName = loc.name.trim() || 'this location';
    return (
        <div className={`${CARD_CLASSES} p-4 space-y-3`}>
            <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                    <input
                        value={loc.name}
            onChange={e => onUpdate(loc.id, 'name', e.target.value)}
                        aria-label="Location name"
                        className={`${FIELD_CLASSES} font-semibold text-slate-50`}
                        placeholder="Location name"
                    />
                </div>
                <Button
                    variant="icon"
                    onClick={() => setExpanded(p => !p)}
                    className="flex-shrink-0"
                    title={expanded ? 'Collapse' : 'Expand'}
                    aria-label={expanded ? `Hide details for ${displayName}` : `Show details for ${displayName}`}
                    aria-expanded={expanded}
                    aria-controls={expanded ? detailsId : undefined}
                >
                    {expanded ? <Icons.ChevronUp className="w-4 h-4" aria-hidden="true" /> : <Icons.ChevronDown className="w-4 h-4" aria-hidden="true" />}
                </Button>
                <Button
                    variant="icon"
          onClick={() => onRemove(loc.id)}
                    className="flex-shrink-0 hover:text-red-300"
                    title="Remove location"
                    aria-label={`Remove ${displayName}`}
                >
                    <Icons.Trash className="w-4 h-4" aria-hidden="true" />
                </Button>
            </div>

            <textarea
                value={loc.description}
        onChange={e => onUpdate(loc.id, 'description', e.target.value)}
                rows={2}
                aria-label={`Description of ${displayName}`}
                className={AREA_CLASSES}
                placeholder="Describe this location..."
            />

            {expanded && (
                <div id={detailsId} className="pt-1">
                    <label htmlFor={`${uid}-secret`} className={LABEL_CLASSES}>Secret / Hidden Detail</label>
                    <input
                        id={`${uid}-secret`}
                        value={loc.secrets}
            onChange={e => onUpdate(loc.id, 'secrets', e.target.value)}
                        className={FIELD_CLASSES}
                        placeholder="What's hidden here?"
                    />
                </div>
            )}
        </div>
    );
};

interface AdventureReviewProps {
  draft: AdventureForBatchAdd;
  roster: SceneLinkRoster;
  onChange: (draft: AdventureForBatchAdd) => void;
}

function AdventureReview({ draft, roster, onChange }: AdventureReviewProps) {
  const adventureTitleId = useId();
  const adventureHookId = useId();
  return (
    <div className="space-y-4">
      <p className="text-slate-400 text-sm leading-relaxed">
        Edit the title and hook before saving.
        {(roster.npcs.length > 0 || roster.locations.length > 0) && ' Open scene links to review who’s there and where it happens.'}
      </p>

      <div>
        <label htmlFor={adventureTitleId} className={LABEL_CLASSES}>Adventure Title</label>
        <input
          id={adventureTitleId}
          value={draft.title}
          onChange={e => onChange({ ...draft, title: e.target.value })}
          className={`${FIELD_CLASSES} text-slate-50`}
        />
      </div>
      <div>
        <label htmlFor={adventureHookId} className={LABEL_CLASSES}>Hook</label>
        <textarea
          id={adventureHookId}
          value={draft.hook}
          onChange={e => onChange({ ...draft, hook: e.target.value })}
          rows={3}
          className={AREA_CLASSES}
        />
      </div>
      <div>
        <h3 className="text-xs font-medium text-slate-400 mb-2">
          Scenes ({draft.scenes.length})
        </h3>
        <ol className="space-y-2">
          {draft.scenes.map((scene, i) => (
            <li
              key={`${i}-${scene.title}`}
              className={`${CARD_CLASSES} px-4 py-3`}
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs text-slate-400 font-mono tabular-nums" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="text-sm font-medium text-slate-100 flex-1 min-w-0 truncate">
                  {scene.title}
                </span>
                <span className="text-xs text-slate-300 capitalize bg-white/[0.06] px-2 py-0.5 rounded-full flex-shrink-0">
                  {scene.type}
                </span>
                <Button
                  variant="icon"
                  onClick={() => onChange({ ...draft, scenes: draft.scenes.filter((_, index) => index !== i) })}
                  className="-my-1 -mr-2 flex-shrink-0 hover:text-red-300"
                  title="Remove scene"
                  aria-label={`Remove scene: ${scene.title}`}
                >
                  <Icons.Trash className="w-4 h-4" aria-hidden="true" />
                </Button>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                {scene.readAloudText}
              </p>
              <SceneLinkReview
                scene={scene}
                roster={roster}
                onChange={links => onChange({
                  ...draft,
                  scenes: draft.scenes.map((s, index) => index === i ? { ...s, ...links } : s),
                })}
              />
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────

/** A published setting is a world already: the GM may add to it, and need not. */
const isWorldTooShort = (length: number, officialSetting?: string) => !officialSetting && length < MIN_WORLD_CHARS;

const worldStepTitle = (officialSetting?: string) => officialSetting ? 'Make it your own' : 'Tell me about your world';

/** The world as the AI is told it. */
function worldBriefOf(description: string, officialSetting?: string): string {
  return officialSetting ? `This campaign is set in ${officialSetting}.\n${description.trim()}`.trim() : description;
}

function worldCountLine(length: number, officialSetting?: string): string {
  if (officialSetting && length === 0) return 'Optional';
  return isWorldTooShort(length, officialSetting) ? `${length} / ${MIN_WORLD_CHARS} characters minimum` : `${length} characters`;
}

function worldKeptNote(setting: string): string {
  return setting.trim()
    ? 'This is the setting you gave your campaign. Changes here are kept in it.'
    : 'What you write here is kept as your campaign’s setting.';
}

/** What the GM wrote in the first step is the campaign's setting, not only this wizard's. */
function keepWorldWords(documentId: string | null, before: string, description: string): void {
  if (!documentId || description.trim() === before.trim()) return;
  campaignService.inDocument(documentId, () => campaignService.updateCampaign({ setting: description.trim() }));
}

/** The first step's invitation. The demo is a world of its own, so it is never offered inside a published setting. */
function WorldStepIntro({ promptId, officialSetting, worldDescription, onUseDemo }: {
  promptId: string;
  officialSetting?: string;
  worldDescription: string;
  onUseDemo: (setting: string) => void;
}) {
  const { confirm } = useConfirmDialog();
  const loadDemoWorld = async () => {
    const demo = getWintersDaughterTemplate().setting;
    const written = worldDescription.trim();
    if (written && worldDescription !== demo && !(await confirm(
      'Replace what you wrote?',
      'The demo world takes the place of the text in the box.',
      { confirmLabel: 'Use the demo', cancelLabel: 'Keep mine' },
    ))) return;
    onUseDemo(demo);
  };

  if (officialSetting) {
    return (
      <p id={promptId} className="text-slate-400 text-sm leading-relaxed">
        {`Your campaign is set in ${officialSetting}. Go straight on, or add what makes your corner of it different.`}
      </p>
    );
  }
  return (
    <>
      <p id={promptId} className="text-slate-400 text-sm leading-relaxed">
        Describe your world in a few sentences. The more vivid, the better — themes, tone, conflicts, and atmosphere all help the AI generate content that fits.
      </p>
      <div className={`${CARD_CLASSES} px-4 py-3`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-56">
            <p className="text-[11px] font-semibold text-amber-300/90 uppercase tracking-[0.16em] mb-1">
              Try a Demo World
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Load <span className="text-slate-200 font-medium">Winter's Daughter</span> — a dark fairy-tale dungeon crawl set in Dolmenwood.
              Pre-fills the description so you can explore the full workflow.
            </p>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadDemoWorld()} className="flex-shrink-0">
            <Icons.Sparkles className="w-3.5 h-3.5 text-amber-300 mr-1.5" aria-hidden="true" />
            Load
          </Button>
        </div>
      </div>
    </>
  );
}

export const FirstCampaignWizard: React.FC<FirstCampaignWizardProps> = ({
    worldSetting,
  officialSetting,
  campaignContext,
    isMockMode,
    onDismiss,
    onComplete,
}) => {
    // ── Hooks ──────────────────────────────────────────────────────────────
    const { confirm } = useConfirmDialog();
    const { addToast } = useToast();
    const uid = useId();
    const worldPromptId = `${uid}-world-prompt`;
    const worldCounterId = `${uid}-world-counter`;
    const worldErrorId = `${uid}-world-error`;
    const worldTextareaRef = useRef<HTMLTextAreaElement>(null);

  // ── State ──────────────────────────────────────────────────────────────
  const [step, setStep] = useState<WizardStep>(1);
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  React.useLayoutEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    // In short windows the whole panel scrolls, including the persistent footer.
    if (panel.current) panel.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [step]);
  const npcsRequest = useAiRequest<Array<Omit<NPC, 'id' | 'factionId'>>>();
  const locationsRequest = useAiRequest<Array<Omit<Location, 'id' | 'parentLocationId' | 'subLocationIds'>>>();
  const adventureRequest = useAiRequest<AdventureForBatchAdd>();
  const [loadingAction, setLoadingAction] = useState<'next' | 'regenerate' | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { cancel: cancelNpcs } = npcsRequest;
  const { cancel: cancelLocations } = locationsRequest;
  const { cancel: cancelAdventure } = adventureRequest;
  const isLoading = npcsRequest.isLoading || locationsRequest.isLoading || adventureRequest.isLoading;
  const cancelAiRequest = useCallback(() => {
    cancelNpcs();
    cancelLocations();
    cancelAdventure();
    setLoadingAction(null);
  }, [cancelNpcs, cancelLocations, cancelAdventure]);

  const [documentId] = useState(() => campaignService.getState().activeCampaignId);

    // Step 1
    const [worldDescription, setWorldDescription] = useState(worldSetting || '');
    // The length rule is only enforced once the GM presses Next — the wizard
    // never opens on a red field because the creator's description was short.
    const [worldNextAttempted, setWorldNextAttempted] = useState(false);

    // Step 2 — NPCs
  const [npcDrafts, setNpcDrafts] = useState<NPC[]>([]);

    // Step 3 — Locations
  const [locationDrafts, setLocationDrafts] = useState<Location[]>([]);

    // Step 4 — Adventure
  const [adventureDraft, setAdventureDraft] = useState<AdventureForBatchAdd | null>(null);

  const roster = useMemo<SceneLinkRoster>(() => ({
    npcs: npcDrafts, locations: locationDrafts,
  }), [npcDrafts, locationDrafts]);
  const [npcWarnings, setNpcWarnings] = useState<string[]>([]);
  const [placeWarnings, setPlaceWarnings] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const review = reviewDraftLinks({
    npcs: npcDrafts, locations: locationDrafts, factions: [], items: [],
  }, undefined, key => confirmed.includes(key));

  // Bind suggestions once, before any rename or removal. A regenerated
  // character with the same name has a new identity and needs a new choice.
  function draftPeople(npcs: Omit<NPC, 'id' | 'factionId'>[]) {
    const issues: string[] = [];
    const data = resolveBatchLinks(undefined, {
      npcs, locations: [], items: [], adventures: [], factions: [],
    }, issue => issues.push(issue));
    setNpcDrafts(data.npcs);
    setNpcWarnings(issues);
  }

  function draftPlaces(locations: Omit<Location, 'id' | 'parentLocationId' | 'subLocationIds'>[]) {
    const issues: string[] = [];
    const data = resolveBatchLinks(undefined, {
      locations, npcs: [], items: [], adventures: [], factions: [],
    }, issue => issues.push(issue));
    setLocationDrafts(data.locations);
    setPlaceWarnings(issues);
  }

    // Step 5 — saved entity counts
    const [savedCounts, setSavedCounts] = useState({ npcs: 0, locations: 0, scenes: 0 });

    const worldLength = worldDescription.trim().length;
  const worldTooShort = isWorldTooShort(worldLength, officialSetting);
  const worldBrief = worldBriefOf(worldDescription, officialSetting);
    const showWorldError = worldNextAttempted && worldTooShort;

    // ── Step transitions ───────────────────────────────────────────────────

  const handleStep1Next = async () => {
    if (worldTooShort) {
      setWorldNextAttempted(true);
      worldTextareaRef.current?.focus();
      return;
    }
    setError(null);
    // What the GM wrote here is the campaign's setting, not only this wizard's.
    keepWorldWords(documentId, worldSetting, worldDescription);
    setLoadingAction('next');
    const outcome = await npcsRequest.run(signal => generateStarterNpcs(worldBrief, isMockMode, campaignContext, signal));
    if (outcome.status === 'cancelled') return;
    setLoadingAction(null);
    if (outcome.status === 'error') {
      setError('Could not generate NPCs. Please try again.');
      console.error(outcome.error);
      return;
    }
    draftPeople(outcome.data);
    setStep(2);
  };

  const handleStep2Next = async () => {
    // No guard on an emptied npcDrafts list: the empty-state copy promises
    // "click Next to skip", and both the location/adventure generators and
    // the step-4 save loops handle empty arrays.

    // If step 3 already has data, ask before regenerating
    if (locationDrafts.length > 0) {
      const shouldRegenerate = await confirm(
        'Regenerate locations?',
        'You already have generated locations. Do you want to regenerate them and lose your current edits?',
        { confirmLabel: 'Regenerate', cancelLabel: 'Keep current', variant: 'danger' },
      );
      if (!shouldRegenerate) {
        setStep(3);
        return;
      }
    }

    setError(null);
    setLoadingAction('next');
    const outcome = await locationsRequest.run(signal => generateStarterLocations(worldBrief, npcDrafts, isMockMode, campaignContext, signal));
    if (outcome.status === 'cancelled') return;
    setLoadingAction(null);
    if (outcome.status === 'error') {
      setError('Could not generate locations. Please try again.');
      console.error(outcome.error);
      return;
    }
    draftPlaces(outcome.data);
    setStep(3);
  };

  const handleStep3Next = async () => {
    // No guard on an emptied locationDrafts list — same "click Next to
    // skip" contract as step 2.

    // If step 4 already has adventure data, ask before regenerating
    if (adventureDraft !== null) {
      const shouldRegenerate = await confirm(
        'Regenerate adventure?',
        'You already have a generated adventure. Do you want to regenerate it and lose your current edits?',
        { confirmLabel: 'Regenerate', cancelLabel: 'Keep current', variant: 'danger' },
      );
      if (!shouldRegenerate) {
        setStep(4);
        return;
      }
    }

    await generateAdventure('next');
  };

  const generateAdventure = async (action: 'next' | 'regenerate' = 'regenerate') => {
    setError(null);
    setLoadingAction(action);
    const outcome = await adventureRequest.run(signal => generateStarterAdventure(worldBrief, npcDrafts, locationDrafts, isMockMode, campaignContext, signal));
    if (outcome.status === 'cancelled') return;
    setLoadingAction(null);
    if (outcome.status === 'error') {
      setError(action === 'regenerate' ? 'Regeneration failed. Please try again.' : 'Could not generate adventure. Please try again.');
      console.error(outcome.error);
      return;
    }
    const adv = outcome.data;
    setAdventureDraft({
      title: adv.title,
      hook: adv.hook,
      theme: adv.theme,
      level: adv.level,
      scenes: (adv.scenes ?? []).map(sceneLinkResolver(roster)),
    });
    setStep(4);
  };

  const handleStep4Next = () => {
    if (!documentId || campaignService.getActiveCampaign()?.id !== documentId) {
      setError('Reopen the campaign where you started setup to save your drafts.');
      return;
    }
    setIsSaving(true);
    setError(null);

    try {
      campaignService.inDocument(documentId, () => {
        campaignService.batchAddToCampaign({
          ...review.data,
          adventures: adventureDraft ? [adventureDraft] : [],
        });
        campaignService.dismissWizard();
      });

      setSavedCounts({
        npcs: npcDrafts.length,
        locations: locationDrafts.length,
        scenes: adventureDraft?.scenes.length ?? 0,
      });
      addToast('Campaign content saved successfully!', 'success');
            setStep(5);
        } catch (e) {
            console.error('Failed to save campaign content:', e);
            const message = e instanceof Error ? e.message : 'An unexpected error occurred.';
            addToast(`Save failed: ${message}`, 'error');
            setError('Could not save your campaign content. Please try again.');
        } finally {
            setIsSaving(false);
        }
    };

    // ── NPC draft mutations ────────────────────────────────────────────────

  const handleNpcUpdate = useCallback((draftKey: string, field: keyof NPC, value: string) => {
    setNpcDrafts(prev => prev.map(n => n.id === draftKey ? { ...n, [field]: value } : n));
    }, []);

    const handleNpcRemove = useCallback((draftKey: string) => {
    setNpcDrafts(prev => prev.filter(n => n.id !== draftKey));
    }, []);

  const handleRegenerateNpcs = async () => {
    setError(null);
    setLoadingAction('regenerate');
    const outcome = await npcsRequest.run(signal => generateStarterNpcs(worldBrief, isMockMode, campaignContext, signal));
    if (outcome.status === 'cancelled') return;
    setLoadingAction(null);
    if (outcome.status === 'error') {
      setError('Regeneration failed. Please try again.');
      console.error(outcome.error);
      return;
    }
    draftPeople(outcome.data);
  };

    // ── Location draft mutations ──────────────────────────────────────────

  const handleLocUpdate = useCallback((draftKey: string, field: keyof Location, value: string) => {
    setLocationDrafts(prev => prev.map(l => l.id === draftKey ? { ...l, [field]: value } : l));
    }, []);

    const handleLocRemove = useCallback((draftKey: string) => {
    setLocationDrafts(prev => prev.filter(l => l.id !== draftKey));
    }, []);

  const handleRegenerateLocations = async () => {
    setError(null);
    setLoadingAction('regenerate');
    const outcome = await locationsRequest.run(signal => generateStarterLocations(worldBrief, npcDrafts, isMockMode, campaignContext, signal));
    if (outcome.status === 'cancelled') return;
    setLoadingAction(null);
    if (outcome.status === 'error') {
      setError('Regeneration failed. Please try again.');
      console.error(outcome.error);
      return;
    }
    draftPlaces(outcome.data);
  };

    // ── Dismissal guard ────────────────────────────────────────────────────
    // Escape, backdrop click, the header X, and the footer skip link all
    // funnel through here so accidental dismissal can't silently discard
    // hand-edited NPCs/locations/an adventure that haven't been saved yet (step 5
    // is post-save, so nothing to protect there).
    const hasUnsavedDraftContent =
        step > 1 && step < 5 && (npcDrafts.length > 0 || locationDrafts.length > 0 || adventureDraft !== null);

  const handleDismiss = useCallback(async () => {
    if (hasUnsavedDraftContent) {
      const shouldDiscard = await confirm(
        'Discard campaign setup?',
        "You've generated NPCs, locations, or an adventure that haven't been saved yet. Leaving now will discard all of it.",
        { confirmLabel: 'Discard', cancelLabel: 'Keep working', variant: 'danger' },
      );
      if (!shouldDiscard) return;
    }
    cancelAiRequest();
    onDismiss();
  }, [hasUnsavedDraftContent, confirm, cancelAiRequest, onDismiss]);

    // ── Step labels ────────────────────────────────────────────────────────

    const stepLabels: Record<WizardStep, string> = {
    1: worldStepTitle(officialSetting),
        2: "Let's build your cast",
        3: 'Key locations',
        4: 'Your first adventure',
        5: 'Ready!',
    };

  function handleNext() {
    if (step === 1) void handleStep1Next();
    else if (step === 2) void handleStep2Next();
    else void handleStep3Next();
  }

  function handleRegenerate() {
    if (step === 2) void handleRegenerateNpcs();
    else if (step === 3) void handleRegenerateLocations();
    else void generateAdventure('regenerate');
  }

  function handleBack() {
    setError(null);
    setStep(s => (s - 1) as WizardStep);
  }

  // ── Render ────────────────────────────────────────────────────────────

  return (
    <DialogShell isOpen={true} onClose={handleDismiss} ariaLabel="Campaign Setup Wizard">
      <DialogPanel ref={panel} size="lg" className="max-w-2xl [@media(max-height:30rem)]:overflow-y-auto">
        <DialogHeader
          className="max-sm:px-3 max-sm:py-2"
          eyebrow={<span aria-current="step">Step {step} of 5</span>}
          title={stepLabels[step]}
          titleRef={heading}
          onClose={handleDismiss}
          closeLabel="Skip wizard"
        >
          <ProgressBar step={step} totalSteps={5} />
        </DialogHeader>

        {/* Keyed by step: each step opens at its top, not where the last one was scrolled to. */}
        <DialogBody key={step} className="max-sm:px-3 max-sm:py-3 [@media(max-height:30rem)]:flex-none [@media(max-height:30rem)]:overflow-visible">

          {/* Error banner */}
          {error && (
            <div role="alert" className="mb-4 flex items-center gap-2.5 rounded-xl border border-red-400/25 bg-red-500/[0.08] px-4 py-3 text-sm text-red-200">
              <Icons.AlertTriangle className="w-4 h-4 flex-shrink-0 text-red-300" aria-hidden="true" />
              {error}
            </div>
          )}

                    {/* ── STEP 1 ─────────────────────────────────────────── */}
                    {step === 1 && (
                        <div className="space-y-4">
              <WorldStepIntro
                promptId={worldPromptId}
                officialSetting={officialSetting}
                worldDescription={worldDescription}
                onUseDemo={setWorldDescription}
              />

                            <div>
                                <textarea
                                    ref={worldTextareaRef}
                                    value={worldDescription}
                                    onChange={e => setWorldDescription(e.target.value)}
                                    rows={7}
                                    autoFocus
                                    aria-label="World description"
                                    aria-describedby={showWorldError ? `${worldPromptId} ${worldErrorId}` : `${worldPromptId} ${worldCounterId}`}
                                    aria-invalid={showWorldError || undefined}
                                    className={twMerge(
                                        textareaBaseClasses,
                                        'w-full px-4 py-3 text-sm leading-relaxed',
                                        showWorldError && 'border-red-400/50 hover:border-red-400/60 focus:border-red-400/60 focus:ring-red-400/10'
                                    )}
                                    placeholder="A dark medieval kingdom where ancient dragons stir beneath forgotten mountains..."
                                />

                                {/* Counter row — neutral until the GM tries to move on */}
                                <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs">
                                    {showWorldError ? (
                                        <p id={worldErrorId} className="flex items-center gap-1.5 text-red-300">
                                            <Icons.AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                                            Add a little more — at least {MIN_WORLD_CHARS} characters, so the AI has something to build on.
                                        </p>
                                    ) : (
                    <p className="text-slate-400">
                      {worldKeptNote(worldSetting)}
                    </p>
                                    )}
                  <p id={worldCounterId} className="flex-shrink-0 tabular-nums text-slate-400">
                    {worldCountLine(worldLength, officialSetting)}
                  </p>
                                </div>
                            </div>

                            {/* Persistent writing prompts */}
                            <div className={`${CARD_CLASSES} px-4 py-3`}>
                                <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-[0.16em] mb-2">Ideas to include</p>
                                <ul className="space-y-1">
                                    {[
                                        'Tone & atmosphere (gritty, heroic, horror, whimsical...)',
                                        'Central conflict or tension',
                                        'What makes magic or technology unique here?',
                                        'Key factions or power groups',
                                    ].map(hint => (
                                        <li key={hint} className="flex items-start gap-2 text-xs text-slate-400">
                                            <span className="text-amber-300/60 mt-px flex-shrink-0" aria-hidden="true">•</span>
                                            {hint}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    )}

                    {/* ── STEP 2 ─────────────────────────────────────────── */}
                    {step === 2 && (
                        <div className="space-y-4">
                            <p className="text-slate-400 text-sm leading-relaxed">
                                Here are your starter NPCs. Edit any fields directly, remove NPCs you don't want, or regenerate for a fresh set.
                            </p>
                            {npcDrafts.length === 0 && (
                                <p className="text-slate-400 text-sm italic text-center py-4">
                                    No NPCs — regenerate to add some, or click Next to skip.
                                </p>
                            )}
                            <div className="space-y-3">
                                {npcDrafts.map(npc => (
                                    <NpcCard
                    key={npc.id}
                                        npc={npc}
                                        onUpdate={handleNpcUpdate}
                                        onRemove={handleNpcRemove}
                                    />
                                ))}
                            </div>
                        </div>
                    )}

                    {/* ── STEP 3 ─────────────────────────────────────────── */}
                    {step === 3 && (
                        <div className="space-y-4">
                            <p className="text-slate-400 text-sm leading-relaxed">
                                These locations were chosen to fit your world and cast. Edit or remove as needed.
                            </p>
                            {locationDrafts.length === 0 && (
                                <p className="text-slate-400 text-sm italic text-center py-4">
                                    No locations — regenerate to add some, or click Next to skip.
                                </p>
                            )}
                            <div className="space-y-3">
                                {locationDrafts.map(loc => (
                                    <LocationCard
                    key={loc.id}
                                        loc={loc}
                                        onUpdate={handleLocUpdate}
                                        onRemove={handleLocRemove}
                                    />
                                ))}
                            </div>
                        </div>
                    )}

                    {/* ── STEP 4 ─────────────────────────────────────────── */}
          {step === 4 && adventureDraft && (
            <div className="space-y-4">
              <AdventureReview draft={adventureDraft} roster={roster} onChange={setAdventureDraft} />
              <DraftLinkReview choices={review.choices} warnings={[...npcWarnings, ...placeWarnings]}
                onChoice={(key, keep) => setConfirmed(prev => keep ? [...prev, key] : prev.filter(k => k !== key))} />
            </div>
          )}

                    {/* ── STEP 5 ─────────────────────────────────────────── */}
                    {step === 5 && (
                        <div className="space-y-6 py-2">
                            <div className="flex justify-center">
                                <span
                                    className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/10 text-amber-300 ring-1 ring-inset ring-amber-400/25"
                                    aria-hidden="true"
                                >
                                    <Icons.CheckCircle className="w-7 h-7" />
                                </span>
                            </div>
                            <p className="text-center text-slate-300 text-sm">
                                Your world is ready. Here's what was added to your campaign:
                            </p>
                            <div className="grid grid-cols-3 gap-3">
                                {([
                                    ['NPCs', savedCounts.npcs],
                                    ['Locations', savedCounts.locations],
                                    ['Scenes', savedCounts.scenes],
                                ] as const).map(([label, count]) => (
                                    <div key={label} className={`${CARD_CLASSES} px-3 py-4 text-center`}>
                                        <p className="text-3xl font-semibold tabular-nums text-amber-200">{count}</p>
                                        <p className="text-xs text-slate-400 mt-1">{label}</p>
                                    </div>
                                ))}
                            </div>
              <p className="text-center text-xs text-slate-400">
                1 adventure created. You can edit everything from the sidebar.
              </p>
                        </div>
                    )}
                </DialogBody>

        <WizardFooter
          step={step}
          isLoading={isLoading}
          loadingAction={loadingAction}
          isSaving={isSaving}
          hasAdventure={adventureDraft !== null}
          onSkip={handleDismiss}
          onBack={handleBack}
          onCancel={cancelAiRequest}
          onNext={handleNext}
          onRegenerate={handleRegenerate}
          onSave={handleStep4Next}
          onComplete={onComplete}
        />
            </DialogPanel>
        </DialogShell>
    );
};
