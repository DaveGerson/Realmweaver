
import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, useId } from 'react';
import { Icons } from '@/components/common/Icons';
import { DialogShell } from '@/components/common/DialogShell';
import type { NPC, Location, Faction, Item, Adventure, Article, SessionLog, Plot, PlayerCharacter, Note, Secret } from '@/types/index';
import { ENTITY_TYPE_CONFIG } from '@/utils/entityUtils';
import { pcSummary } from '@/utils/build5e/pcSummary';
import { documentSearchText, matchedLine, type DocumentSearchKind } from '@/utils/documentSearch';
import { leaveHeld } from '@/utils/leaveGuard';
import { placeZones } from '@/utils/placeZones';
import { UNTITLED_LEAD, whoKnowsLead } from '@/utils/leadTies';
import { readSecrets } from '@/utils/secretAdapter';
import { askForZone } from '@/hooks/useAskedZone';

// Scene result type for palette (scenes are derived from adventures, not passed as a separate prop)
// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CommandPaletteEntityType =
  | 'npc'
  | 'location'
  | 'faction'
  | 'item'
  | 'adventure'
  | 'article'
  | 'session-log'
  | 'plot'
  | 'player-character'
  | 'scene'
  | 'note'
  | 'secret';

export interface RecentItem {
  type: CommandPaletteEntityType;
  id: string;
  name: string;
}

/** What a result can be: a record, or a zone of a place, which opens its place. */
type ResultType = CommandPaletteEntityType | 'zone';

interface EntityResult {
  type: ResultType;
  id: string;
  name: string;
  subtitle?: string;
  searchText: string;
  /** The record itself, to say which of its lines matched. A zone's own preview already holds all it is found by. */
  record?: unknown;
  /** A zone's place and its id there. */
  zone?: { placeId: string; zoneId: string };
}

interface ActionResult {
  id: string;
  label: string;
  description?: string;
  /** Glyph for the row; defaults to "+" (the create actions). */
  icon?: keyof typeof Icons;
  /** The document page it opens, spelled as in the address. */
  view?: string;
  /** Other words a GM may look for it by, never shown. */
  words?: string;
  /** Offered only once words are typed, so the empty palette stays short. */
  typedOnly?: boolean;
  onSelect: () => void;
}

type PaletteResult =
  | { kind: 'entity'; data: EntityResult }
  | { kind: 'action'; data: ActionResult };

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  /** The words it opens with, from a search box that looked at names only. */
  initialQuery?: string;
  // Entity lists from active campaign
  npcs: NPC[];
  locations: Location[];
  factions: Faction[];
  items: Item[];
  adventures: Adventure[];
  articles: Article[];
  sessionLogs: SessionLog[];
  plots: Plot[];
  playerCharacters: PlayerCharacter[];
  notes: Note[];
  /** The leads. Whether the party knows one is read from the session logs, as Leads & Lore reads it. */
  secrets?: Secret[];
  // Recent items (session-level, maintained by App.tsx)
  recentItems: RecentItem[];
  // Navigation callbacks
  onSelectNpc: (id: string) => void;
  onSelectLocation: (id: string) => void;
  onSelectFaction: (id: string) => void;
  onSelectItem: (id: string) => void;
  onSelectAdventure: (id: string) => void;
  onSelectArticle: (id: string) => void;
  onSelectSessionLog: (id: string) => void;
  onSelectPlot: (id: string) => void;
  onSelectPlayerCharacter: (id: string) => void;
  onSelectScene: (id: string) => void;
  onSelectNote: (id: string) => void;
  onSelectSecret?: (id: string) => void;
  // Action callbacks
  onNavigateTo: (view: string) => void;
  onOpenCoach: () => void;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// Derive palette config from the centralized ENTITY_TYPE_CONFIG.
// colorClass and textClass are composed from the canonical color name so there
// is a single place to change entity colors across the whole app.
function makePaletteConfig(type: CommandPaletteEntityType): { label: string; colorClass: string; textClass: string; icon: keyof typeof Icons } {
  const base = ENTITY_TYPE_CONFIG[type];
  const c = base.color;
  return {
    label: base.label.replace(/s$/, ''), // strip plural for badge ("NPCs" → "NPC")
    colorClass: `bg-${c}-500/10 border-${c}-500/30`,
    textClass: `text-${c}-400`,
    icon: base.icon as keyof typeof Icons,
  };
}

const ENTITY_CONFIG: Record<ResultType, { label: string; colorClass: string; textClass: string; icon: keyof typeof Icons }> = {
  npc:              makePaletteConfig('npc'),
  location:         makePaletteConfig('location'),
  faction:          makePaletteConfig('faction'),
  item:             makePaletteConfig('item'),
  adventure:        makePaletteConfig('adventure'),
  article:          { ...makePaletteConfig('article'), label: 'Article' },
  'session-log':    { ...makePaletteConfig('session-log'), label: 'Session' },
  plot:             makePaletteConfig('plot'),
  'player-character': { ...makePaletteConfig('player-character'), label: 'Character' },
  // Derived from ENTITY_TYPE_CONFIG.scene (color: 'blue') like every other
  // entry — no more hardcoded literal here (finding #99).
  scene:            makePaletteConfig('scene'),
  zone:             { ...makePaletteConfig('location'), label: 'Zone' },
  note:             makePaletteConfig('note'),
  secret:           { ...makePaletteConfig('secret'), label: 'Lead' },
};

/**
 * Global cap on rendered entity results (roadmap N4). A broad query over a
 * large campaign (150+ NPCs, 80+ locations…) used to render every match as a
 * live option on every keystroke. Beyond this many matches the palette
 * renders N of them (those named by the words typed before those that mention
 * them, in the usual type-grouped order) plus a "N more — refine your search"
 * row. Quick actions are never capped.
 */
export const MAX_ENTITY_RESULTS = 50;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const noop = () => {};

function fuzzyMatch(haystack: string, needle: string): boolean {
  if (!needle) return true;
  const h = haystack.toLowerCase();
  const n = needle.toLowerCase();
  // Simple substring match — fast enough for <500 entities, readable results
  return h.includes(n);
}

/** Whether an action goes by each word typed, or by how it begins, rather than only mentioning them in what it says of itself. */
const isCalled = ({ label, words = '' }: ActionResult, typed: string): boolean =>
  typed.split(/\s+/).every(word => fuzzyMatch(` ${label} ${words}`, ` ${word}`));

function getEntityName(type: CommandPaletteEntityType, entity: NPC | Location | Faction | Item | Adventure | Article | SessionLog | Plot | PlayerCharacter | Note): string {
  if (type === 'player-character') {
    return (entity as PlayerCharacter).characterSocial?.characterName || (entity as any).name || 'Unknown Character';
  }
  if (type === 'adventure') {
    return (entity as Adventure).title;
  }
  if (type === 'article') {
    return (entity as Article).title;
  }
  if (type === 'session-log') {
    return (entity as SessionLog).title;
  }
  if (type === 'plot') {
    return (entity as Plot).title;
  }
  if (type === 'note') {
    // Note is title-keyed (types/Note.ts has no `name`), so the default
    // `.name` fallback below would index every note as an empty string.
    return (entity as Note).title;
  }
  return (entity as any).name || '';
}

/** A one-line preview: whitespace collapsed, cut at a word boundary, with an ellipsis. */
function snippet(text: string | undefined, max = 90): string | undefined {
  if (!text) return undefined;
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return undefined;
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  const trimmed = (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:—-]+$/, '');
  return `${trimmed}…`;
}

function getEntitySubtitle(type: CommandPaletteEntityType, entity: NPC | Location | Faction | Item | Adventure | Article | SessionLog | Plot | PlayerCharacter | Note): string | undefined {
  switch (type) {
    case 'npc': return snippet((entity as NPC).description);
    case 'location': return snippet((entity as Location).description);
    case 'faction': return snippet((entity as Faction).description);
    case 'item': return snippet((entity as Item).description);
    case 'adventure': return snippet((entity as Adventure).hook);
    case 'article': return snippet((entity as Article).content);
    case 'session-log': return snippet((entity as SessionLog).recap);
    case 'plot': return snippet((entity as Plot).description);
    case 'note': return snippet((entity as Note).content);
    case 'player-character': {
      const pc = entity as PlayerCharacter;
      const summary = pcSummary(pc);
      if (summary) return summary.classLine || undefined;
      const cls = pc.characterStatistics?.classes;
      return cls ? `${cls.charClass}${cls.subclass ? ` (${cls.subclass})` : ''} Lvl ${cls.level}` : undefined;
    }
    default: return undefined;
  }
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Stable per-result id used for both the `option` element and `aria-activedescendant`. */
function resultOptionId(listboxId: string, result: PaletteResult): string {
  const key = result.kind === 'entity' ? `${result.data.type}-${result.data.id}` : `action-${result.data.id}`;
  return `${listboxId}-opt-${key}`;
}

function layoutOffsetInside(el: HTMLElement, container: HTMLElement): number | null {
  let itemTop = 0;
  let node: Element | null = el;
  while (node instanceof HTMLElement && node !== container) {
    itemTop += node.offsetTop;
    node = node.offsetParent;
  }
  return node === container ? itemTop : null;
}

function scrollByLayoutOffset(el: HTMLElement, container: HTMLElement, itemTop: number): void {
  const itemBottom = itemTop + el.offsetHeight;
  const viewTop = container.scrollTop;
  const viewBottom = viewTop + container.clientHeight;
  if (itemTop < viewTop) {
    container.scrollTop = itemTop;
  } else if (itemBottom > viewBottom) {
    container.scrollTop = itemBottom - container.clientHeight;
  }
}

function scrollByBoundingRect(el: HTMLElement, container: HTMLElement): void {
  const itemRect = el.getBoundingClientRect();
  const viewportTop = container.getBoundingClientRect().top + container.clientTop;
  const viewportBottom = viewportTop + container.clientHeight;
  if (itemRect.top < viewportTop) {
    container.scrollTop += itemRect.top - viewportTop;
  } else if (itemRect.bottom > viewportBottom) {
    container.scrollTop += itemRect.bottom - viewportBottom;
  }
}

function scrollActiveOptionIntoView(el: HTMLElement): void {
  const container = el.closest<HTMLElement>('[role="listbox"]');
  if (!container) return;

  const itemTop = layoutOffsetInside(el, container);
  if (itemTop !== null) {
    // Primary path: layout offset inside container is invariant to CSS transform: scale(...) animations.
    scrollByLayoutOffset(el, container, itemTop);
  } else if (container.clientHeight > 0) {
    // Fallback when offsetParent does not reach container (e.g. jsdom without layout).
    scrollByBoundingRect(el, container);
  }
}

interface ResultItemProps {
  result: PaletteResult;
  isActive: boolean;
  optionId: string;
  onSelect: (result: PaletteResult) => void;
  onMouseEnter: () => void;
}

const ResultItem: React.FC<ResultItemProps> = ({ result, isActive, optionId, onSelect, onMouseEnter }) => {
  const ref = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (isActive && ref.current) {
      scrollActiveOptionIntoView(ref.current);
    }
  }, [isActive]);

  if (result.kind === 'action') {
    const { data } = result;
    const ActionIcon = Icons[data.icon ?? 'Plus'];
    return (
      <button
        ref={ref}
        id={optionId}
        role="option"
        aria-selected={isActive}
        className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors min-h-[44px] ${
          isActive ? 'bg-amber-400/[0.11] text-slate-50 shadow-[inset_2px_0_0_var(--color-amber-400)]' : 'text-slate-300 hover:bg-white/[0.04]'
        }`}
        onClick={() => onSelect(result)}
        onMouseEnter={onMouseEnter}
        type="button"
      >
        <ActionIcon className="w-4 h-4 text-amber-300 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium truncate">{data.label}</div>
          {data.description && (
            <div className="text-xs text-slate-500 truncate mt-0.5">{data.description}</div>
          )}
        </div>
        <Icons.ChevronRight className={`w-4 h-4 flex-shrink-0 transition-opacity ${isActive ? 'opacity-100 text-amber-400' : 'opacity-0'}`} />
      </button>
    );
  }

  const { data } = result;
  const config = ENTITY_CONFIG[data.type];
  const EntityIcon = Icons[config.icon] as React.FC<{ className?: string }>;

  return (
    <button
      ref={ref}
      id={optionId}
      role="option"
      aria-selected={isActive}
      className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors min-h-[44px] ${
        isActive ? 'bg-amber-400/[0.11] text-slate-50 shadow-[inset_2px_0_0_var(--color-amber-400)]' : 'text-slate-300 hover:bg-white/[0.04]'
      }`}
      onClick={() => onSelect(result)}
      onMouseEnter={onMouseEnter}
      type="button"
    >
      <EntityIcon className={`w-4 h-4 flex-shrink-0 ${config.textClass}`} />
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium truncate">{data.name}</div>
        {data.subtitle && (
          <div className="text-xs text-slate-500 truncate mt-0.5">{data.subtitle}</div>
        )}
      </div>
      <span className={`text-xs px-1.5 py-0.5 rounded border flex-shrink-0 ${config.colorClass} ${config.textClass}`}>
        {config.label}
      </span>
    </button>
  );
};

interface ResultGroupProps {
  label: string;
  results: PaletteResult[];
  activeIndex: number;
  globalOffset: number;
  listboxId: string;
  onSelect: (result: PaletteResult) => void;
  onSetActive: (index: number) => void;
}

const ResultGroup: React.FC<ResultGroupProps> = ({ label, results, activeIndex, globalOffset, listboxId, onSelect, onSetActive }) => {
  if (results.length === 0) return null;
  return (
    <div role="group" aria-label={label}>
      <div aria-hidden="true" className="px-4 pt-3 pb-1.5 text-[10.5px] font-semibold text-slate-500 uppercase tracking-[0.18em]">
        {label}
      </div>
      {results.map((result, localIdx) => {
        const globalIdx = globalOffset + localIdx;
        return (
          <ResultItem
            key={result.kind === 'entity' ? `${result.data.type}-${result.data.id}` : result.data.id}
            optionId={resultOptionId(listboxId, result)}
            result={result}
            isActive={activeIndex === globalIdx}
            onSelect={onSelect}
            onMouseEnter={() => onSetActive(globalIdx)}
          />
        );
      })}
    </div>
  );
};

const OverflowRow: React.FC<{ count: number }> = ({ count }) => (
  <div
    role="presentation"
    data-testid="command-palette-overflow"
    className="px-4 py-2 text-xs text-slate-500 italic border-t border-white/[0.06]"
  >
    {count} more — refine your search
  </div>
);

/** The zones of a place, which are parts of it, not records: each is found by its own name and tags. */
function zoneResults(place: Location): EntityResult[] {
  return placeZones(place).map(zone => ({
    type: 'zone',
    id: `${place.id}/${zone.id}`,
    name: zone.label,
    subtitle: [place.name || 'Unnamed location', zone.tags.join(', ')].filter(Boolean).join(': '),
    searchText: documentSearchText('zone', zone),
    zone: { placeId: place.id, zoneId: zone.id },
  }));
}

/** The result with the line that matched as its preview, when neither its name nor its usual preview holds the words typed. */
function withMatchedLine(result: EntityResult, words: string): EntityResult {
  if (!result.record || fuzzyMatch(result.name, words) || fuzzyMatch(result.subtitle ?? '', words)) return result;
  const line = matchedLine(result.type, result.record, words);
  return line ? { ...result, subtitle: line.label ? `${line.label}: ${line.text}` : line.text } : result;
}

/** The leads, each with who knows it and how it opens. */
function leadResults(secrets: Secret[] | undefined, sessionLogs: SessionLog[], playerCharacters: PlayerCharacter[]): EntityResult[] {
  if (!secrets?.length) return [];
  const view = readSecrets({ secrets, sessionLogs, playerCharacters });
  return view.items.map(lead => ({
    type: 'secret',
    id: lead.id,
    name: lead.title || UNTITLED_LEAD,
    subtitle: [whoKnowsLead(view, lead.id), snippet(lead.content)].filter(Boolean).join(' · '),
    searchText: documentSearchText('secret', lead),
    record: lead,
  }));
}

/** When more match than are shown, the records named by the words typed come before those that only mention them. */
function shownFirst(results: EntityResult[], words: string): EntityResult[] {
  if (results.length <= MAX_ENTITY_RESULTS) return results;
  const isNamed = (result: EntityResult) => fuzzyMatch(result.name, words);
  const shown = new Set([...results.filter(isNamed), ...results.filter(result => !isNamed(result))].slice(0, MAX_ENTITY_RESULTS));
  return results.filter(result => shown.has(result));
}

/** The results by kind, under each kind's heading, in the order they came. */
function groupedByKind(entityResults: PaletteResult[]) {
  const groups = new Map<ResultType, PaletteResult[]>();
  for (const result of entityResults) {
    if (result.kind !== 'entity') continue;
    const { type } = result.data;
    groups.set(type, [...(groups.get(type) ?? []), result]);
  }
  return [...groups].map(([type, results]) => ({ type, label: `${ENTITY_CONFIG[type].label}s`, results }));
}

/** What opens over the page, where the document has it. */
const COACH_ACTION = { id: 'open-coach', label: 'Open DM Coach', description: 'AI-powered in-session assistance', icon: 'Coach' } as const;
const OVER_THE_PAGE: ReadonlySet<string> = new Set([COACH_ACTION.id]);

/** The pages a GM looks for by name, by the sidebar's own labels. The empty palette lists none of them. A plural is found by its singular too. */
const TYPED_PAGES: (Pick<ActionResult, 'label' | 'description' | 'icon' | 'words'> & { view: string })[] = [
  { view: 'bestiary', label: 'Bestiary', description: 'Creatures and their stat blocks', icon: 'NPCs', words: 'monsters creatures stat blocks statblocks beasts' },
  { view: 'secrets', label: 'Leads & Lore', description: 'Clues, secrets and rumors, and who has learned them', icon: 'Lock', words: 'clues secrets rumors revelations' },
  { view: 'notes', label: 'Campaign Notes', description: 'Your notes, and questions about past sessions', icon: 'Notes' },
  { view: 'plots', label: 'Plots & Arcs', description: 'Storylines and their clocks', icon: 'Plot', words: 'storylines threads clocks' },
  { view: 'lorebook', label: 'Lorebook', description: 'Lore articles, and a search of your records and books', icon: 'FileCode', words: 'articles history research books rules' },
  { view: 'session-logs', label: 'Session Timeline', description: 'Past and planned sessions', icon: 'SessionLog', words: 'sessions session logs recaps' },
  { view: 'player-characters', label: 'Party & Characters', description: 'The player characters', icon: 'PlayerCharacters', words: 'players pcs heroes character sheets' },
  { view: 'setting', label: 'Setting Overview', description: 'The world your campaign is set in', icon: 'Setting', words: 'campaign settings' },
];

/** Whether a result leaves the page alone: the DM Coach opens over it, and the page already showing stays. */
function staysHere(result: PaletteResult): boolean {
  if (result.kind !== 'action') return false;
  const { id, view } = result.data;
  return OVER_THE_PAGE.has(id) || (view !== undefined && window.location.pathname.endsWith(`/${view}`));
}

/** Opens a result. A screen with unsaved work under the palette asks first; the palette makes way for the question. */
function useAskFirst(open: (result: PaletteResult) => void, onClose: () => void) {
  return useCallback((result: PaletteResult) => {
    if (!staysHere(result) && leaveHeld(() => open(result))) onClose();
    else open(result);
  }, [open, onClose]);
}

const KEY_CLASS = 'inline-flex items-center px-1.5 py-0.5 rounded-md border border-white/10 bg-white/[0.04] text-slate-400 text-[10px] font-mono';

function KeyHints() {
  return (
    <div className="flex items-center gap-4 px-4 py-2.5 border-t border-white/[0.06] bg-slate-950/40 flex-shrink-0">
      <span className="flex items-center gap-1 text-xs text-slate-500">
        <kbd className={KEY_CLASS}>↑↓</kbd>
        navigate
      </span>
      <span className="flex items-center gap-1 text-xs text-slate-500">
        <kbd className={KEY_CLASS}>↵</kbd>
        select
      </span>
      <span className="flex items-center gap-1 text-xs text-slate-500 ml-auto">
        <kbd className={KEY_CLASS}>ESC</kbd>
        close
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  initialQuery = '',
  npcs,
  locations,
  factions,
  items,
  adventures,
  articles,
  sessionLogs,
  plots,
  playerCharacters,
  // Runtime default: older prop spreads (e.g. test scaffolding) predate notes
  // support and may omit the list.
  notes = [],
  secrets,
  recentItems,
  onSelectNpc,
  onSelectLocation,
  onSelectFaction,
  onSelectItem,
  onSelectAdventure,
  onSelectArticle,
  onSelectSessionLog,
  onSelectPlot,
  onSelectPlayerCharacter,
  onSelectScene,
  onSelectNote,
  onSelectSecret = noop,
  onNavigateTo,
  onOpenCoach,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setQuery(initialQuery);
      setActiveIndex(0);
      // Small delay to ensure modal is rendered before focusing
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [isOpen, initialQuery]);

  // Build action shortcuts (always available, shown when no query)
  const actions: ActionResult[] = useMemo(() => {
    const go = (view: string, action: Omit<ActionResult, 'view' | 'onSelect'>): ActionResult => (
      { ...action, view, onSelect: () => { onNavigateTo(view); onClose(); } }
    );
    return [
      go('tonight', { id: 'tonights-table', label: "Tonight's Table", description: 'Prep, recap and loose ends for the next session', icon: 'Tonight' }),
      go('npcs', { id: 'browse-npcs', label: 'Browse NPCs', description: 'Find or create characters' }),
      go('locations', { id: 'browse-locations', label: 'Browse locations', description: 'Find or create places' }),
      go('factions', { id: 'browse-factions', label: 'Browse factions', description: 'Find or create groups' }),
      go('items', { id: 'browse-items', label: 'Browse items', description: 'Find or create items' }),
      go('adventures', { id: 'browse-adventures', label: 'Browse adventures', description: 'Find or create stories' }),
      { ...COACH_ACTION, onSelect: () => { onOpenCoach(); onClose(); } },
      go('relationships', { id: 'view-relationships', label: 'World Graph', description: 'View entity relationship graph', icon: 'WorldGraph' }),
      go('combat', { id: 'view-combat', label: 'Combat Tracker', description: 'Open the combat tracker', icon: 'Combat' }),
      ...TYPED_PAGES.map(({ view, ...page }) => go(view, { ...page, id: view, typedOnly: true })),
    ];
  }, [onNavigateTo, onOpenCoach, onClose]);

  // Build all searchable entities
  const allEntities: EntityResult[] = useMemo(() => {
    const results: EntityResult[] = [];

    const push = (type: CommandPaletteEntityType, entities: (NPC | Location | Faction | Item | Adventure | Article | SessionLog | Plot | PlayerCharacter | Note)[]) => {
      for (const entity of entities) {
        results.push({
          type,
          id: entity.id,
          name: getEntityName(type, entity),
          subtitle: getEntitySubtitle(type, entity),
          searchText: documentSearchText(type as DocumentSearchKind, entity),
          record: entity,
        });
      }
    };

    push('npc', npcs);
    push('location', locations);
    push('faction', factions);
    push('item', items);
    push('adventure', adventures);
    push('article', articles);
    push('session-log', sessionLogs);
    push('plot', plots);
    push('player-character', playerCharacters);
    push('note', notes);
    results.push(...leadResults(secrets, sessionLogs, playerCharacters));

    // Scenes are derived from adventures, not passed as a separate prop
    for (const adv of adventures) {
      for (const scene of adv.scenes ?? []) {
        results.push({
          type: 'scene',
          id: scene.id,
          name: scene.title,
          subtitle: `${adv.title} — ${scene.type}`,
          searchText: `${adv.title} ${documentSearchText('scene', scene)}`,
          record: scene,
        });
      }
    }

    return results.concat(locations.flatMap(zoneResults));
  }, [npcs, locations, factions, items, adventures, articles, sessionLogs, plots, playerCharacters, notes, secrets]);

  // Filter results based on query
  const { recentResults, entityResults, actionResults, hiddenEntityCount, actionsFirst } = useMemo(() => {
    const trimmed = query.trim();

    if (!trimmed) {
      // No query: show recents + quick actions
      const recentResults: PaletteResult[] = recentItems
        .slice(0, 8)
        .map((r): PaletteResult | null => {
          // Find the full entity to get its CURRENT name/subtitle — the
          // snapshot in `r` was captured at visit time and goes stale on
          // rename, and stays around forever on delete (finding #49).
          const found = allEntities.find(e => e.type === r.type && e.id === r.id);
          if (!found) return null;
          return {
            kind: 'entity',
            data: { type: r.type, id: r.id, name: found.name, subtitle: found.subtitle, searchText: found.searchText },
          };
        })
        .filter((r): r is PaletteResult => r !== null); // drop deleted entities

      const actionResults: PaletteResult[] = actions.filter(a => !a.typedOnly).map(a => ({ kind: 'action' as const, data: a }));
      return { recentResults, entityResults: [], actionResults, hiddenEntityCount: 0, actionsFirst: false };
    }

    // With query: search entities + actions
    const filteredEntities: EntityResult[] = allEntities.filter(e => {
      return fuzzyMatch(e.searchText, trimmed);
    });

    // Global cap (N4): keep the DOM bounded however broad the query is.
    const hiddenEntityCount = Math.max(0, filteredEntities.length - MAX_ENTITY_RESULTS);
    const entityResults: PaletteResult[] = shownFirst(filteredEntities, trimmed)
      .slice(0, MAX_ENTITY_RESULTS)
      .map(e => ({ kind: 'entity' as const, data: withMatchedLine(e, trimmed) }));

    const found = actions.filter(a => isCalled(a, trimmed) || fuzzyMatch(`${a.label} ${a.description || ''}`, trimmed));
    // A page that goes by these words comes before records that only mention them, never before one named by them.
    const actionsFirst = found.some(a => isCalled(a, trimmed)) && !filteredEntities.some(e => fuzzyMatch(e.name, trimmed));

    return { recentResults: [], entityResults, actionResults: found.map(a => ({ kind: 'action' as const, data: a })), hiddenEntityCount, actionsFirst };
  }, [query, allEntities, recentItems, actions]);

  // Build flat list for keyboard navigation
  const flatResults = useMemo(() => {
    return actionsFirst ? [...actionResults, ...entityResults] : [...recentResults, ...entityResults, ...actionResults];
  }, [recentResults, entityResults, actionResults, actionsFirst]);

  // Clamp activeIndex when result count changes
  useEffect(() => {
    setActiveIndex(prev => Math.min(prev, Math.max(0, flatResults.length - 1)));
  }, [flatResults.length]);

  const openResult = useCallback((result: PaletteResult) => {
    if (result.kind === 'action') {
      result.data.onSelect();
    } else {
      const { type, id, zone } = result.data;
      const select: Record<ResultType, (recordId: string) => void> = {
        npc: onSelectNpc, location: onSelectLocation, faction: onSelectFaction, item: onSelectItem,
        adventure: onSelectAdventure, article: onSelectArticle, 'session-log': onSelectSessionLog, plot: onSelectPlot,
        'player-character': onSelectPlayerCharacter, scene: onSelectScene, note: onSelectNote, secret: onSelectSecret,
        zone: onSelectLocation,
      };
      if (zone) askForZone(zone.placeId, zone.zoneId);
      select[type](zone?.placeId ?? id);
      onClose();
    }
  }, [onSelectNpc, onSelectLocation, onSelectFaction, onSelectItem, onSelectAdventure, onSelectArticle, onSelectSessionLog, onSelectPlot, onSelectPlayerCharacter, onSelectScene, onSelectNote, onSelectSecret, onClose]);
  const handleSelect = useAskFirst(openResult, onClose);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActiveIndex(prev => Math.min(prev + 1, flatResults.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActiveIndex(prev => Math.max(prev - 1, 0));
        break;
      case 'Enter':
        e.preventDefault();
        if (flatResults[activeIndex]) {
          handleSelect(flatResults[activeIndex]);
        }
        break;
      case 'Escape':
        e.preventDefault();
        onClose();
        break;
    }
  }, [flatResults, activeIndex, handleSelect, onClose]);

  // Group entity results by type for display
  const groupedEntityResults = useMemo(() => groupedByKind(entityResults), [entityResults]);

  // Compute offsets for keyboard navigation across groups
  const groupOffsets = useMemo(() => {
    const offsets: { label: string; results: PaletteResult[]; offset: number; notShown: number }[] = [];
    let cursor = 0;
    const actionGroup = { label: 'Actions', results: actionResults, notShown: 0 };
    const recordGroups = [{ label: 'Recent', results: recentResults }, ...groupedEntityResults]
      .map((group, index, all) => ({ ...group, notShown: index === all.length - 1 ? hiddenEntityCount : 0 }));

    for (const group of actionsFirst ? [actionGroup, ...recordGroups] : [...recordGroups, actionGroup]) {
      if (group.results.length === 0) continue;
      offsets.push({ ...group, offset: cursor });
      cursor += group.results.length;
    }

    return offsets;
  }, [recentResults, groupedEntityResults, actionResults, actionsFirst, hiddenEntityCount]);

  const isEmpty = flatResults.length === 0;
  const hasQuery = query.trim().length > 0;
  // The quick-action shortcuts are always present when there's no query, so
  // `isEmpty` alone can never reflect an empty Recent list. Track that
  // separately so a campaign with no (surviving) recent visits still tells
  // the user, instead of just silently showing the shortcuts (finding #49).
  const showNoRecentItems = !hasQuery && recentResults.length === 0;
  const activeResult = flatResults[activeIndex];
  const activeOptionId = activeResult ? resultOptionId(listboxId, activeResult) : undefined;

  return (
    <DialogShell
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Command palette"
      className="w-full max-w-xl mx-4 self-start mt-[12vh]"
    >
      {/* Panel */}
      <div
        className="w-full bg-slate-900/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-float overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200"
        style={{ maxHeight: '75vh' }}
      >
        {/* Search input row */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.07] flex-shrink-0">
          <Icons.Search className="w-5 h-5 text-amber-300/80 flex-shrink-0" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={!isEmpty}
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            aria-haspopup="listbox"
            value={query}
            onChange={e => { setQuery(e.target.value); setActiveIndex(0); }}
            onKeyDown={handleKeyDown}
            aria-label="Search this campaign"
            placeholder="Search this campaign..."
            className="flex-1 bg-transparent text-slate-100 placeholder-slate-500 text-base outline-hidden min-w-0"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
          />
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md border border-white/10 bg-white/[0.04] text-slate-400 text-[10px] font-mono">
              ESC
            </kbd>
            <button
              onClick={onClose}
              className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-700 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center sm:hidden"
              type="button"
              aria-label="Close"
            >
              <Icons.X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Screen-reader announcement of the result count (finding #98) */}
        <div aria-live="polite" className="sr-only">
          {hasQuery
            ? `${flatResults.length} results for "${query}"${hiddenEntityCount > 0 ? `, ${hiddenEntityCount} more not shown` : ''}`
            : `${flatResults.length} results`}
        </div>

        {/* Results */}
        <div id={listboxId} role="listbox" aria-label="Command palette results" className="relative overflow-y-auto flex-1">
          {isEmpty && (
            <div role="presentation" className="px-4 py-8 text-center text-slate-500 text-sm">
              {hasQuery ? `No results for "${query}"` : 'No recent items. Start typing to search.'}
            </div>
          )}

          {!isEmpty && showNoRecentItems && (
            <div role="presentation" className="px-4 py-3 text-center text-slate-500 text-sm">
              No recent items. Start typing to search.
            </div>
          )}

          {groupOffsets.map(({ label, results, offset, notShown }) => (
            <React.Fragment key={label}>
              <ResultGroup
                label={label}
                results={results}
                activeIndex={activeIndex}
                globalOffset={offset}
                listboxId={listboxId}
                onSelect={handleSelect}
                onSetActive={setActiveIndex}
              />
              {/* The overflow row follows the last entity group. role="presentation" keeps it
                  out of the option list, so arrow-key navigation skips it. */}
              {notShown > 0 && <OverflowRow count={notShown} />}
            </React.Fragment>
          ))}
        </div>

        {/* Footer hint */}
        {!isEmpty && <KeyHints />}
      </div>
    </DialogShell>
  );
};
