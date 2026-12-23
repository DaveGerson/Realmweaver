
import React, { useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useId } from 'react';
import type { Campaign } from '../../types/index';
import { Icons, SceneIcon } from '../common/Icons';
import type { EditorView, GeneratorType } from '../../types/index';
import type { RecentItem, CommandPaletteEntityType } from '../common/CommandPalette';
import { twMerge } from 'tailwind-merge';
import { isFeatureVisible } from '../../utils/dmStyleUtils';
import { CampaignCrest } from '../common/CampaignCrest';
import { DmStylePanel } from '../common/DmStylePanel';
import { SidebarSearch } from './sidebar/SidebarSearch';
import { ArticleTreeItem } from './sidebar/ArticleTreeItem';
import { PinnedEntities } from './sidebar/PinnedEntities';
import { RecentItems } from './sidebar/RecentItems';
import { findLiveSession } from '../../utils/preparedSessions';
import { answersTo } from '../../utils/recordLabels';
import { useUiStyle } from '../../utils/uiStyle';

type SelectedIds = {
    adventure: string | null;
    scene: string | null;
    npc: string | null;
    location: string | null;
    faction: string | null;
    item: string | null;
    article: string | null;
    sessionLog: string | null;
    playerCharacter: string | null;
    plot: string | null;
    note: string | null;
}

interface CampaignSidebarProps {
    campaign: Campaign;
    activeView: EditorView;
    onSelectView: (view: EditorView) => void;
    selectedIds: SelectedIds;
    onSelect: (type: 'adventure' | 'scene' | 'npc' | 'location' | 'faction' | 'item' | 'article' | 'session-log' | 'player-character' | 'plot' | 'note', id: string) => void;
    onShowGenerator: (type: GeneratorType, adventureId?: string) => void;
    onReorderScene: (adventureId: string, draggedSceneId: string, targetSceneId: string) => void;
    recentItems?: RecentItem[];
    onSelectRecent?: (type: CommandPaletteEntityType, id: string) => void;
    pinnedEntities?: Array<{ type: string; id: string }>;
    onSelectPinned?: (type: string, id: string) => void;
    onUnpin?: (type: string, id: string) => void;
    onSetDmStyle?: (style: import('../../types/index').DmStyle) => void;
    onSetFeatureOverride?: (feature: string, visible: boolean) => void;
    onClearFeatureOverride?: (feature: string) => void;
  /** Looks for these words in the whole document, for a GM whose words are in no name. */
  onSearchAll?: (words: string) => void;
    expandAllSections?: boolean;
}

/** A log's date as a time, or 0 for an undated or unreadable one (as the Session Timeline reads it). */
const sessionTime = (sessionDate: unknown): number => {
    const t = typeof sessionDate === 'string' ? new Date(sessionDate).getTime() : NaN;
    return Number.isNaN(t) ? 0 : t;
};

/**
 * The sidebar's session list order: an "Outside a session" log first, so
 * the GM can open it and read its entries while only five logs show, then the rest newest first,
 * with an undated log last. A stable sort, so logs with the same date keep the campaign's order.
 */
export function sidebarSessionOrder<T extends { status?: unknown; sessionDate?: unknown }>(logs: readonly T[]): T[] {
    const outside = (log: T) => (log?.status === 'outside-session' ? 0 : 1);
    return [...logs].sort((a, b) => outside(a) - outside(b) || sessionTime(b?.sessionDate) - sessionTime(a?.sessionDate));
}

const EXPANDED_VIEWS: Partial<Record<EditorView, boolean>> = {
    plots: true, adventures: true, npcs: true, locations: true, factions: true, items: true,
    'player-characters': true, 'session-logs': true, lorebook: true, notes: true,
};

/** Forgets an explicit "closed" for these keys and keeps an explicit "open"; the same map when nothing changes. */
function reopen<K extends string>(choices: Partial<Record<K, boolean>>, keys: readonly K[]): Partial<Record<K, boolean>> {
    if (!keys.some(key => choices[key] === false)) return choices;
    const next = { ...choices };
    for (const key of keys) if (next[key] === false) delete next[key];
    return next;
}

const CampaignSidebarComponent: React.FC<CampaignSidebarProps> = ({
    campaign,
    activeView,
    onSelectView,
    selectedIds,
    onSelect,
    onShowGenerator,
    onReorderScene,
    recentItems = [],
    onSelectRecent,
    pinnedEntities,
    onSelectPinned,
    onUnpin,
    onSetDmStyle,
    onSetFeatureOverride,
    onClearFeatureOverride,
  onSearchAll,
    expandAllSections,
}) => {
    const navId = useId();
    const uiStyle = useUiStyle();
    const isIllustrated = uiStyle === 'illustrated';
    const itemIdle = isIllustrated ? ILLUSTRATED_ITEM_IDLE : ITEM_IDLE;
    const itemActive = isIllustrated ? ILLUSTRATED_ITEM_ACTIVE : ITEM_ACTIVE;
    const childIdle = isIllustrated ? ILLUSTRATED_CHILD_IDLE : CHILD_IDLE;
    const childActive = isIllustrated ? ILLUSTRATED_CHILD_ACTIVE : CHILD_ACTIVE;
    const addButton = isIllustrated ? ILLUSTRATED_ADD_BUTTON : ADD_BUTTON;
    const childrenId = (view: EditorView) => `${navId}-${view}`;
    const [expandedAdventures, setExpandedAdventures] = useState<Record<string, boolean>>({});
    const [expandedArticles, setExpandedArticles] = useState<Record<string, boolean>>({});
    const [expandedViews, setExpandedViews] = useState<Partial<Record<EditorView, boolean>>>(() =>
        expandAllSections ? EXPANDED_VIEWS : {},
    );
    const [filterText, setFilterText] = useState('');
    const [debouncedFilter, setDebouncedFilter] = useState('');
    const [showPrepTools, setShowPrepTools] = useState(false);
    const filterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Compute feature visibility from campaign's dmStyle + overrides
    const dmStyle = campaign.dmStyle ?? 'standard';
    const featureOverrides = campaign.featureOverrides ?? {};
    const showRelationshipGraph = isFeatureVisible('relationship-graph', dmStyle, featureOverrides);
    const showSecretsTracker = isFeatureVisible('secrets-tracker', dmStyle, featureOverrides);
    const showCombatTracker = isFeatureVisible('combat-tracker', dmStyle, featureOverrides);

    const handleFilterChange = useCallback((value: string) => {
        setFilterText(value);
        if (filterTimerRef.current) clearTimeout(filterTimerRef.current);
        filterTimerRef.current = setTimeout(() => {
            setDebouncedFilter(value.toLowerCase().trim());
        }, 100);
    }, []);

    const handleFilterClear = useCallback(() => {
        setFilterText('');
        setDebouncedFilter('');
    }, []);

    useEffect(() => {
        return () => {
            if (filterTimerRef.current) clearTimeout(filterTimerRef.current);
        };
    }, []);

    useEffect(() => {
        if (expandAllSections) {
            setExpandedViews(EXPANDED_VIEWS);
        }
    }, [expandAllSections]);

  const matchesFilter = useCallback(
    (name: string, aliases?: string[]) => answersTo({ name, aliases }, debouncedFilter),
    [debouncedFilter],
  );

    /** What is selected in a view's list, which opens that list while the view is active. */
    const selectedIn = (view: EditorView): string | null => {
        switch (view) {
            case 'plots': return selectedIds.plot;
            case 'adventures': return selectedIds.adventure || selectedIds.scene;
            case 'npcs': return selectedIds.npc;
            case 'locations': return selectedIds.location;
            case 'factions': return selectedIds.faction;
            case 'items': return selectedIds.item;
            case 'player-characters': return selectedIds.playerCharacter;
            case 'session-logs': return selectedIds.sessionLog;
            case 'lorebook': return selectedIds.article;
            case 'notes': return selectedIds.note;
            default: return null;
        }
    };

    // Each disclosure map holds the user's own open/closed choices; with none, the selected path opens.
    const viewOpen = (view: EditorView) => expandedViews[view] ?? (activeView === view && !!selectedIn(view));

    // Searching reveals matches without changing the user's chosen expansion.
    const isViewExpanded = (view: EditorView) => !!debouncedFilter || viewOpen(view);

    // A toggle flips what the user sees, so Collapse closes a list even on the selected path.
    const toggleView = (view: EditorView) => {
        setExpandedViews(prev => ({ ...prev, [view]: !viewOpen(view) }));
    };

    const [draggingSceneId, setDraggingSceneId] = useState<string | null>(null);
    const [dragOverSceneId, setDragOverSceneId] = useState<string | null>(null);

    // --- Drag and Drop Handlers ---
    const handleDragStart = (e: React.DragEvent, adventureId: string, sceneId: string) => {
        e.dataTransfer.setData('application/json', JSON.stringify({ adventureId, sceneId }));
        e.dataTransfer.effectAllowed = 'move';
        setDraggingSceneId(sceneId);
    };

    const handleDragOver = (e: React.DragEvent, sceneId: string) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setDragOverSceneId(sceneId);
    };

    const handleDragLeave = () => {
        setDragOverSceneId(null);
    };

    const handleDrop = (e: React.DragEvent, targetAdventureId: string, targetSceneId: string) => {
        e.preventDefault();
        setDragOverSceneId(null);
        const data = e.dataTransfer.getData('application/json');
        if (!data) return;
        // A drop from outside the app (or any payload that isn't
        // our own drag data) can advertise an application/json type without
        // actually being JSON, and no ErrorBoundary wraps the sidebar.
        let parsed: unknown;
        try {
            parsed = JSON.parse(data);
        } catch {
            return;
        }
        if (typeof parsed !== 'object' || parsed === null) return;
        const { adventureId: draggedAdventureId, sceneId: draggedSceneId } = parsed as { adventureId?: unknown; sceneId?: unknown };
        if (typeof draggedAdventureId !== 'string' || typeof draggedSceneId !== 'string') return;
        if (draggedAdventureId === targetAdventureId && draggedSceneId !== targetSceneId) {
            onReorderScene(draggedAdventureId, draggedSceneId, targetSceneId);
        }
    };

    const handleDragEnd = () => {
        setDraggingSceneId(null);
        setDragOverSceneId(null);
    };

    // Recomputed only when the specific entity array (or filter/selection) it
    // depends on actually changes reference. Immer's produce() preserves
    // referential identity for slices of state that weren't touched by a given
    // update, so editing e.g. an NPC's description does not change the
    // identity of campaign.locations/factions/items/etc. — this keeps an
    // unrelated store update from forcing a full recompute of every filtered
    // entity list in the sidebar.
    const entityGroups: {
        label: string,
        addLabel: string,
        icon: keyof typeof Icons,
        view: 'npcs' | 'locations' | 'factions' | 'items',
        generatorType: 'npc' | 'location' | 'faction' | 'item',
    items: { id: string, name: string, aliases?: string[] }[],
        selectedId: string | null
    }[] = useMemo(() => [
        { label: "NPCs", addLabel: "New NPC", icon: 'NPCs', view: 'npcs', generatorType: 'npc', items: campaign.npcs, selectedId: selectedIds.npc },
        { label: "Locations", addLabel: "New location", icon: 'Locations', view: 'locations', generatorType: 'location', items: campaign.locations, selectedId: selectedIds.location },
        { label: "Factions", addLabel: "New faction", icon: 'Factions', view: 'factions', generatorType: 'faction', items: campaign.factions, selectedId: selectedIds.faction },
        { label: "Items", addLabel: "New item", icon: 'Items', view: 'items', generatorType: 'item', items: campaign.items, selectedId: selectedIds.item },
    ], [campaign.npcs, campaign.locations, campaign.factions, campaign.items, selectedIds.npc, selectedIds.location, selectedIds.faction, selectedIds.item]);

    const topLevelArticles = useMemo(
        () => campaign.articles.filter(a => !a.parentArticleId),
        [campaign.articles]
    );

    /** The selected article's ancestors in the lorebook, nearest first. */
    const articlePath = useMemo(() => {
        if (activeView !== 'lorebook' || !selectedIds.article) return [];
        const byId = new Map(campaign.articles.map(article => [article.id, article]));
        const path: string[] = [];
        let parentId = byId.get(selectedIds.article)?.parentArticleId;
        while (parentId && !path.includes(parentId)) {
            path.push(parentId);
            parentId = byId.get(parentId)?.parentArticleId;
        }
        return path;
    }, [activeView, selectedIds.article, campaign.articles]);

    const visibleArticleBranches = useMemo(() => {
        if (articlePath.length === 0) return expandedArticles;
        const branches = { ...expandedArticles };
        for (const id of articlePath) branches[id] ??= true;
        return branches;
    }, [articlePath, expandedArticles]);

    const toggleArticle = (articleId: string) => {
        setExpandedArticles(prev => ({ ...prev, [articleId]: !visibleArticleBranches[articleId] }));
    };

    /** The adventure holding the selected scene, while Adventures is active. */
    const sceneAdventureId = activeView === 'adventures' && selectedIds.scene
        ? campaign.adventures.find(adventure => adventure.scenes.some(scene => scene.id === selectedIds.scene))?.id ?? null
        : null;

    const adventureExpanded = (id: string) => expandedAdventures[id] ?? sceneAdventureId === id;

    const toggleAdventure = (adventureId: string) => {
        setExpandedAdventures(prev => ({ ...prev, [adventureId]: !adventureExpanded(adventureId) }));
    };

    // A new selection opens its path again: drop a "closed" the user chose along it, never an "open".
    // Keyed on ids only, so editing the selected scene or article keeps a collapse the user made.
    const revealViewId = selectedIn(activeView);
    const revealView = revealViewId ? activeView : null;
    const articleKey = articlePath.join('\n');
    useLayoutEffect(() => {
        if (revealView) setExpandedViews(prev => reopen(prev, [revealView]));
    }, [revealView, revealViewId]);
    useLayoutEffect(() => {
        if (sceneAdventureId) setExpandedAdventures(prev => reopen(prev, [sceneAdventureId]));
    }, [sceneAdventureId, selectedIds.scene]);
    useLayoutEffect(() => {
        if (articleKey) setExpandedArticles(prev => reopen(prev, articleKey.split('\n')));
    }, [articleKey, selectedIds.article]);

    // --- Filtered lists for search ---
    const filteredSessionLogs = useMemo(
        () => sidebarSessionOrder((campaign.sessionLogs || []).filter(s => matchesFilter(s.title))),
        [campaign.sessionLogs, matchesFilter]
    );
    const filteredPlayerCharacters = useMemo(
        () => (campaign.playerCharacters || []).filter(pc => matchesFilter(pc.characterSocial.characterName)),
        [campaign.playerCharacters, matchesFilter]
    );
    const filteredPlots = useMemo(
        () => (campaign.plots || []).filter(p => matchesFilter(p.title)),
        [campaign.plots, matchesFilter]
    );
    const filteredNotes = useMemo(
        () => (campaign.notes || []).filter(n => matchesFilter(n.title)),
        [campaign.notes, matchesFilter]
    );
    const filteredAdventures = useMemo(
        () => campaign.adventures.filter(a => {
            if (matchesFilter(a.title)) return true;
            return a.scenes.some(s => matchesFilter(s.title));
        }),
        [campaign.adventures, matchesFilter]
    );
    const filteredTopLevelArticles = useMemo(
        () => debouncedFilter
      ? campaign.articles.filter(a => matchesFilter(a.title, a.aliases))
            : topLevelArticles,
        [debouncedFilter, campaign.articles, topLevelArticles, matchesFilter]
    );
    const filteredEntityGroups = useMemo(
        () => entityGroups.map(group => ({
            ...group,
      items: group.items.filter(item => matchesFilter(item.name, item.aliases)),
        })),
        [entityGroups, matchesFilter]
    );

    // A section with nothing that matches the filter is left out.
    const hasTableItems = !debouncedFilter || filteredSessionLogs.length > 0 || filteredPlayerCharacters.length > 0;
    const hasStoryItems = !debouncedFilter || filteredPlots.length > 0 || filteredAdventures.length > 0;
    const hasWorldPlanningItems = !debouncedFilter || filteredTopLevelArticles.length > 0 || filteredEntityGroups.some(g => g.items.length > 0) || filteredNotes.length > 0;

  const activeSession = findLiveSession(campaign);

    return (
        <aside
            data-workspace-sidebar=""
            className={
                isIllustrated
          ? 'w-full h-full flex-shrink-0 flex flex-col bg-[color:var(--folio-spine)] text-[color:var(--folio-ink)]'
                    : 'w-full h-full flex-shrink-0 flex flex-col'
            }
        >
            {/* --- Campaign identity --- */}
            <div
                className={
                    isIllustrated
            ? 'flex items-center gap-3 border-b border-[color:var(--folio-rule)] px-4 pt-4 pb-3.5'
                        : 'flex items-center gap-3 px-4 pt-4 pb-3'
                }
            >
                <CampaignCrest title={campaign.title} size={36} />
                <div className="min-w-0 flex-1">
                    <p
                        className={
                            isIllustrated
                ? 'text-[10px] font-semibold uppercase tracking-[0.2em] text-[color:var(--folio-rubric)]'
                : 'text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400'
                        }
                    >
                        Campaign
                    </p>
                    <h2
                        className={
                            isIllustrated
                ? 'line-clamp-2 font-display text-[20px] font-semibold leading-tight text-[color:var(--folio-ink)]'
                                : 'line-clamp-2 font-serif text-[15px] font-semibold leading-snug text-slate-50'
                        }
                        title={campaign.title}
                    >
                        {campaign.title}
                    </h2>
                </div>
                <div className="flex flex-shrink-0 items-center">
                    <button
                        onClick={() => setShowPrepTools(true)}
                        className={
                            isIllustrated
                ? 'flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg text-[color:var(--folio-soft)] transition-colors hover:bg-[color:var(--folio-card)] hover:text-[color:var(--folio-ink)] md:h-8 md:w-8'
                                : 'flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-white/[0.07] hover:text-slate-200 md:h-8 md:w-8'
                        }
                        title={`Prep tools (DM Style: ${dmStyle})`}
                        aria-label="DM Style settings"
                        aria-haspopup="dialog"
                    >
                        <Icons.Setting className="w-4 h-4" />
                    </button>
                </div>
            </div>
            {showPrepTools && onSetDmStyle && onSetFeatureOverride && onClearFeatureOverride && (
                <DmStylePanel
                    dmStyle={dmStyle}
                    featureOverrides={featureOverrides}
                    onSetDmStyle={onSetDmStyle}
                    onSetFeatureOverride={onSetFeatureOverride}
                    onClearFeatureOverride={onClearFeatureOverride}
                    onClose={() => setShowPrepTools(false)}
                />
            )}
            <nav className="flex-1 overflow-y-auto custom-scrollbar px-3 pb-8">

                {/* --- The front door: prep for tonight --- */}
                <div className="pt-1">
                    <PrimaryNavItem
                        label="Tonight's Table"
                        hint="Prep, recap and loose ends"
                        icon="Tonight"
                        active={activeView === 'tonight'}
                        onClick={() => onSelectView('tonight')}
                    />
                </div>

                {/* --- Active Session Runner Banner --- */}
                {activeSession && (
                    <button
                        onClick={() => onSelectView('session-runner' as EditorView)}
                        aria-current={activeView === 'session-runner' ? 'page' : undefined}
                        className={twMerge(
                            'mt-3 w-full flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors',
                            activeView === 'session-runner'
                                ? 'border-rose-300/35 bg-rose-500/[0.14]'
                                : 'border-rose-300/20 bg-rose-500/[0.07] hover:bg-rose-500/[0.12]'
                        )}
                    >
                        <span className="relative flex h-2.5 w-2.5 flex-shrink-0" aria-hidden="true">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-60"></span>
                            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-400"></span>
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-300">Session live</span>
                            <span className="block truncate text-sm font-semibold text-slate-100">{activeSession.title}</span>
                        </span>
                        <Icons.ChevronRight className="h-4 w-4 flex-shrink-0 text-rose-300/70" aria-hidden="true" />
                    </button>
                )}

                {/* --- Search/Filter --- */}
                <div className="mt-4">
                    <SidebarSearch
                        filterText={filterText}
                        onFilterChange={handleFilterChange}
                        onClear={handleFilterClear}
                    />
                </div>

                {/* --- Pinned Entities --- */}
                {pinnedEntities && !debouncedFilter && onSelectPinned && onUnpin && (
                    <PinnedEntities
                        campaign={campaign}
                        pinnedEntities={pinnedEntities}
                        onSelectPinned={onSelectPinned}
                        onUnpin={onUnpin}
                    />
                )}

                {/* --- Recent Items --- */}
                {!debouncedFilter && onSelectRecent && (
                    <RecentItems
                        recentItems={recentItems}
                        onSelectRecent={onSelectRecent}
                    />
                )}

                {/* --- At the table: sessions, the party, and the live tools --- */}
                {hasTableItems && (
                <NavSection label="At the table">
                    <NavRow
                        label="Session Timeline"
                        icon="SessionLog"
                        active={activeView === 'session-logs'}
                        onClick={() => { onSelectView('session-logs'); toggleView('session-logs'); }}
                        count={filteredSessionLogs.length}
                        isExpanded={isViewExpanded('session-logs')}
                        childrenId={childrenId('session-logs')}
                    />
                    {isViewExpanded('session-logs') && <NavChildren id={childrenId('session-logs')}>
                        {debouncedFilter && filteredSessionLogs.length === 0 ? (
                            <NoResults />
                        ) : (
                            <>
                                {filteredSessionLogs.slice(0, debouncedFilter ? undefined : 5).map(log => (
                                    <button
                                        key={log.id}
                                        onClick={() => onSelect('session-log', log.id)}
                                        className={twMerge(CHILD_ITEM, selectedIds.sessionLog === log.id ? childActive : childIdle)}
                                        title={log.title}
                                    >
                                        <span className="truncate">{log.title}</span>
                                    </button>
                                ))}
                                {!debouncedFilter && (campaign.sessionLogs || []).length > 5 && (
                        <button onClick={() => onSelectView('session-logs')} className="px-2 py-1 text-xs text-slate-400 hover:text-amber-200 transition-colors">View all logs...</button>
                                )}
                            </>
                        )}
                    </NavChildren>}

                    <NavRow
                        label="Party & Characters"
                        icon="PlayerCharacters"
                        active={activeView === 'player-characters'}
                        onClick={() => { onSelectView('player-characters'); toggleView('player-characters'); }}
                        count={filteredPlayerCharacters.length}
                        isExpanded={isViewExpanded('player-characters')}
                        childrenId={childrenId('player-characters')}
                        addLabel="Import a character sheet"
                        onAdd={() => { onSelectView('player-characters'); }}
                    />
                    {isViewExpanded('player-characters') && <NavChildren id={childrenId('player-characters')}>
                        {debouncedFilter && filteredPlayerCharacters.length === 0 ? (
                            <NoResults />
                        ) : (
                            filteredPlayerCharacters.map(pc => (
                                <button
                                    key={pc.id}
                                    onClick={() => onSelect('player-character', pc.id)}
                                    className={twMerge(CHILD_ITEM, selectedIds.playerCharacter === pc.id ? childActive : childIdle)}
                                    title={pc.characterSocial.characterName}
                                >
                                    <span className="truncate">{pc.characterSocial.characterName}</span>
                                </button>
                            ))
                        )}
                    </NavChildren>}

                    {!debouncedFilter && showCombatTracker && (
                    <NavItem
                        label="Combat Tracker"
                        icon="Combat"
                        active={activeView === 'combat'}
                        onClick={() => onSelectView('combat')}
                    />
                    )}

                    {!debouncedFilter && showSecretsTracker && (
                    <NavItem
                        label="Leads & Lore"
                        icon="Lock"
                        active={activeView === 'secrets'}
                        onClick={() => onSelectView('secrets')}
                    />
                    )}
                </NavSection>
                )}

                {/* --- Story: arcs, adventures, and how it all connects --- */}
                {hasStoryItems && (
                <NavSection label="Adventure prep">
                    {(!debouncedFilter || filteredPlots.length > 0) && (() => {
                        const plotsExpanded = debouncedFilter ? true : isViewExpanded('plots');
                        return (
                        <div>
                            <NavRow
                                label="Plots & Arcs"
                                icon="Plot"
                                active={activeView === 'plots'}
                                onClick={() => { onSelectView('plots'); toggleView('plots'); }}
                                addLabel="Create a new plot arc"
                                onAdd={() => { onSelectView('plots'); }}
                                count={filteredPlots.length}
                                isExpanded={plotsExpanded}
                                childrenId={childrenId('plots')}
                            />
                            {plotsExpanded && (
                                <NavChildren id={childrenId('plots')}>
                                    {filteredPlots.map(plot => (
                                        <button
                                            key={plot.id}
                                            onClick={() => onSelect('plot', plot.id)}
                                            className={twMerge(CHILD_ITEM, selectedIds.plot === plot.id ? childActive : childIdle)}
                                            title={plot.title}
                                        >
                                            <Icons.Plot className="w-3 h-3 mr-2 flex-shrink-0 opacity-70"/>
                                            <span className="truncate">{plot.title}</span>
                                        </button>
                                    ))}
                                </NavChildren>
                            )}
                        </div>
                        );
                    })()}

                    {/* Adventures */}
                    {(!debouncedFilter || filteredAdventures.length > 0) && (() => {
                        const adventuresExpanded = debouncedFilter ? true : isViewExpanded('adventures');
                        return (
                        <div>
                            <NavRow
                                label="Adventures"
                                icon="Adventures"
                                active={activeView === 'adventures'}
                                onClick={() => { onSelectView('adventures'); toggleView('adventures'); }}
                                addLabel="New adventure"
                                onAdd={() => onSelectView('adventures')}
                                count={filteredAdventures.length}
                                isExpanded={adventuresExpanded}
                                childrenId={childrenId('adventures')}
                            />
                            {adventuresExpanded && (
                                <NavChildren id={childrenId('adventures')}>
                                    {filteredAdventures.map(adventure => (
                                        <div key={adventure.id}>
                                            <div className="flex items-center group">
                                                <button
                                                    onClick={() => toggleAdventure(adventure.id)}
                                                    aria-expanded={adventureExpanded(adventure.id)}
                                                    aria-label={`${adventureExpanded(adventure.id) ? 'Collapse' : 'Expand'} scenes of ${adventure.title}`}
                                                    className="-ml-2 flex h-10 w-9 flex-shrink-0 items-center justify-center rounded-md text-slate-500 hover:text-slate-200 md:-ml-1.5 md:h-7 md:w-6"
                                                >
                                                    <Icons.ChevronDown className={`w-3.5 h-3.5 transition-transform ${adventureExpanded(adventure.id) ? 'rotate-0' : '-rotate-90'}`} />
                                                </button>
                                                <button
                                                    onClick={() => onSelect('adventure', adventure.id)}
                                                    className={twMerge(CHILD_ITEM, 'flex-1 min-w-0', selectedIds.adventure === adventure.id && !selectedIds.scene ? childActive : childIdle)}
                                                    title={adventure.title}
                                                >
                                                    <span className="truncate">{adventure.title}</span>
                                                </button>
                                                <button
                                                    onClick={() => { onSelect('adventure', adventure.id); onShowGenerator('scene', adventure.id); }}
                                                    title={`Add a scene to ${adventure.title}`}
                                                    aria-label={`Add a scene to ${adventure.title}`}
                                                    className={addButton}
                                                >
                                                    <Icons.Plus className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                            {(adventureExpanded(adventure.id) || !!debouncedFilter) && (
                                                <div
                                                    className={
                                                        isIllustrated
                                  ? 'ml-2 mt-0.5 space-y-0.5 border-l border-[color:var(--folio-rule)] pl-2.5'
                                                            : 'ml-2 mt-0.5 space-y-0.5 border-l border-white/[0.06] pl-2.5'
                                                    }
                                                >
                                                    {adventure.scenes.filter(s => matchesFilter(s.title) || matchesFilter(adventure.title)).map(scene => (
                                                        <button
                                                            key={scene.id}
                                                            draggable="true"
                                                            onDragStart={(e) => handleDragStart(e, adventure.id, scene.id)}
                                                            onDragOver={(e) => handleDragOver(e, scene.id)}
                                                            onDragLeave={handleDragLeave}
                                                            onDrop={(e) => handleDrop(e, adventure.id, scene.id)}
                                                            onDragEnd={handleDragEnd}
                                                            onClick={() => { onSelect('scene', scene.id); }}
                                                            className={twMerge(
                                                                CHILD_ITEM,
                                                                selectedIds.scene === scene.id ? childActive : childIdle,
                                                                draggingSceneId === scene.id ? 'opacity-50' : '',
                                                                dragOverSceneId === scene.id ? 'border-t-2 border-amber-400 -mt-0.5' : ''
                                                            )}
                                                            title={scene.title}
                                                        >
                                                        <SceneIcon type={scene.type} className="flex-shrink-0 opacity-70"/>
                                                        <span className="truncate">{scene.title}</span>
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </NavChildren>
                            )}
                        </div>
                        );
                    })()}

                    {!debouncedFilter && showRelationshipGraph && (
                    <NavItem
                        label="World Graph"
                        icon="WorldGraph"
                        active={activeView === 'relationships'}
                        onClick={() => onSelectView('relationships')}
                    />
                    )}
                </NavSection>
                )}

                {/* --- World: the setting, its lore, and everyone in it --- */}
                {hasWorldPlanningItems && (
                <NavSection label="World & lore">
                    {/* Setting & Lore */}
                    {!debouncedFilter && (
                    <NavItem
                        label="Setting Overview"
                        icon="Setting"
                        active={activeView === 'setting'}
                        onClick={() => onSelectView('setting')}
                    />
                    )}

                    {(!debouncedFilter || filteredTopLevelArticles.length > 0) && (
                    <>
                        <NavRow
                            label="Lorebook"
                            icon="FileCode"
                            active={activeView === 'lorebook'}
                            onClick={() => { onSelectView('lorebook'); toggleView('lorebook'); }}
                            count={filteredTopLevelArticles.length}
                            isExpanded={isViewExpanded('lorebook')}
                            childrenId={childrenId('lorebook')}
                            addLabel="New article"
                            onAdd={() => onSelectView('lorebook')}
                        />
                        {isViewExpanded('lorebook') && <NavChildren id={childrenId('lorebook')}>
                            {filteredTopLevelArticles.map(article => (
                                debouncedFilter ? (
                                    <button
                                        key={article.id}
                                        onClick={() => onSelect('article', article.id)}
                                        className={twMerge(CHILD_ITEM, 'min-w-0', selectedIds.article === article.id ? childActive : childIdle)}
                                        title={article.title}
                                    >
                                        <Icons.BookCopy className="w-3.5 h-3.5 mr-2 flex-shrink-0 opacity-70"/>
                                        <span className="truncate">{article.title}</span>
                                    </button>
                                ) : (
                                    <ArticleTreeItem
                                        key={article.id}
                                        article={article}
                                        allArticles={campaign.articles}
                                        selectedId={selectedIds.article}
                                        onSelect={(id) => onSelect('article', id)}
                                        expandedArticles={visibleArticleBranches}
                                        toggleArticle={toggleArticle}
                                    />
                                )
                            ))}
                        </NavChildren>}
                    </>
                    )}

                    {/* Campaign Notes */}
                    {(!debouncedFilter || filteredNotes.length > 0) && (
                    <>
                        <NavRow
                            label="Campaign Notes"
                            icon="Notes"
                            active={activeView === 'notes'}
                            onClick={() => { onSelectView('notes'); toggleView('notes'); }}
                            count={filteredNotes.length}
                            isExpanded={isViewExpanded('notes')}
                            childrenId={childrenId('notes')}
                            addLabel="Create a new note"
                            onAdd={() => { onSelectView('notes'); }}
                        />
                        {isViewExpanded('notes') && <NavChildren id={childrenId('notes')}>
                            {debouncedFilter && filteredNotes.length === 0 ? (
                                <NoResults />
                            ) : (
                                filteredNotes.map(note => (
                                    <button
                                        key={note.id}
                                        onClick={() => onSelect('note', note.id)}
                                        className={twMerge(CHILD_ITEM, selectedIds.note === note.id ? childActive : childIdle)}
                                        title={note.title}
                                    >
                                        <Icons.Notes className="w-3 h-3 mr-2 flex-shrink-0 opacity-70"/>
                                        <span className="truncate">{note.title}</span>
                                    </button>
                                ))
                            )}
                        </NavChildren>}
                    </>
                    )}

                    {/* Entities */}
                    {filteredEntityGroups.map(group => {
                        if (debouncedFilter && group.items.length === 0) return null;
                        const Icon = Icons[group.icon];
                        const isExpanded = debouncedFilter ? true : isViewExpanded(group.view);
                        const isActive = activeView === group.view;
                        return (
                            <div key={group.view}>
                                <div className="flex items-center group">
                                    <button
                                        onClick={() => { onSelectView(group.view); toggleView(group.view); }}
                                        aria-current={isActive ? 'page' : undefined}
                                        aria-expanded={isExpanded}
                                        aria-controls={childrenId(group.view)}
                                        className={twMerge(ITEM, isActive ? itemActive : itemIdle)}
                                    >
                                        <Icon
                                            className={twMerge(
                                                'w-4 h-4 flex-shrink-0',
                                                isIllustrated
                                                    ? isActive
                              ? 'text-[color:var(--folio-rubric)]'
                              : 'text-[color:var(--folio-soft)] group-hover:text-[color:var(--folio-ink)]'
                                                    : isActive
                                                        ? 'text-amber-300'
                                                        : 'text-slate-500 group-hover:text-slate-300',
                                            )}
                                        />
                                        <span className="truncate">{group.label}</span>
                                        <span className="ml-auto flex items-center gap-1.5">
                                            {group.items.length > 0 && (
                          <span className={isIllustrated ? 'text-[11px] tabular-nums text-[color:var(--folio-soft)]' : 'text-[11px] tabular-nums text-slate-400'}>
                            {group.items.length}
                          </span>
                                            )}
                                            <Icons.ChevronDown
                                                className={twMerge(
                                                    'w-3.5 h-3.5 transition-transform',
                            isIllustrated ? 'text-[color:var(--folio-soft)]' : 'text-slate-500',
                                                    isExpanded ? 'rotate-0' : '-rotate-90',
                                                )}
                                            />
                                        </span>
                                    </button>
                                    <button
                                        onClick={() => onSelectView(group.view)}
                                        title={group.addLabel}
                                        aria-label={group.addLabel}
                                        className={addButton}
                                    >
                                        <Icons.Plus className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                                {isExpanded && (
                                    <NavChildren id={childrenId(group.view)}>
                                        {group.items.map(item => (
                                            <button
                                                key={item.id}
                                                onClick={() => onSelect(group.generatorType, item.id)}
                                                className={twMerge(CHILD_ITEM, group.selectedId === item.id ? childActive : childIdle)}
                                                title={item.name}
                                            >
                                                <span className="truncate">{item.name}</span>
                                            </button>
                                        ))}
                                    </NavChildren>
                                )}
                            </div>
                        );
                    })}
                </NavSection>
                )}

                {debouncedFilter && !hasTableItems && !hasStoryItems && !hasWorldPlanningItems && (
          <div className="pt-6">
            <p className="px-2.5 pb-2 text-center text-sm italic text-slate-400">No names match “{debouncedFilter}”.</p>
            {onSearchAll && (
              <button type="button" onClick={() => onSearchAll(debouncedFilter)} className={twMerge(ITEM, itemIdle)}>
                <Icons.Search className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words text-left">Search everything for “{debouncedFilter}”</span>
              </button>
            )}
          </div>
                )}
            </nav>
        </aside>
    );
};

// Memoized: with stable props from App.tsx (memoized selectedIds/callbacks),
// this avoids re-rendering the sidebar (and recomputing every filtered list)
// on unrelated store updates elsewhere in the app.
export const CampaignSidebar = React.memo(CampaignSidebarComponent);
CampaignSidebar.displayName = 'CampaignSidebar';

// --- Shared nav styling -------------------------------------------------------
// One vocabulary for every row so the rail reads as a single, quiet column:
// idle rows are muted, the active row lifts and gains a gold rule on its edge.
const ITEM = 'relative w-full flex items-center gap-3 px-2.5 py-1.5 min-h-[44px] md:min-h-[34px] text-[13.5px] rounded-lg transition-colors';
const ITEM_IDLE = 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100';
const ITEM_ACTIVE = 'bg-white/[0.07] text-slate-50 font-medium before:absolute before:left-0 before:top-1/2 before:h-4 before:w-[3px] before:-translate-y-1/2 before:rounded-full before:bg-amber-400 before:shadow-[0_0_10px_var(--color-amber-400)]';
const CHILD_ITEM = 'w-full text-left text-[13px] px-2 py-1 min-h-[40px] md:min-h-[28px] rounded-md flex items-center transition-colors';
const CHILD_IDLE = 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200';
const CHILD_ACTIVE = 'bg-amber-400/10 text-amber-100';
const ADD_BUTTON = 'ml-1 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md text-slate-500 transition-all hover:bg-white/[0.07] hover:text-amber-300 md:h-7 md:w-7 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 md:group-focus-within:opacity-100';

const ILLUSTRATED_ITEM_IDLE = 'text-[color:var(--folio-ink-secondary)] hover:bg-[color:var(--folio-card)] hover:text-[color:var(--folio-ink)]';
const ILLUSTRATED_ITEM_ACTIVE = 'bg-[color:var(--folio-card)] text-[color:var(--folio-ink)] font-semibold ring-1 ring-inset ring-[color:var(--folio-rule-strong)] before:absolute before:left-0 before:top-1/2 before:h-4 before:w-[3px] before:-translate-y-1/2 before:rounded-full before:bg-[color:var(--folio-rubric)]';
const ILLUSTRATED_CHILD_IDLE = 'text-[color:var(--folio-soft)] hover:bg-[color:var(--folio-card)] hover:text-[color:var(--folio-ink)]';
const ILLUSTRATED_CHILD_ACTIVE = 'bg-[color:var(--folio-card)] text-[color:var(--folio-rubric)] font-medium ring-1 ring-inset ring-[color:var(--folio-rule)]';
const ILLUSTRATED_ADD_BUTTON = 'ml-1 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md text-[color:var(--folio-soft)] transition-all hover:bg-[color:var(--folio-card)] hover:text-[color:var(--folio-rubric)] md:h-7 md:w-7 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 md:group-focus-within:opacity-100';

const NavSection = ({ label, children }: { label: string; children: React.ReactNode }) => {
    const isIllustrated = useUiStyle() === 'illustrated';
    return (
    <section className={isIllustrated ? 'mt-5 border-t border-[color:var(--folio-rule)] pt-3.5' : 'mt-6'}>
            <h3
                className={
                    isIllustrated
            ? 'px-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[color:var(--folio-rubric)]'
            : 'px-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-slate-400'
                }
            >
                {label}
            </h3>
            <div className="space-y-0.5">{children}</div>
        </section>
    );
};

const NavChildren = ({ children, id }: { children: React.ReactNode; id?: string }) => {
    const isIllustrated = useUiStyle() === 'illustrated';
    return (
        <div
            id={id}
            className={
                isIllustrated
          ? 'ml-[18px] space-y-0.5 border-l border-[color:var(--folio-rule)] pl-2.5 pb-1'
                    : 'ml-[18px] space-y-0.5 border-l border-white/[0.06] pl-2.5 pb-1'
            }
        >
            {children}
        </div>
    );
};

const NoResults = () => {
  const isIllustrated = useUiStyle() === 'illustrated';
  return (
    <p className={isIllustrated ? 'px-2 py-1 text-xs italic text-[color:var(--folio-soft)]' : 'px-2 py-1 text-xs italic text-slate-400'}>
      No results
    </p>
  );
};

const NavItem = ({ icon, label, active, onClick }: { icon: keyof typeof Icons, label: string, active: boolean, onClick: () => void }) => {
  const Icon = Icons[icon];
  const isIllustrated = useUiStyle() === 'illustrated';
  return (
    <button
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={twMerge('group', ITEM, isIllustrated ? (active ? ILLUSTRATED_ITEM_ACTIVE : ILLUSTRATED_ITEM_IDLE) : (active ? ITEM_ACTIVE : ITEM_IDLE))}
    >
      <Icon
        className={twMerge(
          'w-4 h-4 flex-shrink-0',
          isIllustrated
            ? active
              ? 'text-[color:var(--folio-rubric)]'
              : 'text-[color:var(--folio-soft)] group-hover:text-[color:var(--folio-ink)]'
            : active
              ? 'text-amber-300'
              : 'text-slate-500 group-hover:text-slate-300',
        )}
      />{' '}
      <span className="truncate">{label}</span>
    </button>
  );
};

/** A nav row with a hover-revealed "+" beside it (create/import from here). */
const NavRow = ({ icon, label, active, onClick, addLabel, onAdd, count, isExpanded, childrenId }: {
    icon: keyof typeof Icons;
    label: string;
    active: boolean;
    onClick: () => void;
    addLabel?: string;
    onAdd?: () => void;
    count?: number;
    isExpanded?: boolean;
    childrenId?: string;
}) => {
  const Icon = Icons[icon];
  const isIllustrated = useUiStyle() === 'illustrated';
  return (
    <div className="flex items-center group">
        <button
            onClick={onClick}
            aria-current={active ? 'page' : undefined}
            aria-expanded={isExpanded}
            aria-controls={childrenId}
            className={twMerge(ITEM, isIllustrated ? (active ? ILLUSTRATED_ITEM_ACTIVE : ILLUSTRATED_ITEM_IDLE) : (active ? ITEM_ACTIVE : ITEM_IDLE))}
        >
            <Icon
                className={twMerge(
                    'w-4 h-4 flex-shrink-0',
                    isIllustrated
                        ? active
                ? 'text-[color:var(--folio-rubric)]'
                : 'text-[color:var(--folio-soft)] group-hover:text-[color:var(--folio-ink)]'
                        : active
                            ? 'text-amber-300'
                            : 'text-slate-500 group-hover:text-slate-300',
                )}
            />
            <span className="truncate">{label}</span>
            {isExpanded !== undefined && (
                <span className="ml-auto flex items-center gap-1.5">
                    {count !== undefined && count > 0 && (
              <span className={isIllustrated ? 'text-[11px] tabular-nums text-[color:var(--folio-soft)]' : 'text-[11px] tabular-nums text-slate-400'}>{count}</span>
                    )}
                    <Icons.ChevronDown
                        className={twMerge(
                            'w-3.5 h-3.5 transition-transform',
                isIllustrated ? 'text-[color:var(--folio-soft)]' : 'text-slate-500',
                            isExpanded ? 'rotate-0' : '-rotate-90',
                        )}
                    />
                </span>
            )}
        </button>
        {onAdd && <button onClick={onAdd} title={addLabel} aria-label={addLabel} className={isIllustrated ? ILLUSTRATED_ADD_BUTTON : ADD_BUTTON}>
            <Icons.Plus className="w-3.5 h-3.5" />
        </button>}
    </div>
  );
};

/** The front door at the top of the rail: an icon tile, a label and a one-line hint. */
const PrimaryNavItem = ({ icon, label, hint, active, onClick }: {
    icon: keyof typeof Icons;
    label: string;
    hint: string;
    active: boolean;
    onClick: () => void;
}) => {
  const Icon = Icons[icon];
  const isIllustrated = useUiStyle() === 'illustrated';
  return (
    <button
        onClick={onClick}
        aria-current={active ? 'page' : undefined}
        className={twMerge(
            'group relative w-full flex items-center gap-3 rounded-xl px-2 py-2 min-h-[44px] text-left transition-colors',
            isIllustrated
                ? active
            ? 'bg-[color:var(--folio-card)] ring-1 ring-inset ring-[color:var(--folio-rule-strong)]'
            : 'hover:bg-[color:var(--folio-card)]'
                : active
                    ? 'bg-white/[0.07] ring-1 ring-inset ring-amber-300/25'
                    : 'hover:bg-white/[0.045]'
        )}
    >
        <span
            className={twMerge(
                'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border transition-colors',
                isIllustrated
                    ? active
              ? 'border-[color:var(--folio-rule-strong)] bg-[color:var(--folio-inset)] text-[color:var(--folio-rubric)]'
              : 'border-[color:var(--folio-rule)] bg-[color:var(--folio-inset)] text-[color:var(--folio-soft)] group-hover:text-[color:var(--folio-ink)]'
                    : active
                        ? 'border-amber-300/30 bg-amber-400/10 text-amber-300'
                        : 'border-white/[0.08] bg-white/[0.03] text-slate-400 group-hover:text-slate-200'
            )}
            aria-hidden="true"
        >
            <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0">
            <span
                className={twMerge(
                    'block text-[13.5px] font-semibold',
                    isIllustrated
              ? 'text-[color:var(--folio-ink)]'
                        : active
                            ? 'text-slate-50'
                            : 'text-slate-200'
                )}
            >
                {label}
            </span>{' '}
        <span className={isIllustrated ? 'block truncate text-[11.5px] text-[color:var(--folio-soft)]' : 'block truncate text-[11.5px] text-slate-400'}>
          {hint}
        </span>
        </span>
    </button>
  );
};
