/**
 * Leads & Lore: the GM's cards for a campaign's prepared leads, showing what the party has learned and recording it
 * when the GM marks a lead. Open it to change how a card reads or records discovery, or for "Generate ten".
 *
 */

import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import type { Campaign, Secret, Scene, SessionLog, PlayerCharacter } from '@/types/index';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { inputBaseClasses } from '@/components/common/Textarea';
import { twMerge } from 'tailwind-merge';
import { campaignService } from '@/services/campaignService';
import { generateSecretBatch, type SecretDraft } from '@/services/aiService';
import { buildCampaignContext } from '@/services/contextBuilder';
import { useAiRequest } from '@/hooks/useAiRequest';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { useOptionalToast } from '@/hooks/useToast';
import { getEntityTypeConfig } from '@/utils/entityUtils';
import { readPartyKnowledge, type PartyKnowledge } from '@/utils/partyKnowledge';
import { resolveSecretLinks, secretLinkId, secretRef, secretTargets, toggleSecretLink, type NamedSecretTarget as PickableEntity } from '@/utils/secretLinks';
import { VisibilityScopeBadge } from './VisibilityScopeBadge';

/** The lead's name: its `title`, else the `name` an imported lead may carry. */
function resolveLeadTitle(secret: Secret): string {
  const raw = secret as unknown as { title?: unknown; name?: unknown };
  if (typeof raw.title === 'string' && raw.title !== '') return raw.title;
  return typeof raw.name === 'string' ? raw.name : '';
}

// --- Types ---

type SecretCategory = Secret['category'];
type CategoryFilter = 'all' | SecretCategory;

/**
 * - `panel` (default): the compact side-panel tool — its own header, filters and
 *   a list that scrolls inside whatever height the host gives it (the Session
 *   Runner's Quick Tools).
 * - `page`: the full Secrets page. No inner header (the host titles the page),
 *   a left-aligned `max-w-5xl` column that the page itself scrolls, normal-width
 *   actions in a toolbar.
 */
export type SecretsTrackerVariant = 'panel' | 'page';

interface SecretsTrackerProps {
  campaign: Campaign;
  activeSessionId?: string;
  /**
   * R2 ("Generate ten"). Optional and defaulting to false so the two existing
   * call sites (`ViewRouter.tsx`, `session/QuickToolsPanel.tsx`) keep
   * compiling untouched — both already have the flag in scope and should pass
   * it through.
   */
  isMockMode?: boolean;
  /** Layout — see `SecretsTrackerVariant`. Defaults to `'panel'`. */
  variant?: SecretsTrackerVariant;
  /**
   * Whether the GM may record "Party learned this" and take it back here.
   * Defaults to true. False (a world, or a game copy whose running game reads the record every
   * turn) hides both buttons; a learned card still says what the record holds.
   */
  canRecord?: boolean;
}

// --- Constants ---

/**
 * Categories read as quiet neutral chips with one small dot each. Secret wears
 * the secret accent (fuchsia, ENTITY_TYPE_CONFIG); a revelation is that secret
 * brought to light (a pale fuchsia); a clue is the gold thread that leads there;
 * a rumour is unverified grey. Static literals — never composed at runtime.
 */
const CATEGORY_CONFIG: Record<SecretCategory, { label: string; dot: string }> = {
  secret: { label: 'Secret', dot: 'bg-fuchsia-400' },
  clue: { label: 'Clue', dot: 'bg-amber-300' },
  revelation: { label: 'Revelation', dot: 'bg-fuchsia-200' },
  rumor: { label: 'Rumor', dot: 'bg-slate-400' },
};

const categoryConfig = (category: SecretCategory) => CATEGORY_CONFIG[category] ?? CATEGORY_CONFIG.secret;

const CATEGORY_FILTERS: { value: CategoryFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'secret', label: 'Secrets' },
  { value: 'clue', label: 'Clues' },
  { value: 'revelation', label: 'Revelations' },
  { value: 'rumor', label: 'Rumors' },
];

/** Linked-entity chip tints, per ENTITY_TYPE_CONFIG accent (static map). */
const ENTITY_CHIP_CLASSES: Record<string, string> = {
  npc: 'border-amber-400/25 bg-amber-400/10 text-amber-200',
  location: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200',
  faction: 'border-violet-400/25 bg-violet-400/10 text-violet-200',
  plot: 'border-yellow-400/25 bg-yellow-400/10 text-yellow-200',
  item: 'border-sky-400/25 bg-sky-400/10 text-sky-200',
};
const ENTITY_CHIP_FALLBACK = 'border-white/[0.08] bg-white/[0.05] text-slate-300';

/** Picker group-heading tints, same accents (static map). */
const ENTITY_LABEL_CLASSES: Record<string, string> = {
  npc: 'text-amber-300',
  location: 'text-emerald-300',
  faction: 'text-violet-300',
  plot: 'text-yellow-300',
  item: 'text-sky-300',
};

// Shared control styles. Every control is ≥ 40px tall below `md` (touch) and
// compact from `md` up; every custom focusable gets the gold focus ring.
const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70';
const CHIP_BASE = `inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors md:min-h-7 md:px-2.5 ${FOCUS_RING}`;
const CHIP_IDLE = 'border-white/[0.08] bg-white/[0.04] text-slate-300 hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-slate-100';
const CHIP_SELECTED = 'border-amber-300/40 bg-amber-400/[0.08] text-amber-100';
const TOGGLE_BASE = `inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors md:min-h-7 ${FOCUS_RING}`;
const TOGGLE_IDLE = 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200';
const TOGGLE_ON = 'bg-amber-400/[0.08] text-amber-100 ring-1 ring-inset ring-amber-300/40';
const ICON_BUTTON = `inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg transition-colors md:h-8 md:w-8 ${FOCUS_RING}`;
const SECTION_LABEL = 'text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400';
// The panel variant lives in a narrow, height-capped column (the Session Runner's
// Quick Tools), so from `md` up its controls are a notch tighter than the page's.
const PANEL_COMPACT_CHIP = 'md:min-h-6 md:px-2';
const PANEL_COMPACT_TOGGLE = 'md:min-h-6';
const PANEL_COMPACT_ICON = 'md:h-7 md:w-7';

// --- Entity picker helpers ---

/**
 * R4 "here now" filter: resolves `campaign.activeSceneId` against every scene
 * of every adventure in the campaign. Returns `undefined` when there is no
 * active scene id, or it doesn't resolve (stale id, no adventures) — callers
 * treat that as "the filter control doesn't exist", not "disabled".
 */
function findActiveScene(campaign: Campaign): Scene | undefined {
  if (!campaign.activeSceneId) return undefined;
  for (const adventure of campaign.adventures || []) {
    const found = adventure.scenes.find(s => s.id === campaign.activeSceneId);
    if (found) return found;
  }
  return undefined;
}

// --- "Take back": which session logs it changes ---

/**
 * Whose "Party learned" entry it is: the AI DM app
 * gives its entries ids starting `wb-`; the GM's tap gives a fresh `newId()`, which never does.
 * The same rule as `campaignService.takeBackDiscovery`'s (its `WRITEBACK_ENTRY_PREFIX`), so the
 * dialog says what the store will do.
 */
const WRITEBACK_ENTRY_PREFIX = 'wb-';

/** A session log holding a `discovery` entry for the lead, and what unrevealing does to it. */
export interface UnrevealSession {
  sessionId: string;
  /** The log's title as the dialog shows it ("Untitled session" when it has none). */
  title: string;
  /** It holds the GM's own tap, which unrevealing removes. */
  tap: boolean;
  /** It holds an entry from an AI DM game, which unrevealing keeps, marked taken back. */
  kept: boolean;
}

/** "Party learned this": the tap's words, its title and its toast. */
export const PARTY_LEARNED_LABEL = 'Party learned this';
export const ONE_CHARACTER_LABEL = 'One character';
export const TAKE_BACK_ALONE_TITLE = 'Take back “Learned alone”?';
export const RECORD_IN_TONIGHT_TITLE = "Records it in tonight's session log";
export const RECORD_OUTSIDE_TITLE = 'Records it in the “Outside a session” log';
export const RECORD_REFUSED_TOAST = "Couldn't record it: that session log's entries can't be read.";
/** Taking a tap back: the button, the dialog's title and its confirm. */
export const TAKE_BACK_LABEL = 'Take back';
export const TAKE_BACK_TITLE = 'Take back “Party learned”?';
export const TAKE_BACK_CONFIRM = 'Take it back';
export const TAKE_BACK_REFUSED_TOAST = "Couldn't take it back: the campaign's discovery records can't be read.";

/** The dialog's two phrases. */
export const UNREVEAL_TAP_PHRASE = 'your tap, removed';
export const UNREVEAL_KEPT_PHRASE = "from an AI game's record, kept and marked taken back";
/** The dialog names at most this many sessions, then "and N more". */
export const UNREVEAL_SESSIONS_SHOWN = 8;

/** Every session log holding the selected scope's learning for `secretId`, in campaign order. */
export function sessionsHoldingLead(sessionLogs: readonly SessionLog[] | undefined, secretId: string, scope: 'party' | 'alone' = 'party'): UnrevealSession[] {
  const found: UnrevealSession[] = [];
  for (const log of sessionLogs ?? []) {
    if (!Array.isArray(log?.structuredNotes)) continue;
    let tap = false;
    let kept = false;
    for (const entry of log.structuredNotes) {
      if (entry?.type !== (scope === 'alone' ? 'discovery-alone' : 'discovery') || !Array.isArray(entry.taggedEntityIds) || !entry.taggedEntityIds.includes(secretId)) continue;
      if (typeof entry.id === 'string' && entry.id.startsWith(WRITEBACK_ENTRY_PREFIX)) kept = true;
      else tap = true;
    }
    if (!tap && !kept) continue;
    const title = typeof log.title === 'string' && log.title.trim() ? log.title.trim() : 'Untitled session';
    found.push({ sessionId: log.id, title, tap, kept });
  }
  return found;
}

/** The dialog's list: one line per session (at most eight), then "and N more". */
export function unrevealSessionLines(sessions: readonly UnrevealSession[]): string[] {
  const lines = sessions.slice(0, UNREVEAL_SESSIONS_SHOWN).map(s => {
    const what = [s.tap && UNREVEAL_TAP_PHRASE, s.kept && UNREVEAL_KEPT_PHRASE].filter(Boolean).join('; ');
    return `${s.title} — ${what}`;
  });
  const more = sessions.length - UNREVEAL_SESSIONS_SHOWN;
  if (more > 0) lines.push(`and ${more} more`);
  return lines;
}

export const VITAL_TITLE = 'Vital: the Continuity Checker suggests three clues for it';

/**
 * A learned card's state line: its provenance with its
 * first letter capitalised, "Learned in Session 3" or "Recorded outside a session". Those
 * words are the card's words, so a card says what every other reader says.
 */
export function learnedStateLine(provenance: string | undefined): string {
  const words = (provenance ?? '').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : '';
}

// --- Small pieces ---

const CategoryChip: React.FC<{ category: SecretCategory }> = ({ category }) => {
  const config = categoryConfig(category);
  return (
    <span className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-300">
      <span className={twMerge('h-1.5 w-1.5 rounded-full', config.dot)} aria-hidden="true" />
      {config.label}
    </span>
  );
};

interface EntityChipProps {
  entity: PickableEntity;
  onRemove?: (entity: PickableEntity) => void;
}

const EntityChip: React.FC<EntityChipProps> = ({ entity, onRemove }) => (
  <span
    className={twMerge(
      'inline-flex max-w-full items-center gap-1 rounded-full border py-0.5 pl-2 text-[11px] font-medium',
      onRemove ? 'pr-0.5' : 'pr-2',
      ENTITY_CHIP_CLASSES[entity.type] ?? ENTITY_CHIP_FALLBACK
    )}
  >
    <span className="truncate max-w-[12rem]">{entity.name}</span>
    {onRemove && (
      <button
        type="button"
        onClick={() => onRemove(entity)}
        className={`inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full opacity-70 transition-opacity hover:bg-white/10 hover:opacity-100 ${FOCUS_RING}`}
        aria-label={`Remove ${entity.name}`}
      >
        <Icons.X className="w-3 h-3" aria-hidden="true" />
      </button>
    )}
  </span>
);

// --- Entity picker popover ---

interface EntityPickerProps {
  selected: ReadonlySet<string>;
  allEntities: PickableEntity[];
  onToggle: (entity: PickableEntity) => void;
  /**
   * Called on every dismissal. `restoreFocus` is true for keyboard dismissal
   * (Escape / Done) and false for a pointer dismissal (outside mousedown), so
   * the caller can avoid stealing focus — and scrolling a panel back into
   * view — out from under an in-flight click elsewhere on the page.
   */
  onClose: (restoreFocus: boolean) => void;
  /** Ref to the trigger button that opened this picker, so outside-click detection doesn't fight the trigger's own toggle handler. */
  triggerRef: React.RefObject<HTMLElement>;
}

/**
 * Anchored to the RIGHT edge of its row (the trigger sits at the row's right
 * end) and capped at the row's width, so it opens inward over the card. It
 * used to hang `left-0` off the trigger, 256px past the card's right edge,
 * which scrolled the whole secrets list sideways.
 */
const PICKER_POSITION = 'absolute right-0 top-full z-50 mt-1 w-64 max-w-full';

const EntityPicker: React.FC<EntityPickerProps> = ({
  selected,
  allEntities,
  onToggle,
  onClose,
  triggerRef,
}) => {
  const [search, setSearch] = useState('');
  const popoverRef = useRef<HTMLDivElement>(null);

  // Dismiss on Escape (anywhere) or on a mousedown outside the popover/trigger.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose(true);
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      // Pointer dismissal: don't steal focus from wherever the user clicked.
      onClose(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [onClose, triggerRef]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return q ? allEntities.filter(e => e.name.toLowerCase().includes(q) || e.type.includes(q)) : allEntities;
  }, [allEntities, search]);

  // Group by type for readability
  const grouped = useMemo(() => {
    const map: Record<string, PickableEntity[]> = {};
    filtered.forEach(e => {
      if (!map[e.type]) map[e.type] = [];
      map[e.type].push(e);
    });
    return map;
  }, [filtered]);

  const typeOrder = ['npc', 'location', 'faction', 'plot', 'item'];
  const orderedTypes = typeOrder.filter(t => grouped[t]?.length);

  if (allEntities.length === 0) {
    return (
      <div ref={popoverRef} className={`${PICKER_POSITION} rounded-xl border border-white/10 bg-slate-900 p-3 text-xs italic text-slate-400 shadow-float`}>
        No entities in campaign yet.
        <button type="button" onClick={() => onClose(true)} className={`mt-2 block rounded not-italic font-medium text-amber-300 hover:text-amber-200 ${FOCUS_RING}`}>Close</button>
      </div>
    );
  }

  return (
    <div ref={popoverRef} className={`${PICKER_POSITION} flex max-h-72 flex-col overflow-hidden rounded-xl border border-white/10 bg-slate-900 shadow-float`}>
      {/* Search */}
      <div className="flex-shrink-0 border-b border-white/[0.06] p-2">
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search entities..."
          aria-label="Search entities"
          className={`${inputBaseClasses} w-full px-2.5 py-1.5 text-sm`}
          autoFocus
        />
      </div>

      {/* List */}
      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-1">
        {orderedTypes.length === 0 && (
          <p className="px-2 py-2 text-xs italic text-slate-400">No results.</p>
        )}
        {orderedTypes.map(type => {
          const config = getEntityTypeConfig(type);
          return (
            <div key={type} className="mb-1">
              <p className={twMerge('px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]', ENTITY_LABEL_CLASSES[type] ?? 'text-slate-400')}>
                {config?.label ?? type}
              </p>
              {grouped[type].map(entity => {
                const isLinked = selected.has(secretRef(entity));
                return (
                  <button
                    type="button"
                    key={secretRef(entity)}
                    onClick={() => onToggle(entity)}
                    aria-pressed={isLinked}
                    className={twMerge(
                      'flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm transition-colors md:min-h-8',
                      FOCUS_RING,
                      isLinked
                        ? 'bg-amber-400/[0.08] text-amber-100 hover:bg-amber-400/[0.12]'
                        : 'text-slate-300 hover:bg-white/[0.05] hover:text-slate-100'
                    )}
                  >
                    {isLinked
                      ? <Icons.Check className="w-3.5 h-3.5 flex-shrink-0 text-amber-300" aria-hidden="true" />
                      : <span className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                    }
                    <span className="truncate">{entity.name}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div className="flex flex-shrink-0 justify-end border-t border-white/[0.06] p-1.5">
        <Button variant="ghost" size="sm" onClick={() => onClose(true)}>
          Done
        </Button>
      </div>
    </div>
  );
};

/** A name is only presentation: records and choices always use the campaign PC's id. */
const characterName = (pc: PlayerCharacter): string => pc.characterSocial?.characterName || 'Unnamed character';

interface CharacterPickerProps {
  characters: readonly PlayerCharacter[];
  title: string;
  onPick: (id: string) => void;
  onClose: (restoreFocus: boolean) => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}

const CharacterPicker: React.FC<CharacterPickerProps> = ({ characters, title, onPick, onClose, triggerRef }) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const outside = (event: Event) => {
      if (event.target instanceof Node && !popoverRef.current?.contains(event.target) && !triggerRef.current?.contains(event.target)) onClose(false);
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [onClose, triggerRef]);
  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="One character learned this"
      className={`${PICKER_POSITION} rounded-xl border border-white/10 bg-slate-900 p-2 shadow-float`}
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onClose(true);
      }}
    >
      <p className="px-2 py-1 text-xs font-semibold text-slate-400">Who learned it alone?</p>
      <ul aria-label="Who learned it alone?" className="max-h-60 overflow-y-auto">
        {characters.map((pc, index) => (
          <li key={pc.id}>
            <Button
              variant="ghost"
              size="sm"
              className="min-h-10 w-full justify-start whitespace-normal text-left md:min-h-8"
              autoFocus={index === 0}
              aria-label={`${characterName(pc)} learned this alone: ${title}`}
              onClick={() => onPick(pc.id)}
            >
              {characterName(pc)}
            </Button>
          </li>
        ))}
      </ul>
      {characters.length === 0 && <p className="px-2 py-1 text-xs text-slate-400">Every character already has a record for this lead.</p>}
      <div className="mt-1 flex justify-end border-t border-white/[0.06] pt-1">
        <Button variant="ghost" size="sm" className="min-h-10 md:min-h-8" autoFocus={characters.length === 0} onClick={() => onClose(true)}>Close</Button>
      </div>
    </div>
  );
};

// --- Sub-components ---

interface SecretCardProps {
  secret: Secret;
  /** The party has learned it, by an entry in a session log. */
  learned: boolean;
  /** For a learned lead, where it was learned ("learned in Session 3"). */
  provenance?: string;
  heldBy: PartyKnowledge['heldBy'][string];
  characters: readonly PlayerCharacter[];
  activeSessionId?: string;
  allEntities: PickableEntity[];
  /** E1/E2 mystery edges: the leads a clue may support (`supportable`), for the "Supports revelation" picker. */
  revelations: Secret[];
  /** E1/E2: count of secrets whose `revealsSecretId` equals this card's id (self-reference excluded); 0 for a non-revelation. */
  inboundClueCount: number;
  /** "Party learned this" and "Take back" are offered (false on a world or a game copy). */
  canRecord: boolean;
  /** "Party learned this": records the lead in tonight's log, or the "Outside a session" log. */
  onRecord: (id: string, characterId?: string) => void;
  onTakeBack: (id: string, scope: 'party' | 'alone') => void;
  /** The session logs holding a "Party learned" entry for a lead, read when the GM unreveals it. */
  sessionsHolding: (id: string, scope: 'party' | 'alone') => UnrevealSession[];
  onDelete: (id: string) => void;
  onUpdateSecret: (id: string, updates: Partial<Secret>) => void;
  variant: SecretsTrackerVariant;
  /** Its words are being changed. The list holds this, so a filter does not hide a card with typing in it. */
  editing: boolean;
  onEditing: (id: string, editing: boolean) => void;
}

const isOfCategory = (secret: Secret, filter: CategoryFilter) => filter === 'all' || secret.category === filter;

/** Linked to someone or somewhere in the live scene (`hereNow`). With no such filter, every lead is. */
function isHereNow(secret: Secret, hereNow: ReadonlySet<string> | null, allEntities: Parameters<typeof resolveSecretLinks>[1]): boolean {
  return !hereNow || [...resolveSecretLinks(secret, allEntities).selected].some(id => hereNow.has(id));
}

/** Which leads are being changed. Keyed by campaign too: a branch holds the same ids. */
function useLeadsBeingEdited(campaignId: string) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const isEditing = useCallback((id: string) => open.has(`${campaignId}:${id}`), [open, campaignId]);
  const setEditing = useCallback((id: string, editing: boolean) => setOpen(prev => {
    const next = new Set(prev);
    if (editing) next.add(`${campaignId}:${id}`);
    else next.delete(`${campaignId}:${id}`);
    return next;
  }), [campaignId]);
  return { isEditing, setEditing };
}

const SecretCard: React.FC<SecretCardProps> = ({
  secret,
  learned,
  provenance,
  heldBy,
  characters,
  activeSessionId,
  allEntities,
  revelations,
  inboundClueCount,
  canRecord,
  onRecord,
  onTakeBack,
  sessionsHolding,
  onDelete,
  onUpdateSecret,
  variant,
  editing,
  onEditing,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [showCharacterPicker, setShowCharacterPicker] = useState(false);
  const editTriggerRef = useRef<HTMLButtonElement>(null);
  const linkTriggerRef = useRef<HTMLButtonElement>(null);
  const characterTriggerRef = useRef<HTMLButtonElement>(null);
  const { confirm } = useConfirmDialog();
  const isPage = variant === 'page';
  const availableCharacters = characters.filter(pc => !heldBy.some(holder => holder.characterId === pc.id));
  const heldLine = heldBy.map(holder => {
    const pc = characters.find(candidate => candidate.id === holder.characterId);
    return `by ${pc ? characterName(pc) : 'Unnamed character'} ${holder.where}`;
  }).join('; ');
  const closeCharacterPicker = useCallback((restoreFocus: boolean) => {
    setShowCharacterPicker(false);
    if (restoreFocus) characterTriggerRef.current?.focus();
  }, []);

  const closeEdit = () => {
    onEditing(secret.id, false);
    // The button is disabled while the form is open, so it takes focus once it is back.
    requestAnimationFrame(() => editTriggerRef.current?.focus());
  };

  const leadTitle = resolveLeadTitle(secret);
  const { selected, ambiguous } = useMemo(() => resolveSecretLinks(secret, allEntities), [secret, allEntities]);
  const linkedEntities = allEntities.filter(entity => selected.has(secretRef(entity)));

  const handleRevealsSecretChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const value = e.target.value;
    // The key must be PRESENT even when clearing — updateSecret is an
    // Object.assign, and an omitted key clears nothing.
    onUpdateSecret(secret.id, { revealsSecretId: value === '' ? undefined : value });
  };

  /** How many clues a vital answer should have: the Three-Clue Rule unless the GM set another number. */
  const cluesNeeded = secret.cluesNeeded ?? 3;

  const handleCluesNeededChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const n = Number(e.target.value);
    if (e.target.value === '') onUpdateSecret(secret.id, { cluesNeeded: undefined });
    else if (Number.isInteger(n) && n >= 1) onUpdateSecret(secret.id, { cluesNeeded: n });
  };

  const handleVitalToggle = () => {
    onUpdateSecret(secret.id, { isVital: !secret.isVital });
  };

  // "Take back": when a session log holds an entry for the lead, a dialog first names each such session
  // and what happens to its entry; Cancel changes nothing. Nothing is lost (an AI game's entry
  // stays, marked taken back), so it is not a danger action.
  const handleTakeBack = async () => {
    const scope = learned ? 'party' : 'alone';
    const sessions = sessionsHolding(secret.id, scope);
    if (sessions.length === 0) {
      onTakeBack(secret.id, scope);
      return;
    }
    const ok = await confirm(
      scope === 'party' ? TAKE_BACK_TITLE : TAKE_BACK_ALONE_TITLE,
      scope === 'party'
        ? `The party will no longer count as having learned "${leadTitle}". These session logs say they learned it:`
        : `Take back all characters’ individual learning records for "${leadTitle}". These session logs hold them:`,
      { confirmLabel: TAKE_BACK_CONFIRM, cancelLabel: 'Cancel', details: unrevealSessionLines(sessions) }
    );
    if (ok) onTakeBack(secret.id, scope);
  };

  const handleDeleteClick = async () => {
    const ok = await confirm(
      'Delete secret?',
      'Delete this secret? This cannot be undone.',
      { variant: 'danger', confirmLabel: 'Delete', cancelLabel: 'Cancel' }
    );
    if (ok) onDelete(secret.id);
  };

  // Closing the card would throw away the words in an open edit: Save or Cancel ends it.
  const toggleDetails = () => setExpanded(prev => editing || !prev);

  const handlePickerToggle = (entity: PickableEntity) => {
    onUpdateSecret(secret.id, toggleSecretLink(secret, entity, selected.has(secretRef(entity))));
  };

  const closePicker = useCallback((restoreFocus: boolean = true) => {
    setShowPicker(false);
    // Only steal focus back to the trigger for keyboard dismissal (Escape /
    // Done); a pointer dismissal (e.g. mousedown on a different card) must
    // not yank focus away from wherever the user just clicked.
    if (restoreFocus) linkTriggerRef.current?.focus();
  }, []);

  return (
    <article
      className={twMerge(
        'surface-card rounded-xl',
        isPage ? 'px-4 py-3.5' : 'px-3 py-3',
        learned && 'border-dashed bg-transparent shadow-none'
      )}
    >
      {/* Header row: category + inbound clues on the left, actions on the right.
          The title gets the full width on the line below, so it never squeezes
          into a sliver between the badge and the buttons on a phone. */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 pt-1.5 md:pt-1">
          <CategoryChip category={secret.category} />
          <VisibilityScopeBadge learned={learned} heldByCount={heldBy.length} />

          {/* E1/E2 inbound-clue badge — every revelation card, readable
              without expanding anything. "Inbound" = any secret whose
              revealsSecretId equals this card's id, whatever its own
              category; a self-reference never counts (computed by the
              parent's inboundClueCount). */}
          {secret.category === 'revelation' && (
            <span
              aria-label={`${inboundClueCount} of ${cluesNeeded} clues`}
              className="flex-shrink-0 rounded-full border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[10px] tabular-nums text-slate-300"
            >
              {inboundClueCount}/{cluesNeeded} clues
            </span>
          )}
        </div>

        {/* Actions */}
        <div className="-mr-1 -mt-0.5 flex flex-shrink-0 items-center">
          {/* Expand/collapse */}
          <button
            type="button"
            onClick={toggleDetails}
            disabled={editing}
            className={twMerge(ICON_BUTTON, !isPage && PANEL_COMPACT_ICON, 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-100')}
            title={expanded ? 'Collapse' : 'Expand'}
            aria-label={expanded ? 'Collapse details' : 'Expand details'}
            aria-expanded={expanded}
          >
            {expanded
              ? <Icons.ChevronUp className="w-4 h-4" aria-hidden="true" />
              : <Icons.ChevronDown className="w-4 h-4" aria-hidden="true" />
            }
          </button>

          <Button
            ref={editTriggerRef}
            variant="icon"
            onClick={() => { setExpanded(true); onEditing(secret.id, true); }}
            disabled={editing}
            className={twMerge('h-10 w-10 p-0 text-slate-400 hover:bg-white/[0.06] hover:text-slate-100 md:h-8 md:w-8', !isPage && PANEL_COMPACT_ICON)}
            title="Edit"
            aria-label={`Edit ${leadTitle}`}
          >
            <Icons.Edit className="w-4 h-4" />
          </Button>

          {/* Delete — uses ConfirmDialog instead of timed double-click */}
          <Button
            variant="icon"
            onClick={handleDeleteClick}
            className={twMerge('h-10 w-10 p-0 text-slate-400 hover:bg-red-500/10 hover:text-red-300 md:h-8 md:w-8', !isPage && PANEL_COMPACT_ICON)}
            title="Delete"
            aria-label="Delete secret"
          >
            <Icons.Trash className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Title */}
      <button
        type="button"
        onClick={toggleDetails}
        aria-expanded={expanded}
        className={twMerge(
          'mt-1 block w-full rounded-md text-left font-serif font-semibold leading-snug text-slate-100 transition-colors hover:text-slate-50',
          FOCUS_RING,
          isPage ? 'text-base' : 'text-[15px]'
        )}
      >
        {leadTitle}
      </button>

      {/* Learning stays on its own row so Quick Tools keeps the title readable. The party's
          record takes precedence; otherwise individual holders retain their own provenance.
          Counts and Hide learned still concern the party. Read-only cards show the record
          without recording actions. */}
      {learned ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-slate-400" data-learned-state>
            <Icons.CheckCircle className="h-3.5 w-3.5 flex-shrink-0 text-amber-300" aria-hidden="true" />
            <span>{learnedStateLine(provenance)}</span>
          </span>
          {canRecord && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleTakeBack}
              aria-label={`${TAKE_BACK_LABEL}: ${leadTitle}`}
              className="min-h-10 md:min-h-8"
            >
              {TAKE_BACK_LABEL}
            </Button>
          )}
        </div>
      ) : (
        <div className="relative mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          {heldBy.length > 0 && (
            <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-slate-400" data-learned-state>
              <Icons.PlayerCharacters className="h-3.5 w-3.5 flex-shrink-0 text-amber-300" aria-hidden="true" />
              <span>{`Learned ${heldLine}`}</span>
            </span>
          )}
          {canRecord && (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onRecord(secret.id)}
                aria-label={`${PARTY_LEARNED_LABEL}: ${leadTitle}`}
                title={activeSessionId ? RECORD_IN_TONIGHT_TITLE : RECORD_OUTSIDE_TITLE}
                className="-ml-2 min-h-10 md:min-h-8"
              >
                <Icons.Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {PARTY_LEARNED_LABEL}
              </Button>
              {characters.length > 0 && (
                <Button
                  ref={characterTriggerRef}
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowCharacterPicker(open => !open)}
                  onKeyDown={event => {
                    if (event.key !== 'Escape' || !showCharacterPicker) return;
                    event.preventDefault();
                    event.stopPropagation();
                    closeCharacterPicker(true);
                  }}
                  aria-label={`Only one character learned this: ${leadTitle}`}
                  aria-haspopup="dialog"
                  aria-expanded={showCharacterPicker}
                  title={activeSessionId ? RECORD_IN_TONIGHT_TITLE : RECORD_OUTSIDE_TITLE}
                  className="min-h-10 md:min-h-8"
                >
                  {ONE_CHARACTER_LABEL}
                </Button>
              )}
              {heldBy.length > 0 && (
                <Button variant="ghost" size="sm" onClick={handleTakeBack} aria-label={`${TAKE_BACK_LABEL}: ${leadTitle}`} className="min-h-10 md:min-h-8">
                  {TAKE_BACK_LABEL}
                </Button>
              )}
              {showCharacterPicker && (
                <CharacterPicker
                  characters={availableCharacters}
                  title={leadTitle}
                  triggerRef={characterTriggerRef}
                  onClose={closeCharacterPicker}
                  onPick={id => { onRecord(secret.id, id); closeCharacterPicker(true); }}
                />
              )}
            </>
          )}
        </div>
      )}

      {/* Linked entity chips — read-only while collapsed; once expanded they
          live (removable) in the Linked Entities section instead, never twice. */}
      {!expanded && linkedEntities.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {linkedEntities.map(entity => (
            <EntityChip key={secretRef(entity)} entity={entity} />
          ))}
        </div>
      )}

      {ambiguous.map(({ id, choices }) => (
        <ResolveLink key={id} id={id} choices={choices} onChoose={handlePickerToggle}
          onRemove={() => onUpdateSecret(secret.id, { linkedEntityIds: secret.linkedEntityIds.filter(link => link !== id) })}
        />
      ))}

      {/* Expanded content */}
      {expanded && (
        <div className="mt-3 space-y-3">
          <LeadWords
            secret={secret}
            title={leadTitle}
            editing={editing}
            onSave={updates => onUpdateSecret(secret.id, updates)}
            onClose={closeEdit}
          />

          {/* Entity link section — the row is the picker's positioning box. */}
          <div className="border-t border-white/[0.06] pt-2">
            <div className="relative mb-1.5 flex items-center justify-between gap-2">
              <p className={SECTION_LABEL}>Linked Entities</p>
              <button
                type="button"
                ref={linkTriggerRef}
                onClick={() => setShowPicker(prev => !prev)}
                aria-expanded={showPicker}
                className={twMerge(TOGGLE_BASE, 'text-amber-300 hover:bg-white/[0.05] hover:text-amber-200')}
              >
                <Icons.Link className="w-3.5 h-3.5" aria-hidden="true" />
                {allEntities.length > 0 ? 'Link entity' : 'No entities'}
              </button>
              {showPicker && allEntities.length > 0 && (
                <EntityPicker
                  selected={selected}
                  allEntities={allEntities}
                  onToggle={handlePickerToggle}
                  onClose={closePicker}
                  triggerRef={linkTriggerRef}
                />
              )}
            </div>

            {linkedEntities.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {linkedEntities.map(entity => (
                  <EntityChip
                    key={secretRef(entity)}
                    entity={entity}
                    onRemove={handlePickerToggle}
                  />
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic">
                Use "Link entity" to connect this lead to NPCs, locations, factions, plots or items.
              </p>
            )}
          </div>

          <SupportsRevelation secret={secret} choices={revelations} onChange={handleRevealsSecretChange} />

          {/* A vital answer and how many clues it needs. */}
          {secret.category === 'revelation' && (
            <div className="flex flex-wrap items-center gap-3 border-t border-white/[0.06] pt-3">
              <button
                type="button"
                onClick={handleVitalToggle}
                aria-pressed={!!secret.isVital}
                className={twMerge(CHIP_BASE, secret.isVital ? CHIP_SELECTED : CHIP_IDLE)}
                title={VITAL_TITLE}
              >
                <Icons.Sparkles className={twMerge('w-3.5 h-3.5', secret.isVital ? 'text-amber-300' : 'text-slate-400')} aria-hidden="true" />
                Vital
              </button>
              {secret.isVital && (
                <label className="flex items-center gap-1.5 text-xs text-slate-400">
                  Clues needed
                  <input
                    type="number"
                    min={1}
                    value={cluesNeeded}
                    onChange={handleCluesNeededChange}
                    className={twMerge(inputBaseClasses, 'w-16 px-2 py-1 text-xs')}
                  />
                </label>
              )}
            </div>
          )}
        </div>
      )}

      {/* Collapsed content preview */}
      {!expanded && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className={twMerge(
            'mt-1.5 block w-full rounded-md text-left text-sm leading-relaxed text-slate-400 line-clamp-2 transition-colors hover:text-slate-300',
            FOCUS_RING
          )}
        >
          {secret.content}
        </button>
      )}
    </article>
  );
};

// --- Add Form ---

function ResolveLink({ id, choices, onChoose, onRemove }: {
  id: string;
  choices: PickableEntity[];
  onChoose: (entity: PickableEntity) => void;
  onRemove: () => void;
}) {
  return (
    <div className="mt-2 space-y-1 text-xs text-amber-200">
      <p className="break-words">Check the link for “{id}”. Choose the record this lead names.</p>
      <div className="flex flex-wrap gap-1">
        {choices.map(entity => (
          <Button key={secretRef(entity)} size="sm" variant="secondary" onClick={() => onChoose(entity)}>
            {entity.name} ({entity.type === 'npc' ? 'NPC' : entity.type})
          </Button>
        ))}
        <Button size="sm" variant="ghost" onClick={onRemove}>Remove link</Button>
      </div>
    </div>
  );
}

/** Revelations, and any lead another still points to after a change of category. */
function supportable(secrets: Secret[]): Secret[] {
  const pointedTo = new Set(secrets.map(s => s.revealsSecretId));
  return secrets.filter(s => s.category === 'revelation' || pointedTo.has(s.id));
}

/** E1 mystery edge: what a clue supports. A lead that is no longer a clue shows a link it still holds, to clear it. */
function SupportsRevelation({ secret, choices, onChange }: {
  secret: Secret;
  choices: Secret[];
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
}) {
  if (secret.category !== 'clue' && !secret.revealsSecretId) return null;
  const options = choices.filter(choice => choice.category === 'revelation' || choice.id === secret.revealsSecretId);
  return (
    <div className="border-t border-white/[0.06] pt-3">
      <p className={`${SECTION_LABEL} mb-1.5`}>Supports Revelation</p>
      {options.length > 0 ? (
        <select
          aria-label="Supports revelation"
          value={secret.revealsSecretId ?? ''}
          onChange={onChange}
          className={`${inputBaseClasses} min-h-10 w-full px-2.5 py-1.5 text-sm md:min-h-0`}
        >
          <option value="">— none —</option>
          {options.map(r => (
            <option key={r.id} value={r.id}>{r.title}</option>
          ))}
        </select>
      ) : (
        <p className="text-xs text-slate-400 italic">
          No revelations yet. Create one to link this clue to.
        </p>
      )}
    </div>
  );
}

type LeadText = { title: string; content: string; category: SecretCategory; notes: string };

const canKeepLead = (text: LeadText): boolean => !!text.title.trim() && !!text.content.trim();

/** The words to save. `notes` stays present when cleared: `updateSecret` assigns, and a missing key clears nothing. */
const leadToKeep = (text: LeadText) => ({
  title: text.title.trim(),
  content: text.content.trim(),
  category: text.category,
  notes: text.notes.trim() || undefined,
});

/** A lead's own words: the same four fields to write a new one or change one already made. */
function LeadFields({ value, onChange }: { value: LeadText; onChange: (value: LeadText) => void }) {
  const fieldClass = `${inputBaseClasses} w-full px-3 py-2 text-sm`;
  return (
    <>
      <input
        type="text"
        value={value.title}
        onChange={e => onChange({ ...value, title: e.target.value })}
        placeholder="Title..."
        aria-label="Title"
        className={fieldClass}
        autoFocus
      />

      <textarea
        value={value.content}
        onChange={e => onChange({ ...value, content: e.target.value })}
        placeholder="The actual secret, clue, or revelation..."
        aria-label="Content"
        rows={3}
        className={twMerge(fieldClass, 'resize-y')}
      />

      <select
        value={value.category}
        onChange={e => onChange({ ...value, category: e.target.value as SecretCategory })}
        aria-label="Category"
        className={fieldClass}
      >
        <option value="secret">Secret</option>
        <option value="clue">Clue</option>
        <option value="revelation">Revelation</option>
        <option value="rumor">Rumor</option>
      </select>

      <textarea
        value={value.notes}
        onChange={e => onChange({ ...value, notes: e.target.value })}
        placeholder="DM notes (optional)..."
        aria-label="DM notes"
        rows={2}
        className={twMerge(fieldClass, 'resize-y')}
      />
    </>
  );
}

/** What an edit changed. The lead may have changed elsewhere meanwhile, so an untouched field is left out. */
function leadEdits(before: LeadText, after: LeadText): Partial<Secret> {
  const old = leadToKeep(before);
  return Object.fromEntries(Object.entries(leadToKeep(after)).filter(([field, words]) => words !== old[field as keyof typeof old]));
}

function EditLead({ secret, title, onSave, onCancel }: {
  secret: Secret;
  title: string;
  onSave: (updates: Partial<Secret>) => void;
  onCancel: () => void;
}) {
  const [before] = useState<LeadText>({
    title, content: secret.content ?? '', category: secret.category ?? 'secret', notes: secret.notes ?? '',
  });
  const [text, setText] = useState(before);
  return (
    <div
      role="group"
      aria-label={`Edit ${title}`}
      className="space-y-2.5"
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
    >
      <LeadFields value={text} onChange={setText} />
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => onSave(leadEdits(before, text))} disabled={!canKeepLead(text)} className="min-h-10">
          Save
        </Button>
        <Button variant="secondary" onClick={onCancel} className="min-h-10">Cancel</Button>
      </div>
    </div>
  );
}

/** The lead's words on its open card: to read or, under the pencil, to change. */
function LeadWords({ secret, title, editing, onSave, onClose }: {
  secret: Secret;
  title: string;
  editing: boolean;
  onSave: (updates: Partial<Secret>) => void;
  onClose: () => void;
}) {
  if (editing) {
    const save = (updates: Partial<Secret>) => {
      if (Object.keys(updates).length > 0) onSave(updates);
      onClose();
    };
    return <EditLead secret={secret} title={title} onSave={save} onCancel={onClose} />;
  }
  return (
    <>
      <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
        {secret.content}
      </p>
      {secret.notes && (
        <div className="border-t border-white/[0.06] pt-3">
          <p className={`${SECTION_LABEL} mb-1`}>DM Notes</p>
          <p className="text-sm text-slate-400 italic leading-relaxed whitespace-pre-wrap">
            {secret.notes}
          </p>
        </div>
      )}
    </>
  );
}

interface AddSecretFormProps {
  campaign: Campaign;
  onAdd: (data: Omit<Secret, 'id' | 'createdAt'>) => void;
  onCancel: () => void;
  variant: SecretsTrackerVariant;
}

const AddSecretForm: React.FC<AddSecretFormProps> = ({ campaign, onAdd, onCancel, variant }) => {
  const [text, setText] = useState<LeadText>({ title: '', content: '', category: 'secret', notes: '' });
  const [linkedEntityRefs, setLinkedEntityRefs] = useState<string[]>([]);
  const selected = new Set(linkedEntityRefs);
  const [showPicker, setShowPicker] = useState(false);
  const linkTriggerRef = useRef<HTMLButtonElement>(null);
  const isPage = variant === 'page';

  const allEntities = useMemo(() => secretTargets(campaign), [campaign]);

  const handleSubmit = () => {
    if (!canKeepLead(text)) return;
    onAdd({
      ...leadToKeep(text),
      linkedEntityIds: [...new Set(linkedEntityRefs.map(secretLinkId))],
      ...(linkedEntityRefs.length ? { linkedEntityRefs } : {}),
    });
  };

  const toggleEntity = (entity: PickableEntity) => {
    const ref = secretRef(entity);
    setLinkedEntityRefs(prev => prev.includes(ref) ? prev.filter(x => x !== ref) : [...prev, ref]);
  };

  const closePicker = useCallback((restoreFocus: boolean = true) => {
    setShowPicker(false);
    // Only steal focus back to the trigger for keyboard dismissal (Escape /
    // Done); a pointer dismissal must not yank focus away from the click.
    if (restoreFocus) linkTriggerRef.current?.focus();
  }, []);

  const linkedEntities = allEntities.filter(entity => selected.has(secretRef(entity)));

  return (
    <div
      className={twMerge(
        'space-y-2.5',
        isPage
          ? 'rounded-2xl border border-white/[0.08] bg-slate-900/60 p-4 shadow-card sm:p-5'
          : 'rounded-xl border border-white/[0.08] bg-white/[0.03] p-3'
      )}
    >
      <p className={SECTION_LABEL}>New Entry</p>

      <LeadFields value={text} onChange={setText} />

      {/* Entity linking in add form — the row is the picker's positioning box. */}
      {allEntities.length > 0 && (
        <div>
          <div className="relative mb-1 flex items-center justify-between gap-2">
            <p className={SECTION_LABEL}>Link Entities (optional)</p>
            <button
              type="button"
              ref={linkTriggerRef}
              onClick={() => setShowPicker(prev => !prev)}
              aria-expanded={showPicker}
              className={twMerge(TOGGLE_BASE, 'text-amber-300 hover:bg-white/[0.05] hover:text-amber-200')}
            >
              <Icons.Link className="w-3.5 h-3.5" aria-hidden="true" />
              Link entities
            </button>
            {showPicker && (
              <EntityPicker
                selected={selected}
                allEntities={allEntities}
                onToggle={toggleEntity}
                onClose={closePicker}
                triggerRef={linkTriggerRef}
              />
            )}
          </div>
          {linkedEntities.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {linkedEntities.map(entity => (
                <EntityChip
                  key={secretRef(entity)}
                  entity={entity}
                  onRemove={toggleEntity}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-0.5">
        <Button
          variant="primary"
          onClick={handleSubmit}
          disabled={!canKeepLead(text)}
          className={isPage ? 'min-h-10' : 'min-h-10 flex-1'}
        >
          <Icons.Plus className="w-4 h-4 mr-1.5" />
          Add
        </Button>
        <Button
          variant="secondary"
          onClick={onCancel}
          className="min-h-10"
        >
          Cancel
        </Button>
      </div>
    </div>
  );
};

// --- R2: "Generate ten, keep what you like" -------------------------------

/** Generate ten's request: prepared facts, clues, answers and rumours, no holdback. */
export const GENERATE_TEN_PROMPT = 'Propose about ten facts, clues, answers and rumours the party might come across in play.';

/**
 * R2 (lazy-dm-lens.md) — one model call proposes roughly ten secrets/clues;
 * the GM keeps what they like at no cost to discarding the rest. Widens the
 * shipped `QuickNpcGenerator` generate/preview/keep-discard idiom from one
 * card to a checkable batch. Always creates via `campaignService.createSecret`
 * — nothing is persisted for an unchecked or discarded draft.
 *
 * The state lives here so the trigger and the preview can sit in different
 * places: the page puts the button in its toolbar, the panel in its header,
 * and both show the preview in the flow of the list.
 */
function useGenerateTen(campaign: Campaign, isMockMode: boolean) {
  const request = useAiRequest<SecretDraft[]>();
  const [emptyError, setEmptyError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<SecretDraft[] | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());

  const runRequest = request.run;
  const cancelRequest = request.cancel;

  const generate = useCallback(async () => {
    setEmptyError(null);
    const campaignContext = buildCampaignContext({ variant: 'generation', campaign });
    const outcome = await runRequest((signal) =>
      generateSecretBatch(GENERATE_TEN_PROMPT, isMockMode, campaignContext, signal),
    );
    if (outcome.status === 'cancelled') return;
    if (outcome.status === 'error') {
      setDrafts(null);
      return;
    }
    if (outcome.data.length === 0) {
      setDrafts(null);
      setEmptyError('Nothing came back — try again, or add entries by hand.');
    } else {
      setDrafts(outcome.data);
      setChecked(new Set(outcome.data.map((_, i) => i)));
    }
  }, [campaign, isMockMode, runRequest]);

  const toggle = useCallback((index: number) => {
    setChecked(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index); else next.add(index);
      return next;
    });
  }, []);

  const keep = useCallback(() => {
    if (!drafts) return;
    drafts.forEach((draft, i) => {
      if (!checked.has(i)) return;
      campaignService.createSecret({
        title: draft.title,
        content: draft.content,
        category: draft.category,
        ...(draft.notes ? { notes: draft.notes } : {}),
      });
    });
    // One-shot: dismiss immediately so the same batch cannot be kept twice.
    setDrafts(null);
    setChecked(new Set());
  }, [drafts, checked]);

  // Lets go of the batch on screen only: a newer one still being written has its own Cancel.
  const discard = useCallback(() => {
    setDrafts(null);
    setChecked(new Set());
    setEmptyError(null);
  }, []);

  const error = emptyError ?? (request.error instanceof Error
    ? request.error.message
    : request.error
      ? 'Generation failed.'
      : null);

  // Anything of its own to show (an error, or a non-empty preview) — the
  // tracker uses this to suppress the "No leads yet." roster empty state so
  // the two don't stack into a confusing double message.
  const active = error !== null || (drafts !== null && drafts.length > 0);

  return { generating: request.isLoading, error, drafts, checked, generate, cancel: cancelRequest, toggle, keep, discard, active };
}

type GenerateTenState = ReturnType<typeof useGenerateTen>;

const GenerateTenButton: React.FC<{ state: GenerateTenState; className?: string }> = ({ state, className }) => (
  <span className={twMerge('inline-flex items-center gap-1.5', className)}>
    <Button
      variant="secondary"
      size="sm"
      onClick={state.generate}
      disabled={state.generating}
      className={twMerge('min-h-10 md:min-h-8', className ? 'flex-1' : undefined)}
    >
      {state.generating ? (
        <Icons.Loader className="w-4 h-4 animate-spin mr-1.5" />
      ) : (
        <Icons.Sparkles className="w-4 h-4 mr-1.5" />
      )}
      Generate ten
    </Button>
    {state.generating && (
      <Button variant="ghost" size="sm" onClick={state.cancel} className="min-h-10 md:min-h-8 flex-shrink-0">
        Cancel
      </Button>
    )}
  </span>
);

const GenerateTenPreview: React.FC<{ state: GenerateTenState; variant: SecretsTrackerVariant }> = ({ state, variant }) => {
  const { error, drafts, checked, toggle, keep, discard } = state;
  const isPage = variant === 'page';
  if (!error && !(drafts && drafts.length > 0)) return null;

  return (
    <div
      className={twMerge(
        'space-y-2',
        isPage && drafts && drafts.length > 0 && 'rounded-2xl border border-white/[0.08] bg-slate-900/50 p-4 shadow-card sm:p-5'
      )}
    >
      {error && (
        <p className="text-xs text-red-300">{error}</p>
      )}

      {drafts && drafts.length > 0 && (
        <>
          <p className="text-sm text-slate-300">
            <span className="font-serif font-semibold text-slate-100">A batch to choose from.</span>{' '}
            <span className="text-slate-400">Untick what you don't want, then keep the rest.</span>
          </p>
          <div className="space-y-1.5">
            {drafts.map((draft, i) => {
              const config = categoryConfig(draft.category);
              return (
                <label
                  key={`${draft.title}-${i}`}
                  className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 transition-colors hover:border-white/[0.12]"
                >
                  <input
                    type="checkbox"
                    checked={checked.has(i)}
                    onChange={() => toggle(i)}
                    aria-label={draft.title}
                    className="mt-1 h-4 w-4 flex-shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-300">
                        <span className={twMerge('h-1.5 w-1.5 rounded-full', config.dot)} aria-hidden="true" />
                        {config.label}
                      </span>
                      <span className="font-serif text-sm font-semibold text-slate-100">{draft.title}</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">{draft.content}</p>
                    {draft.notes && (
                      <p className="text-[11px] text-slate-500 italic mt-0.5">{draft.notes}</p>
                    )}
                  </div>
                </label>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              variant="primary"
              size="sm"
              onClick={keep}
              disabled={checked.size === 0}
              className={twMerge('min-h-10 md:min-h-8', !isPage && 'flex-1')}
            >
              Keep {checked.size}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={discard}
              className="min-h-10 md:min-h-8"
            >
              Discard
            </Button>
          </div>
        </>
      )}
    </div>
  );
};

// --- Main Component ---

export const SecretsTracker: React.FC<SecretsTrackerProps> = ({
  campaign,
  activeSessionId,
  isMockMode = false,
  variant = 'panel',
  canRecord = true,
}) => {
  const isPage = variant === 'page';
  // The app always has a toast provider; a tracker rendered alone (a test) shows none.
  const toast = useOptionalToast();
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [showLearned, setShowLearned] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  // R4: "here now" filter — defaults off, and only ever means anything when a
  // scene is actually live (see `activeScene` below).
  const [hereNowOnly, setHereNowOnly] = useState(false);
  // R2: "Generate ten" — its error / preview suppress the roster's empty state.
  const generateTen = useGenerateTen(campaign, isMockMode);
  const { isEditing, setEditing } = useLeadsBeingEdited(campaign.id);

  const secrets = campaign.secrets || [];

  const allEntities = useMemo(() => secretTargets(campaign), [campaign]);

  // The live scene, resolved across every adventure. `undefined` means the
  // "here now" control is absent, not merely inactive.
  const activeScene = useMemo(() => findActiveScene(campaign), [campaign]);

  // A pressed filter must not silently survive into a *different* scene going
  // live later — reset it whenever the live scene's identity changes.
  const activeSceneId = activeScene?.id;
  React.useEffect(() => {
    setHereNowOnly(false);
  }, [activeSceneId]);

  // The set of entity ids "in the room": the scene's NPCs plus its location.
  const hereNowIds = useMemo(() => {
    if (!activeScene) return null;
    // Bare matches keep old scenes with missing records usable. A typed link
    // only matches the corresponding kind, even when two records share an id.
    const ids = new Set<string>(activeScene.npcIds ?? []);
    for (const id of activeScene.npcIds ?? []) ids.add(secretRef({ type: 'npc', id }));
    if (activeScene.locationId) {
      ids.add(activeScene.locationId);
      ids.add(secretRef({ type: 'location', id: activeScene.locationId }));
    }
    return ids;
  }, [activeScene]);

  // What the party has learned, read once from the session logs. The filter, the counts and
  // every card's state and words come from it, as every other reader's do.
  const knowledge = useMemo(() => readPartyKnowledge(campaign), [campaign]);
  const learnedIds = knowledge.learned;

  const filteredSecrets = useMemo(() => {
    const hereNow = hereNowOnly ? hereNowIds : null;
    return secrets.filter(s => isEditing(s.id)
      || ((showLearned || !learnedIds.has(s.id)) && isOfCategory(s, categoryFilter) && isHereNow(s, hereNow, allEntities)));
  }, [secrets, isEditing, showLearned, learnedIds, categoryFilter, hereNowOnly, hereNowIds, allEntities]);

  const counts = useMemo(() => {
    const revealed = secrets.filter(s => learnedIds.has(s.id)).length;
    return { total: secrets.length, hidden: secrets.length - revealed, revealed };
  }, [secrets, learnedIds]);

  // E1/E2 mystery edges — the revelation roster for the "Supports revelation"
  // picker, and each revelation's inbound-clue count for its badge. Shared
  // single definition (same as continuityChecker/backlinkUtils): any secret
  // whose revealsSecretId points at S, whatever its own category; a
  // self-reference never counts.
  const revelations = useMemo(() => supportable(secrets), [secrets]);

  const inboundClueCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of secrets) {
      if (s.revealsSecretId && s.revealsSecretId !== s.id) {
        map.set(s.revealsSecretId, (map.get(s.revealsSecretId) ?? 0) + 1);
      }
    }
    return map;
  }, [secrets]);

  const handleUpdateSecret = useCallback((id: string, updates: Partial<Secret>) => {
    campaignService.updateSecret(id, updates);
  }, []);

  const handleAdd = useCallback((data: Omit<Secret, 'id' | 'createdAt'>) => {
    campaignService.createSecret(data);
    setShowAddForm(false);
  }, []);

  // "Party learned this": writes the record, never the mark, into
  // tonight's log, or the one "Outside a session" log when no session is live. A `false` answer
  // (a hand-edited log whose entries aren't a list) wrote nothing, and the GM is told so.
  const handleRecord = useCallback((id: string, characterId?: string) => {
    const recorded = campaignService.inDocument(campaign.id, () => characterId === undefined
      ? campaignService.recordPartyLearned(id, activeSessionId)
      : campaignService.recordPartyLearned(id, activeSessionId, characterId));
    if (!recorded) toast?.addToast(RECORD_REFUSED_TOAST, 'error');
  }, [campaign.id, activeSessionId, toast]);

  // Take back only the selected scope. The card asks first
  // when session entries are affected; a refused transaction leaves the record untouched.
  const handleTakeBack = useCallback((id: string, scope: 'party' | 'alone') => {
    const corrected = campaignService.inDocument(campaign.id, () => scope === 'party'
      ? campaignService.takeBackDiscovery(id)
      : campaignService.takeBackDiscovery(id, scope));
    if (!corrected) toast?.addToast(TAKE_BACK_REFUSED_TOAST, 'error');
  }, [campaign.id, toast]);

  const sessionLogs = campaign.sessionLogs;
  const sessionsHolding = useCallback((id: string, scope: 'party' | 'alone') => sessionsHoldingLead(sessionLogs, id, scope), [sessionLogs]);

  const handleDelete = useCallback((id: string) => {
    campaignService.deleteSecret(id);
    // Restored later, it opens to read.
    setEditing(id, false);
  }, [setEditing]);

  const clearFilters = () => {
    setCategoryFilter('all');
    setShowLearned(true);
    setHereNowOnly(false);
  };

  // --- Shared pieces -------------------------------------------------------

  const countsLabel = counts.total > 0 ? `${counts.hidden} not yet learned · ${counts.revealed} learned` : null;

  // Loose buttons (no wrapper) so the panel can flow them in one row group
  // with the category chips; the page wraps them in their own cluster.
  const toggleButtons = (
    <>
      <button
        type="button"
        onClick={() => setShowLearned(prev => !prev)}
        className={twMerge(TOGGLE_BASE, TOGGLE_IDLE, !isPage && PANEL_COMPACT_TOGGLE)}
      >
        {showLearned
          ? <Icons.Eye className="w-3.5 h-3.5" aria-hidden="true" />
          : <Icons.EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
        }
        {showLearned ? 'Hide learned' : 'Show learned'}
      </button>

      {/* Only rendered while a scene is actually live — absent, not
          disabled, otherwise. Label is constant; state rides aria-pressed. */}
      {activeScene && (
        <button
          type="button"
          onClick={() => setHereNowOnly(prev => !prev)}
          aria-pressed={hereNowOnly}
          className={twMerge(TOGGLE_BASE, hereNowOnly ? TOGGLE_ON : TOGGLE_IDLE, !isPage && PANEL_COMPACT_TOGGLE)}
          title="Show only leads linked to the active scene's NPCs or location"
        >
          <Icons.MapPin className="w-3.5 h-3.5" aria-hidden="true" />
          Here now
        </button>
      )}
    </>
  );

  const categoryChipButtons = (
    <>
      {CATEGORY_FILTERS.map(f => {
        const selected = categoryFilter === f.value;
        return (
          <button
            type="button"
            key={f.value}
            onClick={() => setCategoryFilter(f.value)}
            aria-pressed={selected}
            className={twMerge(CHIP_BASE, selected ? CHIP_SELECTED : CHIP_IDLE, !isPage && PANEL_COMPACT_CHIP)}
          >
            {f.value !== 'all' && (
              <span className={twMerge('h-1.5 w-1.5 rounded-full', CATEGORY_CONFIG[f.value].dot)} aria-hidden="true" />
            )}
            {f.label}
          </button>
        );
      })}
    </>
  );

  const emptyState = filteredSecrets.length === 0 && !showAddForm && !generateTen.active && (
    <div className="flex flex-col items-center justify-center py-8 text-center">
      <Icons.Lock className="w-8 h-8 text-slate-700 mb-2" aria-hidden="true" />
      {secrets.length === 0 ? (
        <>
          <p className="text-sm text-slate-300">No leads yet.</p>
          <p className="text-xs text-slate-400 mt-1 italic max-w-[240px]">
            Every great campaign has hidden truths.
          </p>
          <button
            type="button"
            onClick={() => setShowAddForm(true)}
            className={twMerge(TOGGLE_BASE, 'mt-2 text-amber-300 hover:bg-white/[0.05] hover:text-amber-200')}
          >
            Add the first one
          </button>
        </>
      ) : (
        <>
          <p className="text-sm italic text-slate-400">No entries match the current filter.</p>
          <button
            type="button"
            onClick={clearFilters}
            className={twMerge(TOGGLE_BASE, 'mt-2 text-amber-300 hover:bg-white/[0.05] hover:text-amber-200')}
          >
            Show everything
          </button>
        </>
      )}
    </div>
  );

  const cards = filteredSecrets.map(secret => (
    <SecretCard
      key={`${campaign.id}:${secret.id}`}
      secret={secret}
      learned={learnedIds.has(secret.id)}
      provenance={knowledge.provenance[secret.id]}
      heldBy={knowledge.heldBy[secret.id] ?? []}
      characters={campaign.playerCharacters ?? []}
      activeSessionId={activeSessionId}
      allEntities={allEntities}
      revelations={revelations}
      inboundClueCount={inboundClueCounts.get(secret.id) ?? 0}
      canRecord={canRecord}
      onRecord={handleRecord}
      onTakeBack={handleTakeBack}
      sessionsHolding={sessionsHolding}
      onDelete={handleDelete}
      onUpdateSecret={handleUpdateSecret}
      variant={variant}
      editing={isEditing(secret.id)}
      onEditing={setEditing}
    />
  ));

  // --- Page: one column the page scrolls; the host supplies the title. ------
  if (isPage) {
    return (
      <div className="w-full max-w-5xl space-y-5">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {countsLabel ? (
            <p className="text-sm tabular-nums text-slate-400">{countsLabel}</p>
          ) : (
            <p className="text-sm italic text-slate-400">Facts, clues, rumours and motives to drop into play.</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <GenerateTenButton state={generateTen} />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowAddForm(prev => !prev)}
              title="Add new entry"
              aria-expanded={showAddForm}
              className={twMerge('min-h-10 md:min-h-8', showAddForm && 'border-amber-300/40 bg-amber-400/[0.08] text-amber-100 hover:bg-amber-400/[0.12]')}
            >
              <Icons.Plus className="w-4 h-4 mr-1.5" />
              Add a lead
            </Button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-white/[0.06] pb-4">
          <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-1.5">
            {categoryChipButtons}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {toggleButtons}
          </div>
        </div>

        <GenerateTenPreview state={generateTen} variant={variant} />

        {showAddForm && (
          <AddSecretForm
            campaign={campaign}
            onAdd={handleAdd}
            onCancel={() => setShowAddForm(false)}
            variant={variant}
          />
        )}

        {emptyState}

        {cards.length > 0 && <div className="space-y-3">{cards}</div>}
      </div>
    );
  }

  // --- Panel: header + filters fixed, the list scrolls inside the host. -----
  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Header */}
      <div className="flex-shrink-0 space-y-2 border-b border-white/[0.06] px-3 pt-3 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Icons.Lock className="w-4 h-4 flex-shrink-0 text-fuchsia-300" aria-hidden="true" />
            <h3 className="truncate text-sm font-semibold text-slate-100">Leads &amp; Lore</h3>
          </div>
          <Button
            variant="icon"
            onClick={() => setShowAddForm(prev => !prev)}
            aria-expanded={showAddForm}
            className={twMerge(
              'h-10 w-10 p-0 md:h-7 md:w-7',
              showAddForm ? 'bg-amber-400/[0.08] text-amber-200 ring-1 ring-inset ring-amber-300/40' : 'text-slate-400 hover:text-amber-200'
            )}
            title="Add new entry"
          >
            <Icons.Plus className="w-4 h-4" />
          </Button>
        </div>

        {/* Category chips, the show/hide-revealed and R4 "here now" toggles and
            the tally share one wrapping row group — the panel is short. */}
        <div role="group" aria-label="Filter secrets" className="flex flex-wrap items-center gap-1.5">
          {categoryChipButtons}
          {toggleButtons}
          {countsLabel && (
            <span className="ml-auto px-1 text-[11px] tabular-nums text-slate-400">{countsLabel}</span>
          )}
        </div>

        {/* R2: "Generate ten, keep what you like" */}
        <GenerateTenButton state={generateTen} className="w-full md:min-h-7" />
      </div>

      {/* Scrollable list area — the only scroller; never sideways. */}
      <div className="custom-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden p-3">
        <GenerateTenPreview state={generateTen} variant={variant} />

        {/* Add form */}
        {showAddForm && (
          <AddSecretForm
            campaign={campaign}
            onAdd={handleAdd}
            onCancel={() => setShowAddForm(false)}
            variant={variant}
          />
        )}

        {emptyState}

        {cards}
      </div>
    </div>
  );
};
