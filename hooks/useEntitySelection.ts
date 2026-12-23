
import { useState, useMemo, useCallback } from 'react';
import type { Campaign } from '@/types/Campaign';
import type { BreadcrumbSegment } from '@/components/common/Breadcrumbs';
import type { RecentItem, CommandPaletteEntityType } from '@/components/common/CommandPalette';
import type { EditorView, GeneratorType, NavStackEntry } from '@/types/index';
import { UNTITLED_LEAD } from '@/utils/leadTies';
import { nameOfRecord } from '@/utils/recordLabels';
import type { AppRoute, DocUrlView } from '@/utils/appRoutes';
export type DocRouteTarget = Extract<AppRoute, { kind: 'doc' }>;

/** Every kind of record that can be selected from another page. */
export type SelectableType =
  | 'adventure' | 'scene' | 'npc' | 'location' | 'faction' | 'item' | 'article'
  | 'session-log' | 'player-character' | 'plot' | 'note' | 'secret';

/**
 * A lead asked for by name from anywhere. Leads & Lore lists every lead, so this opens one card there and is not a
 * page of its own. Each request is a new object: asking for the same lead again finds and opens its card again.
 */
export interface AskedLead { id: string }

/**
 * The page each kind of record opens on. A scene opens on its adventure's page, so `handleSelect` does that one itself.
 */
const RECORD_VIEWS: Record<Exclude<SelectableType, 'scene'>, EditorView> = {
  adventure: 'adventures',
  npc: 'npcs',
  location: 'locations',
  faction: 'factions',
  item: 'items',
  article: 'lorebook',
  'session-log': 'session-logs',
  'player-character': 'player-characters',
  plot: 'plots',
  note: 'notes',
  secret: 'secrets',
};

/** What a record with no name goes by. */
const UNNAMED: Partial<Record<SelectableType, string>> = { 'player-character': 'Character', secret: UNTITLED_LEAD };

export interface EntitySelectionState {
  // Selected entity IDs
  selectedAdventureId: string | null;
  selectedSceneId: string | null;
  selectedNpcId: string | null;
  selectedLocationId: string | null;
  selectedFactionId: string | null;
  selectedItemId: string | null;
  selectedArticleId: string | null;
  selectedSessionLogId: string | null;
  selectedPlayerCharacterId: string | null;
  selectedPlotId: string | null;
  selectedNoteId: string | null;
  /** The lead asked for by name. See `AskedLead`. */
  askedLead: AskedLead | null;

  // Navigation
  navStack: NavStackEntry[];
  activeView: EditorView;
  activeGenerator: GeneratorType | null;
  bestiaryOnly: boolean;
  recentItems: RecentItem[];

  // Resolved entities
  selectedAdventure: Campaign['adventures'][number] | null;
  selectedScene: Campaign['adventures'][number]['scenes'][number] | null;
  selectedNpc: Campaign['npcs'][number] | null;
  selectedLocation: Campaign['locations'][number] | null;
  selectedFaction: Campaign['factions'][number] | null;
  selectedItem: Campaign['items'][number] | null;
  selectedArticle: Campaign['articles'][number] | null;
  selectedSessionLog: NonNullable<Campaign['sessionLogs']>[number] | null;
  selectedPlayerCharacter: NonNullable<Campaign['playerCharacters']>[number] | null;
  selectedPlot: NonNullable<Campaign['plots']>[number] | null;
  selectedNote: NonNullable<Campaign['notes']>[number] | null;

  // Breadcrumbs
  breadcrumbSegments: BreadcrumbSegment[];

  // Handlers
  handleSelect: (type: SelectableType, id: string) => void;
  handleSelectView: (view: EditorView) => void;
  handleGoBack: () => void;
  handleEntityNavigate: (entityType: string, entityId: string) => void;
  applyRouteSelection: (route: DocRouteTarget, fallbackView?: EditorView) => void;
  pushNavStack: (label: string) => void;
  resetSelections: () => void;
  trackRecentItem: (type: CommandPaletteEntityType, id: string, name: string) => void;
  setActiveGenerator: (type: GeneratorType | null) => void;
  setBestiaryOnly: (value: boolean | ((prev: boolean) => boolean)) => void;
  setSelectedAdventureId: (id: string | null) => void;
  setSelectedSceneId: (id: string | null) => void;
  setSelectedNpcId: (id: string | null) => void;
  setSelectedLocationId: (id: string | null) => void;
  setSelectedFactionId: (id: string | null) => void;
  setSelectedItemId: (id: string | null) => void;
  setSelectedArticleId: (id: string | null) => void;
  setSelectedSessionLogId: (id: string | null) => void;
  setSelectedPlayerCharacterId: (id: string | null) => void;
  setSelectedPlotId: (id: string | null) => void;
  setSelectedNoteId: (id: string | null) => void;
  setActiveView: (view: EditorView) => void;
}

function applyBestiaryFlag(entry: NavStackEntry): boolean {
  return entry.view === 'npcs' && Boolean(entry.bestiaryOnly);
}

function attachBestiaryToEntry(entry: NavStackEntry, bestiaryOnly: boolean): NavStackEntry {
  return entry.view === 'npcs' ? { ...entry, bestiaryOnly } : entry;
}

function sameNavEntry(a: NavStackEntry | undefined, b: NavStackEntry): boolean {
  if (!a) return false;
  return (
    a.view === b.view &&
    a.selectedId === b.selectedId &&
    a.adventureId === b.adventureId &&
    a.sceneId === b.sceneId &&
    Boolean(a.bestiaryOnly) === Boolean(b.bestiaryOnly)
  );
}

function appendBestiaryCrumb(
  base: BreadcrumbSegment[],
  activeView: EditorView,
  bestiaryOnly: boolean,
): BreadcrumbSegment[] {
  return activeView === 'npcs' && bestiaryOnly ? [...base, { label: 'Bestiary' }] : base;
}

interface EntitySelectionSetters {
  setActiveView: (v: EditorView) => void;
  setBestiaryOnly: (b: boolean) => void;
  setSelectedAdventureId: (id: string | null) => void;
  setSelectedSceneId: (id: string | null) => void;
  setSelectedNpcId: (id: string | null) => void;
  setSelectedLocationId: (id: string | null) => void;
  setSelectedFactionId: (id: string | null) => void;
  setSelectedItemId: (id: string | null) => void;
  setSelectedArticleId: (id: string | null) => void;
  setSelectedSessionLogId: (id: string | null) => void;
  setSelectedPlayerCharacterId: (id: string | null) => void;
  setSelectedPlotId: (id: string | null) => void;
  setSelectedNoteId: (id: string | null) => void;
}

function applyDocRoute(route: DocRouteTarget, fallbackView: EditorView, s: EntitySelectionSetters): void {
  const targetView: EditorView = route.view ?? fallbackView;
  s.setActiveView(targetView);
  s.setBestiaryOnly(targetView === 'npcs' && Boolean(route.bestiaryOnly) && !route.entityId);
  if (targetView === 'adventures') {
    s.setSelectedAdventureId(route.adventureId ?? route.entityId ?? null);
    s.setSelectedSceneId(route.sceneId ?? null);
    return;
  }
  if (!route.entityId) return;
  const setters: Partial<Record<DocUrlView, (id: string | null) => void>> = {
    npcs: s.setSelectedNpcId,
    locations: s.setSelectedLocationId,
    factions: s.setSelectedFactionId,
    items: s.setSelectedItemId,
    lorebook: s.setSelectedArticleId,
    'session-logs': s.setSelectedSessionLogId,
    'player-characters': s.setSelectedPlayerCharacterId,
    plots: s.setSelectedPlotId,
    notes: s.setSelectedNoteId,
  };
  setters[targetView as DocUrlView]?.(route.entityId);
}

interface UseEntitySelectionOptions {
  activeCampaign: Campaign | undefined;
  onSidebarClose: () => void;
}

export function useEntitySelection({ activeCampaign, onSidebarClose }: UseEntitySelectionOptions): EntitySelectionState {
  const [activeView, setActiveView] = useState<EditorView>('setting');
  const [activeGenerator, setActiveGenerator] = useState<GeneratorType | null>(null);
  const [bestiaryOnly, setBestiaryOnly] = useState<boolean>(false);

  const [selectedAdventureId, setSelectedAdventureId] = useState<string | null>(null);
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(null);
  const [selectedNpcId, setSelectedNpcId] = useState<string | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);
  const [selectedFactionId, setSelectedFactionId] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [selectedSessionLogId, setSelectedSessionLogId] = useState<string | null>(null);
  const [selectedPlayerCharacterId, setSelectedPlayerCharacterId] = useState<string | null>(null);
  const [selectedPlotId, setSelectedPlotId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [askedLead, setAskedLead] = useState<AskedLead | null>(null);

  const [recentItems, setRecentItems] = useState<RecentItem[]>([]);
  const [navStack, setNavStack] = useState<NavStackEntry[]>([]);

  // --- Resolved entity memos ---
  const selectedAdventure = useMemo(
    () => activeCampaign?.adventures.find(a => a.id === selectedAdventureId) || null,
    [activeCampaign, selectedAdventureId]
  );
  const selectedScene = useMemo(
    () => selectedAdventure?.scenes.find(s => s.id === selectedSceneId) || null,
    [selectedAdventure, selectedSceneId]
  );
  const selectedNpc = useMemo(
    () => activeCampaign?.npcs.find(n => n.id === selectedNpcId) || null,
    [activeCampaign, selectedNpcId]
  );
  const selectedLocation = useMemo(
    () => activeCampaign?.locations.find(l => l.id === selectedLocationId) || null,
    [activeCampaign, selectedLocationId]
  );
  const selectedFaction = useMemo(
    () => activeCampaign?.factions.find(f => f.id === selectedFactionId) || null,
    [activeCampaign, selectedFactionId]
  );
  const selectedItem = useMemo(
    () => activeCampaign?.items.find(i => i.id === selectedItemId) || null,
    [activeCampaign, selectedItemId]
  );
  const selectedArticle = useMemo(
    () => activeCampaign?.articles.find(a => a.id === selectedArticleId) || null,
    [activeCampaign, selectedArticleId]
  );
  const selectedSessionLog = useMemo(
    () => activeCampaign?.sessionLogs?.find(s => s.id === selectedSessionLogId) || null,
    [activeCampaign, selectedSessionLogId]
  );
  const selectedPlayerCharacter = useMemo(
    () => activeCampaign?.playerCharacters?.find(p => p.id === selectedPlayerCharacterId) || null,
    [activeCampaign, selectedPlayerCharacterId]
  );
  const selectedPlot = useMemo(
    () => activeCampaign?.plots?.find(n => n.id === selectedPlotId) || null,
    [activeCampaign, selectedPlotId]
  );
  const selectedNote = useMemo(
    () => activeCampaign?.notes?.find(n => n.id === selectedNoteId) || null,
    [activeCampaign, selectedNoteId]
  );

  // --- Helpers ---

  const trackRecentItem = useCallback((type: CommandPaletteEntityType, id: string, name: string) => {
    setRecentItems(prev => {
      const filtered = prev.filter(r => !(r.type === type && r.id === id));
      return [{ type, id, name }, ...filtered].slice(0, 10);
    });
  }, []);

  const resetSelections = useCallback(() => {
    setSelectedNpcId(null);
    setSelectedLocationId(null);
    setSelectedFactionId(null);
    setSelectedItemId(null);
    setSelectedAdventureId(null);
    setSelectedSceneId(null);
    setSelectedArticleId(null);
    setSelectedSessionLogId(null);
    setSelectedPlayerCharacterId(null);
    setSelectedPlotId(null);
    setSelectedNoteId(null);
    setAskedLead(null);
    setActiveGenerator(null);
    setBestiaryOnly(false);
  }, []);

  /**
   * Captures the CURRENT view/selection state and pushes it onto the nav stack
   * before navigating away. Max depth of 20 entries.
   */
  const pushNavStack = useCallback((label: string) => {
    setNavStack(prev => {
      const selectedIds: Partial<Record<EditorView, string | null>> = {
        npcs: selectedNpcId,
        locations: selectedLocationId,
        factions: selectedFactionId,
        items: selectedItemId,
        lorebook: selectedArticleId,
        'session-logs': selectedSessionLogId,
        'player-characters': selectedPlayerCharacterId,
        plots: selectedPlotId,
        notes: selectedNoteId,
        adventures: selectedAdventureId,
        secrets: askedLead?.id,
      };
      const entry = attachBestiaryToEntry({
        view: activeView,
        selectedId: selectedIds[activeView] ?? null,
        adventureId: selectedAdventureId,
        sceneId: selectedSceneId,
        label,
      }, bestiaryOnly);
      // Finding #54: two synchronous handleSelect calls in the same click
      // handler (e.g. the sidebar's scene button firing
      // onSelect('adventure', …) then onSelect('scene', …)) both read
      // activeView/selectedXId from this same stale render closure, so both
      // pushes would otherwise capture identical pre-click state and grow the
      // stack by 2 for a single logical navigation. Dedupe against the
      // current top of stack instead of pushing a duplicate.
      const top = prev[prev.length - 1];
      if (sameNavEntry(top, entry)) {
        return prev;
      }
      return [...prev, entry].slice(-20);
    });
  }, [
    activeView, bestiaryOnly, selectedNpcId, selectedLocationId, selectedFactionId, selectedItemId,
    selectedArticleId, selectedSessionLogId, selectedPlayerCharacterId, selectedPlotId,
    selectedNoteId, selectedAdventureId, selectedSceneId, askedLead,
  ]);

  const handleGoBack = useCallback(() => {
    if (navStack.length === 0) return;
    const entry = navStack[navStack.length - 1];
    const idFor = (view: EditorView) => (entry.view === view ? entry.selectedId : null);
    const leadId = idFor('secrets');

    setActiveView(entry.view);
    setSelectedNpcId(idFor('npcs'));
    setSelectedLocationId(idFor('locations'));
    setSelectedFactionId(idFor('factions'));
    setSelectedItemId(idFor('items'));
    setSelectedArticleId(idFor('lorebook'));
    setSelectedSessionLogId(idFor('session-logs'));
    setSelectedPlayerCharacterId(idFor('player-characters'));
    setSelectedPlotId(idFor('plots'));
    setSelectedNoteId(idFor('notes'));
    setAskedLead(leadId ? { id: leadId } : null);
    setSelectedAdventureId(entry.adventureId ?? null);
    setSelectedSceneId(entry.sceneId ?? null);
    setBestiaryOnly(applyBestiaryFlag(entry));
    setActiveGenerator(null);

    setNavStack(prev => prev.slice(0, -1));
    onSidebarClose();
  }, [navStack, onSidebarClose]);

  const handleSelectView = useCallback((view: EditorView) => {
    setNavStack([]);
    setActiveView(view);
    resetSelections();
    onSidebarClose();
  }, [resetSelections, onSidebarClose]);

  const handleSelect = useCallback((type: SelectableType, id: string) => {
    if (type === 'scene') {
      const parentAdventure = activeCampaign?.adventures.find(adv => adv.scenes.some(s => s.id === id));
      if (parentAdventure) {
        const scene = parentAdventure.scenes.find(s => s.id === id);
        // pushNavStack must run BEFORE resetSelections so it still captures
        // the pre-navigation state (it reads the current selection ids from
        // this render's closure). Finding #21: this branch previously never
        // called resetSelections() at all — every other branch does — so a
        // stale selectedNoteId/selectedPlotId/etc. from a prior navigation
        // survived, and ViewRouter's editor-precedence chain (which checks
        // those before selectedScene) kept rendering the old editor instead
        // of navigating to the scene.
        if (scene) pushNavStack(scene.title);
        resetSelections();
        setActiveView('adventures');
        setSelectedAdventureId(parentAdventure.id);
        setSelectedSceneId(id);
        if (scene) trackRecentItem('adventure', parentAdventure.id, parentAdventure.title);
      }
    } else if (RECORD_VIEWS[type]) {
      const setSelectedId: Record<Exclude<SelectableType, 'scene'>, (id: string) => void> = {
        adventure: setSelectedAdventureId,
        npc: setSelectedNpcId,
        location: setSelectedLocationId,
        faction: setSelectedFactionId,
        item: setSelectedItemId,
        article: setSelectedArticleId,
        'session-log': setSelectedSessionLogId,
        'player-character': setSelectedPlayerCharacterId,
        plot: setSelectedPlotId,
        note: setSelectedNoteId,
        secret: leadId => setAskedLead({ id: leadId }),
      };
      const found = activeCampaign ? nameOfRecord(activeCampaign, type, id) : null;
      const name = found || UNNAMED[type] || '';
      if (found !== null) pushNavStack(name);
      resetSelections();
      setActiveView(RECORD_VIEWS[type]);
      setSelectedId[type](id);
      if (found !== null) trackRecentItem(type, id, name);
    }
    onSidebarClose();
  }, [activeCampaign, pushNavStack, resetSelections, trackRecentItem, onSidebarClose]);

  /**
   * Bridge between EntityLink's QuickCardEntityType system and handleSelect.
   * Editors receive this as their onNavigate prop.
   */
  const handleEntityNavigate = useCallback((entityType: string, entityId: string) => {
    const typeMap: Record<string, string> = {
      npc: 'npc',
      location: 'location',
      faction: 'faction',
      item: 'item',
      adventure: 'adventure',
      article: 'article',
      plot: 'plot',
      note: 'note',
      'session-log': 'session-log',
      'player-character': 'player-character',
      scene: 'scene',
      secret: 'secret',
    };
    const selectType = typeMap[entityType] ?? entityType;
    handleSelect(selectType as Parameters<typeof handleSelect>[0], entityId);
  }, [handleSelect]);

  // --- Breadcrumbs ---
  const breadcrumbSegments = useMemo((): BreadcrumbSegment[] => {
    if (!activeCampaign) return [];
    const campaignCrumb: BreadcrumbSegment = {
      label: activeCampaign.title,
      onClick: () => { resetSelections(); setActiveView('setting'); },
    };

    const viewLabels: Record<string, string> = {
      setting: 'Setting', npcs: 'NPCs', locations: 'Locations', factions: 'Factions',
      items: 'Items', adventures: 'Adventures', lorebook: 'Lorebook',
      'session-logs': 'Session Timeline', 'player-characters': 'Characters', plots: 'Plots',
      combat: 'Combat Tracker', relationships: 'World Graph', 'session-runner': 'Session Live',
      secrets: 'Leads & Lore', notes: 'Notes', tonight: "Tonight's Table",
    };

    const categoryCrumb: BreadcrumbSegment = {
      label: viewLabels[activeView] || activeView,
      onClick: () => { resetSelections(); setActiveView(activeView); },
    };

    if (selectedNpc) return [campaignCrumb, categoryCrumb, { label: selectedNpc.name }];
    if (selectedLocation) return [campaignCrumb, categoryCrumb, { label: selectedLocation.name }];
    if (selectedFaction) return [campaignCrumb, categoryCrumb, { label: selectedFaction.name }];
    if (selectedItem) return [campaignCrumb, categoryCrumb, { label: selectedItem.name }];
    if (selectedArticle) return [campaignCrumb, categoryCrumb, { label: selectedArticle.title }];
    if (selectedPlayerCharacter) return [campaignCrumb, categoryCrumb, { label: selectedPlayerCharacter.characterSocial.characterName }];
    if (selectedSessionLog) return [campaignCrumb, categoryCrumb, { label: selectedSessionLog.title }];
    if (selectedPlot) return [campaignCrumb, categoryCrumb, { label: selectedPlot.title }];
    if (selectedNote) return [campaignCrumb, categoryCrumb, { label: selectedNote.title }];
    if (selectedScene && selectedAdventure) {
      return [
        campaignCrumb,
        { label: 'Adventures', onClick: () => { resetSelections(); setActiveView('adventures'); } },
        {
          label: selectedAdventure.title,
          onClick: () => {
            resetSelections();
            setSelectedAdventureId(selectedAdventure.id);
            setActiveView('adventures');
          },
        },
        { label: selectedScene.title },
      ];
    }
    if (selectedAdventure) return [campaignCrumb, categoryCrumb, { label: selectedAdventure.title }];
    return appendBestiaryCrumb([campaignCrumb, categoryCrumb], activeView, bestiaryOnly);
  }, [
    activeCampaign, activeView, bestiaryOnly,
    selectedNpc, selectedLocation, selectedFaction, selectedItem, selectedArticle,
    selectedPlayerCharacter, selectedSessionLog, selectedPlot, selectedNote, selectedScene, selectedAdventure,
  ]);

  const applyRouteSelection = useCallback((route: DocRouteTarget, fallbackView: EditorView = 'setting') => {
    resetSelections();
    applyDocRoute(route, fallbackView, {
      setActiveView,
      setBestiaryOnly,
      setSelectedAdventureId,
      setSelectedSceneId,
      setSelectedNpcId,
      setSelectedLocationId,
      setSelectedFactionId,
      setSelectedItemId,
      setSelectedArticleId,
      setSelectedSessionLogId,
      setSelectedPlayerCharacterId,
      setSelectedPlotId,
      setSelectedNoteId,
    });
    onSidebarClose();
  }, [resetSelections, onSidebarClose]);

  return {
    selectedAdventureId, selectedSceneId, selectedNpcId, selectedLocationId,
    selectedFactionId, selectedItemId, selectedArticleId, selectedSessionLogId,
    selectedPlayerCharacterId, selectedPlotId, selectedNoteId, askedLead,
    navStack, activeView, activeGenerator, bestiaryOnly, recentItems,
    selectedAdventure, selectedScene, selectedNpc, selectedLocation,
    selectedFaction, selectedItem, selectedArticle, selectedSessionLog,
    selectedPlayerCharacter, selectedPlot, selectedNote,
    breadcrumbSegments,
    handleSelect, handleSelectView, handleGoBack, handleEntityNavigate,
    applyRouteSelection,
    pushNavStack, resetSelections, trackRecentItem, setActiveGenerator, setBestiaryOnly,
    setSelectedAdventureId, setSelectedSceneId, setSelectedNpcId, setSelectedLocationId,
    setSelectedFactionId, setSelectedItemId, setSelectedArticleId, setSelectedSessionLogId,
    setSelectedPlayerCharacterId, setSelectedPlotId, setSelectedNoteId, setActiveView,
  };
}
