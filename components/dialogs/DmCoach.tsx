
import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import type { Campaign, Faction, NPC, RollableTable, RollableTableEntry } from '../../types/index';
import { generateNarration, generateImprovisation, generateRollableTable, generateNpcRoleplay } from '../../services/aiService';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { Switch } from '../common/Switch';
import { inputBaseClasses } from '../common/Textarea';
import { MentionInput, buildMentionedEntityContext } from '../common/MentionInput';
import { LinkedText } from '../common/LinkedText';
import { twMerge } from 'tailwind-merge';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { buildCampaignContext } from '../../services/contextBuilder';
import { campaignService } from '../../services/campaignService';
import { logNpcQuote, selectRecentQuoteLines } from '../views/session/ActiveScenePanel';
import { CancelRequestButton } from './CancelRequestButton';
import { CheckInPanel } from './DmCoachCheckIn';
import { useCoachGeneration } from './useCoachGeneration';
import { useRoleplayChat, type AskNpc, type RoleplayMessage } from './useRoleplayChat';
import { resolveSceneById } from '../../utils/storyDerivations';

type CoachTool = 'narrate' | 'improvise' | 'table' | 'roleplay' | 'checkin';

const EMPTY_PROMPT_DRAFTS: Record<CoachTool, string> = { narrate: '', improvise: '', table: '', roleplay: '', checkin: '' };
const EMPTY_MENTION_DRAFTS: Record<CoachTool, string[]> = { narrate: [], improvise: [], table: [], roleplay: [], checkin: [] };

const TEMPLATE_PROMPTS: Record<Exclude<CoachTool, 'roleplay' | 'checkin'>, string[]> = {
    narrate: [
        "Set the scene for a tense negotiation",
        "Paint a vivid picture of the aftermath",
        "Describe the weather and atmosphere",
        "Narrate a dramatic reveal",
    ],
    improvise: [
        "An unexpected NPC interrupts",
        "A complication arises from a past decision",
        "Something goes wrong with the plan",
        "A new clue surfaces unexpectedly",
        "An ally's loyalty is tested",
    ],
    table: [
        "Random tavern encounters",
        "Wilderness travel events",
        "NPC reactions to the party",
        "Loot for a defeated enemy",
        "Urban rumors and gossip",
    ],
};

/**
 * The hand-built NPC brief handed to `generateNpcRoleplay` as its `npcContext`.
 *
 * Wave 2 / P3: this is the ONLY place the voice work reaches the AI. The
 * provider function's signature is unchanged — the enrichment happens here, at
 * the call site, by widening the context string with the NPC's `voiceNotes` and
 * the most recent lines from their quote ledger. The AI then answers in the
 * voice the table has actually heard, not the one written on the sheet months
 * ago.
 */
export const buildNpcRoleplayContext = (npc: NPC, faction?: Faction | null): string => {
    const voiceNotes = npc.voiceNotes?.trim();
    const recentLines = selectRecentQuoteLines(npc);

    return [
        `Name: ${npc.name}`,
        npc.description ? `Description: ${npc.description}` : '',
        npc.traits ? `Traits: ${npc.traits}` : '',
        npc.motivations ? `Motivations: ${npc.motivations}` : '',
        npc.secrets ? `Secrets (known to the NPC, not easily revealed): ${npc.secrets}` : '',
        npc.exampleQuote ? `Optional voice sample (for register only): "${npc.exampleQuote}"` : '',
        faction ? `Faction: ${faction.name}` : '',
        // Wave 2 / P3: the voice work. Placed ahead of Backstory so the model
        // reads "how they sound" before "what happened to them" — both sections
        // vanish entirely (not even a header) when there is nothing to say, so
        // an old save never teaches the model the character has gone silent.
        voiceNotes ? `Voice: ${voiceNotes}` : '',
        recentLines.length > 0
            ? [
                'Lines actually spoken at the table (most recent first):',
                ...recentLines.map(line => `- "${line}"`),
              ].join('\n')
            : '',
        npc.backstory ? `Backstory: ${npc.backstory}` : '',
    ].filter(Boolean).join('\n');
};

interface DmCoachProps {
  campaign: Campaign;
  activeContext?: string;
  /** Current Stage or active-scene location, passed as structured data for suggestion chips. */
  activeLocationName?: string;
  /** IDs of NPCs in the currently active scene, used to group the NPC selector. */
  activeSceneNpcIds?: string[];
  onClose: () => void;
  /**
   * Returns whether the note actually landed in a live session's log —
   * campaignService.addAutoEvent no-ops without an active session, and the
   * send buttons below only show their sent-confirmation on `true`.
   */
  onSendToNotes?: (content: string) => boolean;
  onResultGenerated?: (content: string) => void;
  isMockMode: boolean;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

export const DmCoach: React.FC<DmCoachProps> = ({ campaign, activeContext, activeLocationName, activeSceneNpcIds, onClose, onSendToNotes, onResultGenerated, isMockMode, onNavigate }) => {
    const [activeTool, setActiveTool] = useState<CoachTool>('narrate');
    // Roadmap X9: prompt drafts (and the @-mention ids parsed from them) are
    // kept per tool, so switching Narrate → Table → Narrate restores what the
    // DM was typing instead of wiping it.
    const [promptDrafts, setPromptDrafts] = useState<Record<CoachTool, string>>(EMPTY_PROMPT_DRAFTS);
    const [mentionDrafts, setMentionDrafts] = useState<Record<CoachTool, string[]>>(EMPTY_MENTION_DRAFTS);
    const prompt = promptDrafts[activeTool];
    const mentionedEntityIds = mentionDrafts[activeTool];
    const setPrompt = useCallback((value: string) => {
        setPromptDrafts(prev => (prev[activeTool] === value ? prev : { ...prev, [activeTool]: value }));
    }, [activeTool]);
    const setMentionedEntityIds = useCallback((ids: string[]) => {
        setMentionDrafts(prev => {
            const current = prev[activeTool];
            if (current.length === ids.length && current.every((id, i) => id === ids[i])) return prev;
            return { ...prev, [activeTool]: ids };
        });
    }, [activeTool]);
  const [useLiteModel, setUseLiteModel] = useState(false);
  const generation = useCoachGeneration<string | RollableTable>();
  const roleplay = useRoleplayChat(campaign.npcs, (...asked) => askNpcInCampaign(campaign, isMockMode, ...asked));
  const roleplayInputRef = useRef<HTMLInputElement>(null);
    // The roleplay panel's own scroller (the whole panel scrolls on a phone)
    // and its conversation list (scrolls on its own from md up).
    const roleplayScrollerRef = useRef<HTMLDivElement>(null);
    const conversationRef = useRef<HTMLDivElement>(null);

    // H15 / Finding #76: Escape dismisses the coach panel, scoped to the panel
    // itself (via onKeyDown below) rather than a document-level listener, so
    // Escape pressed elsewhere on the page (e.g. dismissing an unrelated
    // popover) doesn't tear down the panel.
    //
    // Regression fix: the panel is opened from a toolbar button OUTSIDE the
    // <aside> subtree and nothing ever moved focus into the panel, so
    // document.activeElement stayed on that trigger — a plain Escape press
    // never bubbled through the scoped onKeyDown handler and did nothing.
    // Move focus into the panel on mount (first focusable control, falling
    // back to the panel itself) and restore it to whatever was focused
    // before the panel opened when it unmounts, mirroring DialogShell's
    // focus dance without adopting its centered-backdrop layout.
    const asideRef = useRef<HTMLElement>(null);
    const previousFocusRef = useRef<Element | null>(null);

    useEffect(() => {
        previousFocusRef.current = document.activeElement;
        const frame = requestAnimationFrame(() => {
            if (!asideRef.current) return;
            const focusable = asideRef.current.querySelector<HTMLElement>(
                'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            );
            if (focusable) {
                focusable.focus();
            } else {
                asideRef.current.focus();
            }
        });
        return () => {
            cancelAnimationFrame(frame);
            if (previousFocusRef.current && 'focus' in previousFocusRef.current) {
                (previousFocusRef.current as HTMLElement).focus();
            }
        };
    }, []);

    // Keep the newest line in view by scrolling the conversation's own
    // scrollers — never scrollIntoView, which would also scroll the page
    // behind the panel. Whichever of the two is not scrollable at the current
    // width is a no-op.
    useEffect(() => {
        if (activeTool !== 'roleplay') return;
        const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        for (const el of [conversationRef.current, roleplayScrollerRef.current]) {
            if (!el || el.scrollHeight <= el.clientHeight) continue;
            if (typeof el.scrollTo === 'function') {
                el.scrollTo({ top: el.scrollHeight, behavior: reduceMotion ? 'auto' : 'smooth' });
            } else {
                el.scrollTop = el.scrollHeight;
            }
        }
  }, [roleplay.messages, roleplay.isAnswering, activeTool]);

    const chips = (activeTool !== 'roleplay' && activeTool !== 'checkin')
        ? activeTool === 'narrate'
            ? [
                activeLocationName
                    ? `Describe the party arriving at ${activeLocationName}`
                    : 'Describe the party arriving somewhere new',
                ...TEMPLATE_PROMPTS.narrate,
            ]
            : TEMPLATE_PROMPTS[activeTool]
        : [];

    const toolConfig = {
        narrate: {
            title: "Narrator",
            description: "Describe a situation, and the AI will generate evocative text to read aloud.",
            placeholder: "e.g., Describe the tavern as the players enter for the first time.",
            action: generateNarration,
            icon: Icons.Scenes,
        },
        improvise: {
            title: "Improviser",
            description: "Explain what the players did, and the AI will suggest consequences.",
            placeholder: "e.g., The players decided to threaten the mayor instead of helping him. What happens?",
            action: generateImprovisation,
            icon: Icons.Sparkles,
        },
        table: {
            title: "Rollable Table",
            description: "Describe a scenario, and the AI will generate a custom rollable table.",
            placeholder: "e.g., A d6 table for random encounters in a spooky forest.",
            action: generateRollableTable,
            icon: Icons.Dice,
        }
    }

    const currentTool = (activeTool !== 'roleplay' && activeTool !== 'checkin') ? toolConfig[activeTool] : null;

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      generation.setError('Please enter a prompt.');
      return;
    }
    const campaignContext = coachContext(campaign, activeContext, mentionedEntityIds);
    const made = await generation.generate(signal => currentTool!.action(prompt, campaignContext, useLiteModel, isMockMode, signal));
    if (made) onResultGenerated?.(typeof made === 'string' ? made : `[Table] ${made.title}`);
  };

  const handleSwitchTool = (tool: CoachTool) => {
    // A roleplay reply on its way is left alone: it lands in its own conversation.
    // Prompt + mention drafts are per-tool state (X9), so the new tool shows its own preserved draft.
    generation.reset();
    setActiveTool(tool);
  };

    // --- Roleplay handlers ---

    // Once pressed, logging a reply disables itself for that message (finding:
    // "a fumbled second press cannot log the line twice"). logNpcQuote reads
    // the live store at press time, so this never depends on this render's
    // `campaign` prop.
  const handleLogRoleplayLine = (message: RoleplayMessage) => {
    if (!roleplay.npc || message.logged) return;
    if (logNpcQuote(roleplay.npc.id, message.text, campaignService)) roleplay.markLogged(message.id);
  };

  const handleRoleplayKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !roleplay.isAnswering) {
      e.preventDefault();
      void roleplay.send();
    }
  };

  const handleSendConversationToNotes = () => {
    if (!onSendToNotes || roleplay.messages.length === 0 || !roleplay.npc) return;
    onSendToNotes(conversationNotes(roleplay.npc.name, roleplay.messages));
  };

    return (
        <aside
            ref={asideRef}
            role="dialog"
            aria-label="DM Coach"
            tabIndex={-1}
            onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) onClose(); }}
            className={[
                // Mobile: a tall bottom sheet anchored to the bottom of the parent
                "absolute bottom-0 left-0 right-0 h-[75dvh] rounded-t-2xl",
                // Desktop: full-height side panel on the right
                "md:inset-y-0 md:left-auto md:right-0 md:w-full md:max-w-md md:h-auto md:rounded-none",
                // Near-opaque ink: the panel sits over busy pages, so glass would let them bleed through.
                "bg-slate-900/[0.97] backdrop-blur-md border-t md:border-t-0 md:border-l border-white/[0.08] z-10 flex flex-col shadow-float",
                "animate-in slide-in-from-bottom md:slide-in-from-right duration-300",
                "outline-none",
            ].join(' ')}
        >
            <header className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                    <span className="hidden h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-amber-400/10 text-amber-300 ring-1 ring-inset ring-amber-400/25 sm:flex" aria-hidden="true">
                        <Icons.Coach className="h-[18px] w-[18px]" />
                    </span>
                    <h2 className="truncate font-display text-xl font-semibold text-slate-50 sm:text-2xl">Session Weaver</h2>
                </div>
                <div className="flex flex-shrink-0 items-center gap-2">
                    {activeTool !== 'roleplay' && (
                        <Switch
                            checked={useLiteModel}
                            onChange={setUseLiteModel}
                            label="Low-Latency"
                            title="Answer faster with the lighter model"
                        />
                    )}
                    <Button variant="icon" onClick={onClose} aria-label="Close DM Coach">
                        <Icons.X className="h-5 w-5" />
                    </Button>
                </div>
            </header>

            {/* Tool switcher — a segmented control */}
            <div className="flex-shrink-0 px-4 py-3">
                <div className="grid grid-cols-5 gap-1 rounded-xl border border-white/[0.07] bg-slate-950/50 p-1">
                    <ToolButton
                        label="Narrate"
                        icon={Icons.Scenes}
                        isActive={activeTool === 'narrate'}
                        onClick={() => handleSwitchTool('narrate')}
                    />
                    <ToolButton
                        label="Improvise"
                        icon={Icons.Sparkles}
                        isActive={activeTool === 'improvise'}
                        onClick={() => handleSwitchTool('improvise')}
                    />
                    <ToolButton
                        label="Table"
                        icon={Icons.Dice}
                        isActive={activeTool === 'table'}
                        onClick={() => handleSwitchTool('table')}
                    />
                    <ToolButton
                        label="Roleplay"
                        icon={Icons.Roleplay}
                        isActive={activeTool === 'roleplay'}
                        onClick={() => handleSwitchTool('roleplay')}
                    />
                    <ToolButton
                        label="Ask the Table"
                        icon={Icons.Chat}
                        isActive={activeTool === 'checkin'}
                        onClick={() => handleSwitchTool('checkin')}
                    />
                </div>
            </div>

            {activeTool === 'roleplay' ? (
        <RoleplayPanel
          campaign={campaign}
          activeSceneNpcIds={activeSceneNpcIds}
          selectedNpcId={roleplay.npcId}
          onSelectNpc={roleplay.selectNpc}
          selectedNpc={roleplay.npc}
          messages={roleplay.messages}
          input={roleplay.input}
          onInputChange={roleplay.setInput}
          onSend={roleplay.send}
          onCancel={roleplay.cancel}
          onKeyDown={handleRoleplayKeyDown}
          isLoading={roleplay.isAnswering}
          error={roleplay.error}
          onClearError={roleplay.dismissError}
          onClear={roleplay.clear}
          onSendToNotes={onSendToNotes ? handleSendConversationToNotes : undefined}
          onLogLine={handleLogRoleplayLine}
          scrollerRef={roleplayScrollerRef}
          conversationRef={conversationRef}
          inputRef={roleplayInputRef}
        />
            ) : activeTool === 'checkin' ? (
                <CheckInPanel campaign={campaign} isMockMode={isMockMode} />
            ) : currentTool && (
                <div className="custom-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4">
                    {/* What the coach is working from — a friendly summary, with the full text on request */}
                    {activeContext && (
                        <CoachContextSummary campaign={campaign} activeContext={activeContext} />
                    )}

                    <div className="space-y-4">
                        <div>
                            <h3 className="text-lg font-semibold text-slate-50">{currentTool.title}</h3>
                            <p className="mt-0.5 text-sm leading-relaxed text-slate-400">{currentTool.description}</p>
                        </div>
                        <MentionInput
                            value={prompt}
                            onChange={setPrompt}
                            onMentionedIdsChange={setMentionedEntityIds}
                            placeholder={currentTool.placeholder}
                            rows={5}
              disabled={generation.isLoading}
                            aria-label="DM Coach prompt"
                        />
                        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Prompt suggestions">
                            {chips.map((chip) => (
                                <button
                                    key={chip}
                                    type="button"
                  disabled={generation.isLoading}
                                    onClick={() => setPrompt(chip)}
                                    className="inline-flex min-h-9 flex-shrink-0 items-center whitespace-nowrap rounded-full border border-white/10 bg-white/[0.04] px-3 text-xs text-slate-300 transition-colors hover:border-amber-300/40 hover:text-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    {chip}
                                </button>
                            ))}
                        </div>
            {generation.error && (
              <CoachFailure message={generation.error} disabled={generation.isLoading} onRetry={handleGenerate} />
            )}
            <GenerateRow tool={currentTool} isLoading={generation.isLoading} onGenerate={handleGenerate} onCancel={generation.cancel} />
                    </div>

          {generation.result && (
            <div className="mt-6" key={generation.result.id}>
              {typeof generation.result.value === 'string' ? (
                <TextResultDisplay text={generation.result.value} onSendToNotes={onSendToNotes} toolLabel={currentTool.title} onNavigate={onNavigate} />
              ) : (
                <RollableTableDisplay table={generation.result.value} onSendToNotes={onSendToNotes} />
              )}
            </div>
          )}
                </div>
            )}
        </aside>
    );
};

// --- What the coach is asked ---

/** The tiered campaign context, then the live session's and the details of each @mention. */
function coachContext(campaign: Campaign, activeContext: string | undefined, mentionedEntityIds: string[]): string {
  const baseContext = buildCampaignContext({
    variant: 'coach',
    campaign,
    activeSceneId: campaign.activeSceneId,
    activeSessionId: campaign.activeSessionId,
    // Leave some budget for activeContext and the mentions (~800 tokens)
    maxTokenEstimate: 3200,
  });
  return `${baseContext}\n\n${activeContext || ''}${buildMentionedEntityContext(mentionedEntityIds)}`;
}

function askNpcInCampaign(campaign: Campaign, isMockMode: boolean, ...[npc, before, line, signal]: Parameters<AskNpc>): ReturnType<AskNpc> {
  const faction = npc.factionId ? campaign.factions.find((candidate) => candidate.id === npc.factionId) : undefined;
  const campaignContext = buildCampaignContext({
    variant: 'coach',
    campaign,
    activeSceneId: campaign.activeSceneId,
    activeSessionId: campaign.activeSessionId,
    maxTokenEstimate: 2000,
  });
  return generateNpcRoleplay(buildNpcRoleplayContext(npc, faction), before, line, isMockMode, campaignContext, signal);
}

/** The conversation as one session note. */
function conversationNotes(npcName: string, messages: RoleplayMessage[]): string {
  const lines = messages.map((message) => {
    if (message.role === 'user') return `Player: ${message.text}`;
    const mood = message.moodCue ? `[${message.moodCue}]\n` : '';
    return `${npcName}: ${mood}${message.text}`;
  });
  return `[Roleplay — ${npcName}]\n${lines.join('\n\n')}`;
}

function GenerateRow({ tool, isLoading, onGenerate, onCancel }: {
  tool: { icon: React.ElementType };
  isLoading: boolean;
  onGenerate: () => void;
  onCancel: () => void;
}) {
  const generateRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex items-center gap-2">
      <Button ref={generateRef} onClick={onGenerate} disabled={isLoading} className="flex-1">
        {isLoading ? (
          <><Icons.Coach className="mr-2 h-4 w-4 animate-ember" /> Generating...</>
        ) : (
          <ActiveToolIcon tool={tool} />
        )}
      </Button>
      {isLoading && <CancelRequestButton onCancel={onCancel} focusAfter={generateRef} className="flex-shrink-0" />}
    </div>
  );
}

function CoachFailure({ message, disabled, onRetry }: { message: string; disabled: boolean; onRetry: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-red-200">
      <Icons.AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-snug">{message}</p>
      </div>
      <Button type="button" variant="danger" size="sm" onClick={onRetry} disabled={disabled} className="flex-shrink-0 text-xs">
        Try Again
      </Button>
    </div>
  );
}

// --- What the coach can see ---

interface ContextChip {
    key: string;
    icon: keyof typeof Icons;
    text: string;
    /** Literal accent classes (entity accents from ENTITY_TYPE_CONFIG's palette). */
    tone: string;
}

/**
 * The live facts the coach is reading, as chips — the session, the scene, where
 * the table is, who is present, the combat round — derived from the campaign
 * (the same Stage ∪ scene rules the context builder follows), never parsed out
 * of the prompt text. The full prompt stays one click away under "What the
 * coach can see", for a GM who wants to check exactly what the AI was told.
 */
const CoachContextSummary: React.FC<{ campaign: Campaign; activeContext: string }> = ({ campaign, activeContext }) => {
    const chips = useMemo<ContextChip[]>(() => {
        const out: ContextChip[] = [];
        const session = campaign.activeSessionId
            ? campaign.sessionLogs?.find(s => s.id === campaign.activeSessionId)
            : undefined;
        const scene = resolveSceneById(campaign, campaign.activeSceneId)?.scene;
        const stage = session?.stage;

        if (session) out.push({ key: 'session', icon: 'SessionLog', text: session.title, tone: 'bg-rose-400/10 text-rose-200 ring-rose-400/25' });
        if (scene) out.push({ key: 'scene', icon: 'Scenes', text: scene.title, tone: 'bg-blue-400/10 text-blue-200 ring-blue-400/25' });

        const stageLocation = stage?.locationId ? campaign.locations.find(l => l.id === stage.locationId) : undefined;
        const sceneLocation = scene?.locationId ? campaign.locations.find(l => l.id === scene.locationId) : undefined;
        const place = stageLocation?.name ?? stage?.place?.trim() ?? sceneLocation?.name;
        if (place) out.push({ key: 'place', icon: 'MapPin', text: place, tone: 'bg-emerald-400/10 text-emerald-200 ring-emerald-400/25' });

        const presentIds = Array.from(new Set([...(scene?.npcIds ?? []), ...(stage?.npcIds ?? [])]));
        const presentNames = presentIds
            .map(id => campaign.npcs.find(n => n.id === id)?.name)
            .filter((name): name is string => !!name);
        if (presentNames.length > 0) {
            const text = presentNames.length <= 2
                ? presentNames.join(', ')
                : `${presentNames.slice(0, 2).join(', ')} +${presentNames.length - 2}`;
            out.push({ key: 'present', icon: 'NPCs', text, tone: 'bg-amber-400/10 text-amber-200 ring-amber-400/25' });
        }

        const encounter = campaign.activeEncounter;
        if (encounter && (encounter.combatants?.length ?? 0) > 0) {
            out.push({ key: 'combat', icon: 'Combat', text: `Combat · Round ${encounter.round}`, tone: 'bg-red-500/10 text-red-200 ring-red-400/30' });
        }
        return out;
    }, [campaign]);

    return (
        <div className="mb-4 space-y-2">
            {chips.length > 0 && (
                <ul className="flex flex-wrap gap-1.5" aria-label="Live context">
                    {chips.map(chip => {
                        const Icon = Icons[chip.icon];
                        return (
                            <li
                                key={chip.key}
                                className={twMerge('inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ring-1 ring-inset', chip.tone)}
                            >
                                <Icon className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
                                <span className="truncate">{chip.text}</span>
                            </li>
                        );
                    })}
                </ul>
            )}
            <details className="group rounded-xl border border-white/[0.07] bg-white/[0.025]">
                <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-xl px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400 transition-colors hover:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70 [&::-webkit-details-marker]:hidden">
                    <Icons.Eye className="h-3.5 w-3.5 text-amber-300/80" aria-hidden="true" />
                    What the coach can see
                    <Icons.ChevronDown className="ml-auto h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="border-t border-white/[0.06] px-3 py-2.5">
                    {chips.length === 0 && (
                        <p className="mb-2 text-xs italic text-slate-400">No session is live, so the coach works from your campaign as a whole.</p>
                    )}
                    <p className="custom-scrollbar max-h-48 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-slate-400">
                        {activeContext.trim()}
                    </p>
                </div>
            </details>
        </div>
    );
};

// --- Roleplay Panel ---

interface RoleplayPanelProps {
    campaign: Campaign;
    activeSceneNpcIds?: string[];
    selectedNpcId: string;
    onSelectNpc: (id: string) => void;
    selectedNpc: NPC | undefined;
    messages: RoleplayMessage[];
    input: string;
    onInputChange: (v: string) => void;
    onSend: () => void;
  onCancel: () => void;
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
    isLoading: boolean;
    error: string | null;
    onClearError: () => void;
    onClear: () => void;
    onSendToNotes?: () => void;
    onLogLine: (message: RoleplayMessage) => void;
    /** The panel's own scroller (it scrolls as a whole on a phone). */
    scrollerRef: React.RefObject<HTMLDivElement | null>;
    /** The conversation list (it scrolls on its own from md up). */
    conversationRef: React.RefObject<HTMLDivElement | null>;
  /** The message input, which takes the focus back when a reply is cancelled. */
  inputRef: React.RefObject<HTMLInputElement | null>;
}

/** The NPC is answering: a wait the GM can cancel. */
function NpcAnswering({ npcName, onCancel, inputRef }: { npcName?: string } & Pick<RoleplayPanelProps, 'onCancel' | 'inputRef'>) {
  return (
    <div className="mr-auto flex items-center gap-2" role="status" aria-label={npcName ? `${npcName} is answering` : 'Answering'}>
      <div className="rounded-2xl rounded-bl-md border border-white/[0.07] bg-white/[0.04] px-3.5 py-2.5">
        <Icons.Sparkles className="h-4 w-4 animate-ember text-amber-300" aria-hidden="true" />
      </div>
      <CancelRequestButton onCancel={onCancel} focusAfter={inputRef} />
    </div>
  );
}

const RoleplayPanel: React.FC<RoleplayPanelProps> = ({
    campaign,
    activeSceneNpcIds,
    selectedNpcId,
    onSelectNpc,
    selectedNpc,
    messages,
    input,
    onInputChange,
    onSend,
  onCancel,
    onKeyDown,
    isLoading,
    error,
    onClearError,
    onClear,
    onSendToNotes,
    onLogLine,
    scrollerRef,
    conversationRef,
  inputRef,
}) => {
    const faction = selectedNpc?.factionId
        ? campaign.factions.find(f => f.id === selectedNpc.factionId)
        : undefined;

    // H16: Group NPCs — scene NPCs first, others alphabetically
    const { sceneNpcs, otherNpcs } = useMemo(() => {
        const sceneIds = new Set(activeSceneNpcIds ?? []);
        const inScene: NPC[] = [];
        const outside: NPC[] = [];
        const sorted = [...campaign.npcs].sort((a, b) => a.name.localeCompare(b.name));
        for (const npc of sorted) {
            if (sceneIds.has(npc.id)) {
                inScene.push(npc);
            } else {
                outside.push(npc);
            }
        }
        return { sceneNpcs: inScene, otherNpcs: outside };
    }, [campaign.npcs, activeSceneNpcIds]);

    const hasSceneGroup = sceneNpcs.length > 0;

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            {/* On a phone this whole area scrolls, so the conversation keeps a real
                height under the NPC card; from md up only the conversation scrolls. */}
            <div ref={scrollerRef} className="custom-scrollbar min-h-0 flex-1 overflow-y-auto md:flex md:flex-col md:overflow-hidden">
                {/* NPC Selector */}
                <div className="flex-shrink-0 space-y-3 px-4 pb-3">
                    <div>
                        <label htmlFor="npc-selector" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                            Select NPC to Roleplay
                        </label>
                        <select
                            id="npc-selector"
                            value={selectedNpcId}
                            onChange={e => onSelectNpc(e.target.value)}
                            className={`${inputBaseClasses} w-full px-3 py-2 text-sm`}
                        >
                            <option value="">— Choose an NPC —</option>
                            {hasSceneGroup ? (
                                <>
                                    <optgroup label="In This Scene">
                                        {sceneNpcs.map(npc => (
                                            <option key={npc.id} value={npc.id}>{npc.name}</option>
                                        ))}
                                    </optgroup>
                                    {otherNpcs.length > 0 && (
                                        <optgroup label="Other NPCs">
                                            {otherNpcs.map(npc => (
                                                <option key={npc.id} value={npc.id}>{npc.name}</option>
                                            ))}
                                        </optgroup>
                                    )}
                                </>
                            ) : (
                                otherNpcs.map(npc => (
                                    <option key={npc.id} value={npc.id}>{npc.name}</option>
                                ))
                            )}
                        </select>
                    </div>

                    {selectedNpc && (
                        <div className="space-y-1.5 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
                            <div className="flex items-center justify-between gap-2">
                                <span className="min-w-0 truncate font-serif text-[15px] font-semibold text-amber-200">{selectedNpc.name}</span>
                                {faction && (
                                    <span className="flex-shrink-0 truncate rounded-full bg-violet-400/10 px-2 py-0.5 text-xs text-violet-200 ring-1 ring-inset ring-violet-400/25">
                                        {faction.name}
                                    </span>
                                )}
                            </div>
                            {selectedNpc.traits && (
                                <p className="line-clamp-2 text-xs text-slate-300">
                                    <span className="text-slate-500">Traits: </span>{selectedNpc.traits}
                                </p>
                            )}
                            {selectedNpc.motivations && (
                                <p className="line-clamp-1 text-xs text-slate-300">
                                    <span className="text-slate-500">Wants: </span>{selectedNpc.motivations}
                                </p>
                            )}
                            {selectedNpc.exampleQuote && (
                                <p className="line-clamp-1 font-serif text-xs italic text-slate-400">
                                    "{selectedNpc.exampleQuote}"
                                </p>
                            )}
                        </div>
                    )}
                </div>

                {/* Conversation area */}
                <div
                    ref={conversationRef}
                    className="custom-scrollbar min-h-[16rem] space-y-3 px-4 pb-2 md:min-h-0 md:flex-1 md:overflow-y-auto"
                >
                    {!selectedNpc && (
                        <div className="flex h-full min-h-[14rem] flex-col items-center justify-center gap-3 py-6 text-center md:min-h-0">
                            <Icons.Roleplay className="h-9 w-9 text-slate-500" aria-hidden="true" />
                            <p className="text-sm italic text-slate-400">Select an NPC above to begin a roleplay session.<br />The AI will speak in their voice.</p>
                        </div>
                    )}

                    {selectedNpc && messages.length === 0 && !isLoading && (
                        <div className="flex h-full min-h-[14rem] flex-col items-center justify-center gap-2 py-6 text-center md:min-h-0">
                            <p className="text-sm italic text-slate-400">Start the conversation below.<br /><span className="font-serif not-italic text-amber-200">{selectedNpc.name}</span> is ready.</p>
                        </div>
                    )}

                    {messages.map(msg => (
                        <div
                            key={msg.id}
                            className={twMerge(
                                'flex max-w-[88%] flex-col',
                                msg.role === 'user' ? 'ml-auto items-end' : 'mr-auto items-start'
                            )}
                        >
                            {msg.role === 'npc' && msg.moodCue && (
                                <p className="mb-1 px-1 text-xs italic text-slate-400">
                                    {msg.moodCue}
                                </p>
                            )}
                            <div
                                className={twMerge(
                                    'rounded-2xl px-3.5 py-2.5 leading-relaxed',
                                    msg.role === 'user'
                                        ? 'rounded-br-md border border-amber-300/25 bg-amber-400/[0.14] text-sm text-amber-50'
                                        : 'rounded-bl-md border border-white/[0.07] bg-white/[0.04] font-serif text-[15px] text-slate-100'
                                )}
                            >
                                {msg.text}
                            </div>
                            {msg.role === 'npc' && selectedNpc && (
                                <div className="mt-1 flex items-center gap-2 px-1">
                                    <span className="text-xs text-slate-500">{selectedNpc.name}</span>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => onLogLine(msg)}
                                        disabled={msg.logged}
                                        className="min-h-8 gap-1 px-1.5 py-0.5 text-xs text-slate-400 hover:text-amber-200"
                                    >
                                        {msg.logged ? <Icons.Check className="mr-1 h-3.5 w-3.5 text-emerald-300" /> : <Icons.Mic className="mr-1 h-3.5 w-3.5" />}
                                        Log this line
                                    </Button>
                                </div>
                            )}
                        </div>
                    ))}

          {isLoading && <NpcAnswering npcName={selectedNpc?.name} onCancel={onCancel} inputRef={inputRef} />}

                    {error && (
                        <div className="mx-1 flex items-start gap-3 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-red-200">
                            <Icons.AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
                            <div className="min-w-0 flex-1">
                                <p className="text-sm leading-snug">{error}</p>
                            </div>
                            <Button
                                type="button"
                                variant="danger"
                                size="sm"
                                onClick={onClearError}
                                className="flex-shrink-0 text-xs"
                            >
                                Dismiss
                            </Button>
                        </div>
                    )}
                </div>
            </div>

            {/* Input area — always in reach, outside the scroller */}
            <div className="flex-shrink-0 space-y-2 border-t border-white/[0.06] px-4 pb-4 pt-2.5">
                {messages.length > 0 && (
                    <div className="flex justify-end gap-2">
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={onClear}
                            className="px-2 py-1 text-xs text-slate-400 hover:text-slate-200"
                            title="Clear conversation"
                        >
                            Clear
                        </Button>
                        {onSendToNotes && (
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={onSendToNotes}
                                className="gap-1 px-2 py-1 text-xs text-slate-400 hover:text-amber-200"
                                title="Send conversation to session notes"
                            >
                                <Icons.FileText className="mr-1 h-3.5 w-3.5" />
                                Send to Notes
                            </Button>
                        )}
                    </div>
                )}
                <div className="flex items-center gap-2">
                    <input
            ref={inputRef}
                        type="text"
                        value={input}
                        onChange={e => onInputChange(e.target.value)}
                        onKeyDown={onKeyDown}
                        placeholder={selectedNpc ? `Say something to ${selectedNpc.name}...` : 'Select an NPC first'}
                        disabled={!selectedNpc || isLoading}
                        className={`${inputBaseClasses} min-w-0 flex-1 px-3 py-2 text-sm`}
                        aria-label="Roleplay message input"
                    />
                    <Button
                        variant="primary"
                        onClick={onSend}
                        disabled={!selectedNpc || isLoading || !input.trim()}
                        className="h-10 w-10 flex-shrink-0 p-0"
                        aria-label="Send message"
                        title="Send (Enter)"
                    >
                        <Icons.Send className="h-4 w-4" />
                    </Button>
                </div>
            </div>
        </div>
    );
};

// --- Sub-components for DMCoach ---

/** Result actions — their own row above the text, never floated over it. */
const resultActionClasses = 'h-9 w-9 flex-shrink-0 rounded-lg p-0 text-slate-400 hover:bg-white/[0.07] hover:text-slate-100';

const TextResultDisplay = ({ text, onSendToNotes, toolLabel, onNavigate }: { text: string; onSendToNotes?: (content: string) => boolean; toolLabel?: string; onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void }) => {
    const [hasCopied, setHasCopied] = useState(false);
    const [hasSent, setHasSent] = useState(false);
    const [sendNotice, setSendNotice] = useState<string | null>(null);

    const handleCopyToClipboard = () => {
        if (!navigator.clipboard?.writeText) return;
        navigator.clipboard.writeText(text)
            .then(() => {
                setHasCopied(true);
                setTimeout(() => setHasCopied(false), 2000);
            })
            .catch(() => { /* copy failed silently; no success state shown */ });
    };

    const handleSendToNotes = () => {
        if (!onSendToNotes) return;
        const prefix = toolLabel ? `[${toolLabel}] ` : '[Coach] ';
        // The write no-ops without a live session — never show the sent
        // checkmark for a note that went nowhere.
        if (!onSendToNotes(prefix + text)) {
            setSendNotice('No live session — start a session to log notes.');
            return;
        }
        setSendNotice(null);
        setHasSent(true);
        setTimeout(() => setHasSent(false), 2000);
    };

    return (
        <div className="surface-inset rounded-xl p-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300/90">{toolLabel ?? 'Result'}</p>
                <div className="flex gap-1">
                    {onSendToNotes && (
                        <Button
                            variant="icon"
                            onClick={handleSendToNotes}
                            className={resultActionClasses}
                            aria-label="Send to session notes"
                            title="Send to session notes"
                        >
                            {hasSent ? <Icons.Check className="h-4 w-4 text-emerald-300" /> : <Icons.FileText className="h-4 w-4" />}
                        </Button>
                    )}
                    <Button
                        variant="icon"
                        onClick={handleCopyToClipboard}
                        className={resultActionClasses}
                        aria-label="Copy to clipboard"
                        title="Copy to clipboard"
                    >
                        {hasCopied ? <Icons.Check className="h-4 w-4 text-emerald-300" /> : <Icons.Clipboard className="h-4 w-4" />}
                    </Button>
                </div>
            </div>
            {onNavigate ? (
                <p className="whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-slate-100">
                    <LinkedText text={text} onNavigate={onNavigate} />
                </p>
            ) : (
                <p className="whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-slate-100">{text}</p>
            )}
            {sendNotice && (
                <p role="status" className="mt-3 text-xs text-amber-200">{sendNotice}</p>
            )}
        </div>
    );
};

const RollableTableDisplay = ({ table, onSendToNotes }: { table: RollableTable; onSendToNotes?: (content: string) => boolean }) => {
    const [rollResult, setRollResult] = useState<{ roll: number; result: string } | null>(null);
    const [hasSent, setHasSent] = useState(false);
    const [sendNotice, setSendNotice] = useState<string | null>(null);

    const handleRoll = () => {
        const die = table.dieType.toLowerCase();
        if (!die.startsWith('d')) return;

        const maxRoll = parseInt(die.slice(1), 10);
        if (isNaN(maxRoll)) return;

        const roll = Math.floor(Math.random() * maxRoll) + 1;

        const findResult = (r: number, entries: RollableTableEntry[]): string => {
            for (const [i, entry] of entries.entries()) {
                // AI-generated ranges routinely use an en dash / em dash / minus
                // sign / fullwidth hyphen instead of the ASCII hyphen (finding #78).
                const normalizedRange = entry.range.replace(/[‐-―−－]/g, '-');
                const parts = normalizedRange.split('-').map(p => parseInt(p.trim(), 10));
                if (parts.length === 1 && !isNaN(parts[0]) && r === parts[0]) return entry.result;
                if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1]) && r >= parts[0] && r <= parts[1]) return entry.result;
                // Fall back to matching by row index when the range text doesn't
                // parse as a number/range at all — the roll still needs to land
                // on the entry that visually corresponds to it in the table.
                if (parts.some(isNaN) && r === i + 1) return entry.result;
            }
            return "No result found for this roll.";
        }

        setRollResult({ roll, result: findResult(roll, table.entries) });
    };

    return (
        <div className="surface-inset space-y-4 rounded-xl p-4">
            <h4 className="font-serif text-base font-semibold text-slate-50">{table.title}</h4>
            <table className="w-full text-left text-sm">
                <thead className="border-b border-white/10">
                    <tr>
                        <th className="w-24 p-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Roll ({table.dieType})</th>
                        <th className="p-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Result</th>
                    </tr>
                </thead>
                <tbody>
                    {table.entries.map((entry, index) => (
                        <tr key={index} className="border-b border-white/[0.05] last:border-b-0">
                            <td className="p-2 text-center align-top font-mono tabular-nums text-amber-200">{entry.range}</td>
                            <td className="p-2 align-top text-slate-300">{entry.result}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <div className="flex gap-2 pt-1">
                {/* Secondary: Generate above is the one gilded action in this panel. */}
                <Button onClick={handleRoll} variant="secondary" className="flex-1">
                    <Icons.Dice className="mr-2 h-4 w-4" />
                    Roll on Table
                </Button>
                {onSendToNotes && (
                    <Button
                        variant="secondary"
                        onClick={() => {
                            const tableText = `[Table] ${table.title} (${table.dieType}): ${table.entries.map(e => `${e.range}. ${e.result}`).join('; ')}`;
                            // The write no-ops without a live session — never
                            // show the sent checkmark for a note that went
                            // nowhere.
                            if (!onSendToNotes(tableText)) {
                                setSendNotice('No live session — start a session to log notes.');
                                return;
                            }
                            setSendNotice(null);
                            setHasSent(true);
                            setTimeout(() => setHasSent(false), 2000);
                        }}
                        title="Send to session notes"
                        aria-label="Send table to session notes"
                    >
                        {hasSent ? <Icons.Check className="h-4 w-4 text-emerald-300" /> : <Icons.FileText className="h-4 w-4" />}
                    </Button>
                )}
            </div>
            {sendNotice && (
                <p role="status" className="text-xs text-amber-200">{sendNotice}</p>
            )}
            {rollResult && (
                <div className="animate-fade-in rounded-xl border border-amber-300/40 bg-amber-400/[0.08] p-3.5 text-center">
                    <p className="text-sm text-slate-300">You rolled a <span className="mx-1 font-mono text-2xl font-semibold tabular-nums text-amber-100">{rollResult.roll}</span></p>
                    <p className="mt-2 font-serif text-[15px] text-slate-50">{rollResult.result}</p>
                </div>
            )}
        </div>
    );
};


const ActiveToolIcon = ({ tool }: { tool: { icon: React.ElementType } }) => {
    const Icon = tool.icon;
    return <><Icon className="mr-2 h-4 w-4" /> Generate</>;
};

/** One segment of the tool switcher: icon over label, lifted when active — never a solid gold fill. */
const ToolButton = ({ label, icon: Icon, isActive, onClick }: { label: string; icon: React.ElementType, isActive: boolean; onClick: () => void; }) => (
    <button
        type="button"
        onClick={onClick}
        aria-pressed={isActive}
        className={twMerge(
            'flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-center text-[11px] font-semibold leading-tight transition-colors',
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70',
            isActive
                ? 'bg-white/[0.08] text-slate-50 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
                : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
        )}
    >
        <Icon className={twMerge('h-4 w-4 flex-shrink-0', isActive && 'text-amber-300')} aria-hidden="true" />
        <span>{label}</span>
    </button>
)
