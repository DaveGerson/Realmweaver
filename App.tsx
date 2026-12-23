
import React, { FC, useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef, useSyncExternalStore, Suspense } from 'react';
import { WelcomeScreen } from './components/views/WelcomeScreen';
import { CampaignCreator } from './components/views/CampaignCreator';
import { FirstCampaignWizard } from './components/views/FirstCampaignWizard';
import { CrossCampaignDashboard } from './components/views/CrossCampaignDashboard';
import { Header } from './components/layout/Header';
import { CampaignSidebar } from './components/layout/CampaignSidebar';
import { ConflictBanner, BackupRecoveryBanner } from './components/layout/StatusBanners';
import { DRAWER_MEDIA_QUERY, useMediaQuery } from './components/layout/useMediaQuery';
import type { ExportEntityCounts } from './components/dialogs/ExportModal';
import type { CommandPaletteEntityType } from './components/common/CommandPalette';
import type { BatchAddData, EditorView, GeneratorType } from './types/index';
import type { SourceNote } from './components/dialogs/BringInText';
import { keepAsNote } from './components/dialogs/keepAsNote';

// Loaded when first needed, so the front pages open with a small bundle.
const ViewRouter = React.lazy(() => import('./components/layout/ViewRouter').then(m => ({ default: m.ViewRouter })));
const DmCoach = React.lazy(() => import('./components/dialogs/DmCoach').then(m => ({ default: m.DmCoach })));
const EvocationWizard = React.lazy(() => import('./components/dialogs/EvocationWizard').then(m => ({ default: m.EvocationWizard })));
const WorldSimulationWizard = React.lazy(() => import('./components/dialogs/WorldSimulationWizard').then(m => ({ default: m.WorldSimulationWizard })));
const ExportModal = React.lazy(() => import('./components/dialogs/ExportModal').then(m => ({ default: m.ExportModal })));
const ContinuityChecker = React.lazy(() => import('./components/dialogs/ContinuityChecker').then(m => ({ default: m.ContinuityChecker })));
import { RealmChatWidget } from './components/RealmChat/RealmChatWidget';
import { forgetConversation } from './components/RealmChat/conversations';
import { Breadcrumbs } from './components/common/Breadcrumbs';
import { CommandPalette } from './components/common/CommandPalette';
import { LoadingState } from './components/common/LoadingState';
import { KeyboardShortcutsHelp } from './components/common/KeyboardShortcutsHelp';
import { campaignService } from './services/campaignService';
import { buildCampaignContext } from './services/contextBuilder';
import { exportCampaignAsJson, exportCampaignAsObsidian } from './services/importExportService';
import { analyzeWritingStyle } from './services/aiService';
import { matchShortcut } from './utils/keyboardShortcuts';
import { runSmokeTests } from './smokeTest';
import { useToast } from '@/hooks/useToast';
import { useContinuityCount } from '@/hooks/useContinuityCount';
import { useModalState } from '@/hooks/useModalState';
import { useEntitySelection } from '@/hooks/useEntitySelection';
import { useTitleFirst } from '@/hooks/useTitleFirst';
import { useUrlNavigation } from '@/hooks/useUrlNavigation';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { noteOpened } from '@/utils/lastOpened';
import { applyPageLightToDocument, usePageLight } from '@/utils/pageLight';
import { isPlayableSession } from '@/utils/partyKnowledge';
import { countPicturesLeftBehind } from '@/utils/recordPictures';
import { releaseTitle } from '@/utils/titleFirst';
import { syncUiStyleToDocument, useUiStyle } from '@/utils/uiStyle';

const App: FC = () => {
  const { campaigns, activeCampaignId, appStatus, saveStatus, lastSavedAt, conflictDetected, recoveredFromBackup } = useSyncExternalStore(
    campaignService.subscribe,
    campaignService.getState
  );

  const uiStyle = useUiStyle();
  const light = usePageLight();
  // Menus and dialogs render outside this tree, so the document carries the look too.
  useLayoutEffect(() => {
    syncUiStyleToDocument(uiStyle);
    applyPageLightToDocument(light);
  }, [uiStyle, light]);

  const { addToast } = useToast();
  const [isMockMode, setIsMockMode] = useState(true);
  // Holds template data loaded in CampaignCreator; imported once campaign transitions to 'editing'
  const [pendingTemplateData, setPendingTemplateData] = useState<Record<string, unknown> | null>(null);
  // Template picked on the Welcome screen; CampaignCreator auto-loads it on mount.
  const [initialTemplateId, setInitialTemplateId] = useState<string | null>(null);
  // Welcome-screen "Lazy DM" path: once the new campaign exists, land on Tonight's Table.
  const [landOnTonight, setLandOnTonight] = useState(false);
  const [sidebarExpandAll, setSidebarExpandAll] = useState(false);

  const activeCampaign = useMemo(
    () => campaigns.find(c => c.id === activeCampaignId),
    [campaigns, activeCampaignId]
  );
  const otherCampaigns = useMemo(() => campaigns.filter(c => c.id !== activeCampaignId), [campaigns, activeCampaignId]);
  const isOfficialSetting = activeCampaign?.settingType === 'official';

  const modals = useModalState();
  const {
    isCoachOpen, isWizardOpen, wizardTakesText, isWorldSimOpen, isFirstCampaignWizardOpen,
    isExportModalOpen, isContinuityCheckerOpen, isShortcutsHelpOpen,
    isCommandPaletteOpen, paletteWords, isSidebarOpen,
    setIsCoachOpen, setIsWizardOpen, setIsWorldSimOpen, setIsFirstCampaignWizardOpen,
    setIsExportModalOpen, setIsContinuityCheckerOpen, setIsSidebarOpen,
    setIsShortcutsHelpOpen, setIsCommandPaletteOpen,
    toggleCoach, toggleWizard, bringInText, toggleWorldSim, toggleSidebar,
    toggleCommandPalette, searchEverything, toggleShortcutsHelp, toggleContinuityChecker,
    closeTopModal,
  } = modals;

  const sel = useEntitySelection({
    activeCampaign,
    onSidebarClose: () => setIsSidebarOpen(false),
  });
  const {
    selectedAdventureId, selectedSceneId, selectedNpcId, selectedLocationId,
    selectedFactionId, selectedItemId, selectedArticleId, selectedSessionLogId,
    selectedPlayerCharacterId, selectedPlotId, selectedNoteId, askedLead,
    navStack, activeView, activeGenerator, bestiaryOnly, recentItems,
    selectedAdventure, selectedScene, selectedNpc, selectedLocation,
    selectedFaction, selectedItem, selectedArticle, selectedSessionLog,
    selectedPlayerCharacter, selectedPlot, selectedNote,
    breadcrumbSegments,
    handleSelect, handleSelectView, handleGoBack, handleEntityNavigate,
    resetSelections, setActiveGenerator, setBestiaryOnly, applyRouteSelection,
    setSelectedAdventureId, setSelectedSceneId, setSelectedNpcId,
    setSelectedLocationId, setSelectedFactionId, setSelectedItemId,
    setSelectedArticleId, setSelectedSessionLogId,
    setSelectedPlayerCharacterId, setSelectedPlotId, setSelectedNoteId, setActiveView,
  } = sel;

  // Below md the sidebar is an off-screen drawer. Closed, it is `inert`: out of the tab order and of a screen reader.
  const drawerHidden = useMediaQuery(DRAWER_MEDIA_QUERY) && !isSidebarOpen;
  const titleUp = useTitleFirst({ appStatus, activeCampaignId });

  // Opening another campaign lands on its front door, with nothing of the last one selected.
  const openCampaign = useCallback((id: string) => {
    releaseTitle();
    resetSelections();
    setActiveView('tonight');
    campaignService.selectCampaign(id);
  }, [resetSelections, setActiveView]);

  // The library's order: when each campaign was last open here.
  useEffect(() => {
    if (activeCampaignId && !titleUp) noteOpened(activeCampaignId);
  }, [activeCampaignId, titleUp]);

  // --- Effects ---

  // runSmokeTests is dev-only and now gated behind an explicit
  // VITE_RUN_SMOKE_TESTS opt-in inside smokeTest.ts itself (so a plain
  // `npm run dev` never runs it), but this effect's dependency array still
  // included `isMockMode` — so a developer who HAS opted in and then flips
  // the Mock Mode switch mid-session re-runs the whole suite against the
  // real provider (~21 live generation/chat calls) and re-wipes the campaign
  // save keys. Hold isMockMode in a ref and run the effect once on mount.
  const isMockModeRef = useRef(isMockMode);
  isMockModeRef.current = isMockMode;
  useEffect(() => {
    // Dev-only: never let this run against a real user's saved campaigns/API calls.
    if (!import.meta.env.DEV) return;
    runSmokeTests(isMockModeRef.current).catch(err => console.error('Smoke tests failed:', err));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // appStatus can be 'editing' with an
  // activeCampaignId that no longer resolves to a campaign — e.g. a cross-tab
  // storage-conflict reload replaces `campaigns` with a snapshot that no
  // longer contains the campaign this tab was editing, or an id survives a
  // deletion race. Recover instead of leaving the 'editing' case with nothing
  // to render: bounce back to the campaign selector as soon as that state is
  // observed.
  useEffect(() => {
    if (appStatus === 'editing' && !activeCampaign) {
      campaignService.switchToCampaignSelector();
    }
  }, [appStatus, activeCampaign]);

  // A Welcome-screen template pick applies to the creator it opened, only once.
  useEffect(() => {
    if (appStatus !== 'welcome' && appStatus !== 'creating') {
      setInitialTemplateId(null);
    }
  }, [appStatus]);

  // Lazy DM on-ramp from the Welcome screen: route the freshly created
  // campaign to Tonight's Table (prep in 15 minutes / go straight to the table).
  useEffect(() => {
    if (!landOnTonight) return;
    if (appStatus === 'editing' && activeCampaign) {
      setActiveView('tonight');
      setLandOnTonight(false);
    } else if (appStatus !== 'welcome' && appStatus !== 'creating') {
      setLandOnTonight(false);
    }
  }, [landOnTonight, appStatus, activeCampaign, setActiveView]);

  // When campaign transitions to 'editing' with pending template data, bulk-import the entities
  useEffect(() => {
    if (appStatus === 'editing' && pendingTemplateData) {
      campaignService.importTemplateData(pendingTemplateData);
      setPendingTemplateData(null);
    }
  }, [appStatus, pendingTemplateData]);

  // Auto-show First Campaign Wizard for new empty campaigns.
  //
  // Gated on pendingTemplateData === null so that when a template import
  // lands in the commit right after campaign creation, this effect waits for
  // the import to land instead of judging emptiness against the pre-import
  // snapshot.
  //
  // watching the entity counts to catch
  // the just-imported case also meant the effect kept re-evaluating for the
  // rest of the campaign's life — a GM emptying out a template campaign's
  // starter cast later would make the wizard pop open again. `autoWizardRef`
  // records that this campaign has already had its one auto-open decision
  // made, so the check below only ever fires once per campaign id (right
  // after creation / template import lands), never again afterwards.
  const autoWizardRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (pendingTemplateData !== null) {
      setIsFirstCampaignWizardOpen(false);
      return;
    }
    if (!activeCampaign) {
      setIsFirstCampaignWizardOpen(false);
      return;
    }
    if (autoWizardRef.current.has(activeCampaign.id)) {
      // Already made the one auto-open decision for this campaign — do not
      // reopen just because its entity counts changed afterward.
      return;
    }
    autoWizardRef.current.add(activeCampaign.id);
    // The Welcome screen's Lazy DM path promises "prep in 15 minutes" and
    // lands on Tonight's Table — don't bury that under the full 5-step
    // world-building wizard. (landOnTonight is still true in this commit:
    // the effect above clears it via setState, visible next render.)
    if (
      !landOnTonight &&
      !activeCampaign.wizardDismissed &&
      activeCampaign.npcs.length === 0 &&
      activeCampaign.adventures.length === 0 &&
      activeCampaign.locations.length === 0
    ) {
      setIsFirstCampaignWizardOpen(true);
    } else {
      setIsFirstCampaignWizardOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- landOnTonight is read at decision time only
  }, [activeCampaign, pendingTemplateData]);

  // Global keyboard shortcut handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // A handler closer to the target that already consumed the keystroke
      // (e.g. RunningLog claiming "/" to focus its note field) wins —
      // mirrors the DialogShell Escape contract in components/CLAUDE.md.
      if (e.defaultPrevented) return;
      const action = matchShortcut(e);
      if (!action) return;
      // Escape is only claimed when it closed something here, so a panel that listens for it itself still gets it.
      if (action === 'close') {
        if (closeTopModal()) e.preventDefault();
        return;
      }
      e.preventDefault();
      switch (action) {
        case 'search':
          toggleCommandPalette();
          break;
        case 'new-entity':
          resetSelections();
          break;
        case 'save':
          campaignService.saveCampaign();
          break;
        case 'help':
          toggleShortcutsHelp();
          break;
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isCommandPaletteOpen, isShortcutsHelpOpen, isContinuityCheckerOpen, isCoachOpen, isWizardOpen, isWorldSimOpen, isExportModalOpen]);

  // Auto-generate style profile once entity count crosses 5 and no profile exists yet.
  const styleAnalysisInFlightRef = useRef(false);
  useEffect(() => {
    // Not under the title: nothing is open yet, and the analysis is an AI call.
    if (!activeCampaign || titleUp) return;
    if (activeCampaign.styleProfile) return;
    // Only a real analysis may set the profile: mock mode returns a canned
    // text that ignores the samples, and since the effect never re-runs once
    // styleProfile is set, persisting it would silently steer every later
    // real-mode generation with a voice the GM never wrote.
    if (isMockMode) return;
    const totalEntities =
      activeCampaign.npcs.length + activeCampaign.locations.length +
      activeCampaign.factions.length + activeCampaign.items.length +
      activeCampaign.articles.length + activeCampaign.adventures.length;
    if (totalEntities < 5) return;
    const samples: string[] = [
      ...activeCampaign.npcs.slice(0, 10).map(n => n.description).filter(Boolean),
      ...activeCampaign.locations.slice(0, 5).map(l => l.description).filter(Boolean),
      ...activeCampaign.adventures.slice(0, 3).map(a => a.hook).filter(Boolean),
    ] as string[];
    if (samples.length === 0) return;
    // One analysis at a time — creating entities while a request is pending
    // re-fires this effect and would stack duplicate live AI calls.
    if (styleAnalysisInFlightRef.current) return;
    styleAnalysisInFlightRef.current = true;
    const campaignId = activeCampaign.id;
    analyzeWritingStyle(samples, isMockMode, campaignContext)
      // The answer is for this campaign, whichever one is open when it arrives.
      .then(profile => { if (profile) campaignService.inDocument(campaignId, () => campaignService.setStyleProfile(profile)); })
      .catch(err => console.warn('[StyleMatching] Auto-analysis failed:', err))
      .finally(() => { styleAnalysisInFlightRef.current = false; });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeCampaign?.id,
    activeCampaign?.styleProfile,
    isMockMode,
    titleUp,
    (activeCampaign?.npcs.length ?? 0) +
      (activeCampaign?.locations.length ?? 0) +
      (activeCampaign?.factions.length ?? 0) +
      (activeCampaign?.items.length ?? 0) +
      (activeCampaign?.articles.length ?? 0) +
      (activeCampaign?.adventures.length ?? 0),
  ]);

  const continuityIssueCount = useContinuityCount(activeCampaign, isContinuityCheckerOpen);

  // --- Campaign context (AI generation) ---
  const campaignContext = useMemo(() => {
    if (!activeCampaign) return undefined;
    return buildCampaignContext({
      variant: 'generation',
      campaign: activeCampaign,
      activeSceneId: activeCampaign.activeSceneId,
      activeSessionId: activeCampaign.activeSessionId,
    });
  }, [activeCampaign]);

  // --- Active scene NPC IDs for DM Coach NPC grouping (H16) ---
  const activeSceneNpcIds = useMemo(() => {
    if (!activeCampaign?.activeSceneId) return [];
    const adventure = activeCampaign.adventures.find(a =>
        a.scenes.some(s => s.id === activeCampaign.activeSceneId)
    );
    const scene = adventure?.scenes.find(s => s.id === activeCampaign.activeSceneId);
    return scene?.npcIds ?? [];
  }, [activeCampaign?.activeSceneId, activeCampaign?.adventures]);

  // --- DM Coach context — includes current user selection for richer in-session help ---
  const coachContext = useMemo(() => {
    if (!activeCampaign) return '';
    return buildCampaignContext({
      variant: 'coach',
      campaign: activeCampaign,
      activeSceneId: activeCampaign.activeSceneId,
      activeSessionId: activeCampaign.activeSessionId,
      focusSelection: {
        selectedNpcId,
        selectedLocationId,
        selectedSceneId,
        selectedAdventureId,
      },
    });
  }, [activeCampaign, activeCampaign?.activeSceneId, activeCampaign?.activeSessionId, selectedNpcId, selectedLocationId, selectedSceneId, selectedAdventureId]);

  // --- Campaign-level handlers ---

  const handleImportCampaign = async (file: File) => {
    try {
      const { title, warnings } = await campaignService.importCampaign(file);
      if (warnings.length === 0) {
        addToast(`Campaign "${title}" imported successfully!`, 'success');
      } else {
        // firing one addToast
        // per warning plus a summary toast raced hooks/useToast.ts's
        // MAX_TOASTS = 3 cap (oldest evicted first), silently dropping the
        // earliest — often most important — warnings (e.g. "N NPC(s) were
        // removed…") from the DOM. Aggregate into a single toast that always
        // carries the full warning text, so the 3-toast cap can never evict
        // one.
        addToast(
          `Campaign "${title}" imported with ${warnings.length} warning${warnings.length === 1 ? '' : 's'}: ${warnings.join(' ')}`,
          'info'
        );
      }
    } catch (error) {
      console.error('Import failed:', error);
      addToast(`Import failed: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
    }
  };

  const handleImportPC = (file: File): Promise<string> => {
    return new Promise<string>((resolve, reject) => {
      // The AI proxy rejects bodies over ~4MB; base64 inflates by ~33%, so
      // refuse early with a clear message instead of a server-side failure.
      const MAX_PDF_BYTES = 3 * 1024 * 1024;
      if (file.size > MAX_PDF_BYTES) {
        reject(new Error(`PDF is too large (${(file.size / 1024 / 1024).toFixed(1)}MB). Maximum supported size is 3MB.`));
        return;
      }
      const reader = new FileReader();
      reader.onload = async (event) => {
        if (event.target?.result) {
          try {
            const base64 = (event.target.result as string).split(',')[1];
            const newId = await campaignService.createPlayerCharacterFromPdf(base64, isMockMode);
            resolve(newId);
          } catch (err) {
            reject(err);
          }
        } else {
          reject(new Error('Could not read file.'));
        }
      };
      reader.onerror = () => reject(new Error('Error reading file.'));
      reader.readAsDataURL(file);
    });
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleAddEntityFromChat = (type: string, data: any) => {
    switch (type) {
      case 'npc': { const npcId = campaignService.createNpc(data); handleSelect('npc', npcId); break; }
      case 'location': { const locId = campaignService.createLocation(data); handleSelect('location', locId); break; }
      case 'faction': { const facId = campaignService.createFaction(data); handleSelect('faction', facId); break; }
      case 'item': { const itemId = campaignService.createItem(data); handleSelect('item', itemId); break; }
      case 'article': { const artId = campaignService.createArticle(data); handleSelect('article', artId); break; }
      case 'adventure': { const advId = campaignService.createFullAdventure(data); handleSelect('adventure', advId); break; }
      default: console.warn('Unknown entity type from chat:', type);
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleUpdateEntityFromChat = (type: string, id: string, data: any) => {
    switch (type) {
      case 'npc': campaignService.updateNpc(id, data); break;
      case 'location': campaignService.updateLocation(id, data); break;
      case 'faction': campaignService.updateFaction(id, data); break;
      case 'item': campaignService.updateItem(id, data); break;
      case 'article': campaignService.updateArticle(id, data); break;
      case 'adventure': campaignService.updateAdventure(id, data); break;
      default: console.warn('Unknown entity type update from chat:', type);
    }
  };

  // Stable prop identities for CampaignSidebar — recomputed only when the
  // underlying selection values change, so an unrelated store update (e.g.
  // typing in an entity editor) doesn't force the sidebar to recompute every
  // filtered entity list on every keystroke.
  const sidebarSelectedIds = useMemo(() => ({
    adventure: selectedAdventureId,
    scene: selectedSceneId,
    npc: selectedNpcId,
    location: selectedLocationId,
    faction: selectedFactionId,
    item: selectedItemId,
    article: selectedArticleId,
    sessionLog: selectedSessionLogId,
    playerCharacter: selectedPlayerCharacterId,
    plot: selectedPlotId,
    note: selectedNoteId,
  }), [
    selectedAdventureId, selectedSceneId, selectedNpcId, selectedLocationId,
    selectedFactionId, selectedItemId, selectedArticleId, selectedSessionLogId,
    selectedPlayerCharacterId, selectedPlotId, selectedNoteId,
  ]);

  useUrlNavigation({
    appStatus,
    campaigns,
    activeCampaignId,
    activeView,
    bestiaryOnly,
    held: titleUp,
    applyRouteSelection,
    selectedIds: useMemo(() => ({
      adventureId: selectedAdventureId, sceneId: selectedSceneId, npcId: selectedNpcId, locationId: selectedLocationId,
      factionId: selectedFactionId, itemId: selectedItemId, articleId: selectedArticleId, sessionLogId: selectedSessionLogId,
      playerCharacterId: selectedPlayerCharacterId, plotId: selectedPlotId, noteId: selectedNoteId,
    }), [
      selectedAdventureId, selectedSceneId, selectedNpcId, selectedLocationId, selectedFactionId, selectedItemId,
      selectedArticleId, selectedSessionLogId, selectedPlayerCharacterId, selectedPlotId, selectedNoteId,
    ]),
  });

  // Compact signature of the active entity selection, part of the view
  // ErrorBoundary's key below — see the comment at its render site.
  const selectionSignature = useMemo(
    () => Object.values(sidebarSelectedIds).filter(Boolean).join(':'),
    [sidebarSelectedIds]
  );

  const handleSelectRecent = useCallback(
    (type: CommandPaletteEntityType, id: string) => handleSelect(type as Parameters<typeof handleSelect>[0], id),
    [handleSelect]
  );
  const handleSelectPinned = useCallback(
    (type: string, id: string) => handleSelect(type as Parameters<typeof handleSelect>[0], id),
    [handleSelect]
  );
  const handleUnpinEntity = useCallback(
    (type: string, id: string) => campaignService.unpinEntity(type, id),
    []
  );
  // The sidebar's per-adventure "+" passes the adventure it just selected: that selection has not reached this
  // closure yet.
  const handleShowGenerator = useCallback((type: GeneratorType, adventureId?: string) => {
    if (type === 'scene' && !(adventureId ?? selectedAdventureId)) {
      addToast('Please select an adventure first to add a scene to it.', 'info');
      return;
    }
    setActiveGenerator(type);
  }, [selectedAdventureId, addToast, setActiveGenerator]);

  const handleGoLive = (sessionLogId: string) => {
    campaignService.goLive(sessionLogId);
    setActiveView('session-runner');
    resetSelections();
  };

  // The near-zero-prep on-ramp (docs/design/unstructured-play.md): mint a
  // freeform session and go straight to the table through the same goLive
  // path the prep wizard uses.
  const handleQuickStart = () => {
    const sessionLogId = campaignService.createFreeformSession();
    if (!sessionLogId) return;
    handleGoLive(sessionLogId);
  };

  const handleEndSession = () => {
    campaignService.endSession();
    setActiveView('session-logs');
    resetSelections();
  };

  // --- App content switch ---

  const startCampaign = ({ templateId = null, lazy = false }: { templateId?: string | null; lazy?: boolean } = {}) => {
    releaseTitle();
    setInitialTemplateId(templateId);
    setLandOnTonight(lazy);
    // A campaign that is open stays open underneath, so leaving the creator goes back to it.
    campaignService.startNewCampaignCreation();
  };
  const leaveCreator = () => {
    setInitialTemplateId(null);
    setLandOnTonight(false);
    if (activeCampaign) campaignService.selectCampaign(activeCampaign.id);
    else if (campaigns.length > 0) campaignService.switchToCampaignSelector();
    else campaignService.showWelcome();
  };
  const showLibrary = () => {
    releaseTitle();
    campaignService.switchToCampaignSelector();
  };

  /** The title page. Someone returning finds the way back to the campaign they had open first. */
  const welcome = (returning = false) => (
    <WelcomeScreen
      light={light}
      onStart={() => startCampaign()}
      onStartFromTemplate={(templateId) => startCampaign({ templateId })}
      onStartLazy={() => startCampaign({ lazy: true })}
      onImportCampaign={(file) => {
        releaseTitle();
        void handleImportCampaign(file);
      }}
      isMockMode={isMockMode}
      returning={returning
        ? {
            back: activeCampaign && { title: activeCampaign.title, onOpen: () => openCampaign(activeCampaign.id) },
            onOpenLibrary: showLibrary,
          }
        : undefined}
    />
  );

  function addWizardSelection(id: string, data: BatchAddData, kept?: SourceNote) {
    const count = data.npcs.length + data.locations.length + data.factions.length + data.items.length + data.adventures.length;
    const note = campaignService.inDocument(id, () => {
      const made = campaignService.batchAddToCampaign(data);
      return kept && campaignService.keepSourceNote(kept, made);
    });
    setIsWizardOpen(false);
    const records = `${count} ${count === 1 ? 'record' : 'records'} added`;
    if (note) addToast(`${count ? `${records}. ` : ''}Your text is in Notes as “${note}”.`, 'success');
    else if (count) addToast(`${records} to your campaign!`, 'success');
  }

  /** The command palette's pages: the bestiary is the people page with its filter on. */
  const goToPage = (page: string) => {
    handleSelectView((page === 'bestiary' ? 'npcs' : page) as EditorView);
    if (page === 'bestiary') setBestiaryOnly(true);
  };

  const openStarterWizard = () => setIsFirstCampaignWizardOpen(true);

  const dismissStarterWizard = () => {
    if (activeCampaign) campaignService.inDocument(activeCampaign.id, () => campaignService.dismissWizard());
    setIsFirstCampaignWizardOpen(false);
  };

  const finishStarterWizard = (view: 'npcs' | 'adventures') => {
    setIsFirstCampaignWizardOpen(false);
    setSidebarExpandAll(true);
    // The wizard's save has just put its adventure last.
    const adventure = view === 'adventures' ? activeCampaign?.adventures.at(-1) : undefined;
    if (adventure) handleSelect('adventure', adventure.id);
    else handleSelectView(view);
  };

  const appContent = () => {
    if (titleUp) return welcome(true);
    switch (appStatus) {
      case 'welcome':
        return welcome();
      case 'creating':
        return (
          <CampaignCreator
            initialTemplateId={initialTemplateId ?? undefined}
            onCreateCampaign={campaignService.createCampaign}
            onTemplateSelected={(templateData) => setPendingTemplateData(templateData)}
            onCancel={leaveCreator}
          />
        );
      case 'selecting':
        return (
          <CrossCampaignDashboard
            campaigns={campaigns}
            light={light}
            onSwitchCampaign={openCampaign}
            onCreateCampaign={() => campaignService.prepareNewCampaign()}
            onDuplicateCampaign={(id) => campaignService.duplicateCampaign(id)}
            onDeleteCampaign={(id) => {
              campaignService.deleteCampaign(id);
              // RealmChat's drafts hold copies of its records.
              forgetConversation(id);
            }}
            onStartTable={(id, table) => {
              if (campaignService.startTable(id, table)) addToast(`"${table.title}" is ready. Add its characters to begin.`, 'success');
            }}
          />
        );
      case 'loading':
        return <LoadingState size="screen" label="Loading RealmWeaver…" />;
      case 'editing':
        if (activeCampaign) {
          return (
            <>
              <Header
                activeCampaign={activeCampaign}
                isMockMode={isMockMode}
                onToggleMockMode={() => setIsMockMode(p => !p)}
                onToggleCoach={toggleCoach}
                onToggleWizard={toggleWizard}
                onToggleWorldSim={toggleWorldSim}
                onToggleContinuityChecker={toggleContinuityChecker}
                continuityIssueCount={continuityIssueCount}
                onSaveCampaign={campaignService.saveCampaign}
                onAllCampaigns={campaignService.switchToCampaignSelector}
                campaigns={campaigns}
                onSelectCampaign={openCampaign}
                onCreateNew={campaignService.startNewCampaignCreation}
                onImportCampaign={handleImportCampaign}
                onShowExportModal={() => setIsExportModalOpen(true)}
                onToggleSidebar={toggleSidebar}
                isSidebarOpen={isSidebarOpen}
                sidebarId="campaign-drawer"
                onShowShortcutsHelp={toggleShortcutsHelp}
                onOpenCommandPalette={toggleCommandPalette}
                saveStatus={saveStatus}
                lastSavedAt={lastSavedAt}
              />
              <div className="flex-1 flex overflow-hidden relative">
                {/* Mobile Sidebar Overlay */}
                {isSidebarOpen && (
                  <div
                    className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px] z-[65] md:hidden animate-in fade-in duration-200"
                    onClick={() => setIsSidebarOpen(false)}
                  />
                )}

                {/* Sidebar Container */}
                <div
                  id="campaign-drawer"
                  data-workspace-drawer=""
                  inert={drawerHidden}
                  className={`
                  fixed inset-y-0 left-0 z-[70] w-72 bg-slate-950/95 backdrop-blur-xl border-r border-white/[0.06] shadow-float transform transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] flex-shrink-0
                  md:relative md:z-auto md:translate-x-0 md:h-auto md:inset-y-auto md:bg-slate-950/35 md:backdrop-blur-none md:shadow-none
                  ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}
                `}>
                  <CampaignSidebar
                    campaign={activeCampaign}
                    activeView={activeView}
                    onSelectView={handleSelectView}
                    selectedIds={sidebarSelectedIds}
                    onSelect={handleSelect}
                    recentItems={recentItems}
                    onSelectRecent={handleSelectRecent}
                    pinnedEntities={activeCampaign?.pinnedEntities}
                    onSelectPinned={handleSelectPinned}
                    onUnpin={handleUnpinEntity}
                    onShowGenerator={handleShowGenerator}
                    onReorderScene={campaignService.reorderScene}
                    onSetDmStyle={campaignService.setDmStyle}
                    onSetFeatureOverride={campaignService.setFeatureOverride}
                    onClearFeatureOverride={campaignService.clearFeatureOverride}
                    onSearchAll={searchEverything}
                    expandAllSections={sidebarExpandAll}
                  />
                </div>

                {/* A column: the breadcrumb bar, then the view in the height that is left. Views that scroll for
                    themselves (editors, Combat, the World Graph) fit it exactly; taller pages scroll main. */}
                <main data-workspace-main="" className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden text-slate-100 relative w-full">
                  {activeView !== 'session-runner' && (
                    <Breadcrumbs
                      segments={breadcrumbSegments}
                      canGoBack={navStack.length > 0}
                      onGoBack={handleGoBack}
                    />
                  )}
                  {/*
                    The key forces the boundary to remount (clearing any caught
                    error) when the sidebar navigates to a different view — or
                    to a different entity within the same view. Without the
                    selection signature, an editor throwing for entity A left
                    the fallback stuck on screen while the GM clicked sibling
                    entity B (same view, same key, no remount), making every
                    sidebar click look dead.
                  */}
                  <div className="min-h-0 flex-1">
                  <ErrorBoundary key={`${activeCampaign.id}:${activeView}:${selectionSignature}`}>
                    <Suspense fallback={<LoadingState size="panel" label="Opening…" />}>
                    <ViewRouter
                      light={light}
                      campaign={activeCampaign}
                      otherCampaigns={otherCampaigns}
                      activeView={activeView}
                      activeGenerator={activeGenerator}
                      isOfficialSetting={isOfficialSetting}
                      isMockMode={isMockMode}
                      campaignContext={campaignContext}
                      selectedAdventure={selectedAdventure}
                      selectedScene={selectedScene}
                      selectedNpc={selectedNpc}
                      selectedLocation={selectedLocation}
                      selectedFaction={selectedFaction}
                      selectedItem={selectedItem}
                      selectedArticle={selectedArticle}
                      selectedSessionLog={selectedSessionLog}
                      selectedPlayerCharacter={selectedPlayerCharacter}
                      selectedPlot={selectedPlot}
                      selectedNote={selectedNote}
                      onEndSession={handleEndSession}
                      onOpenCoach={() => setIsCoachOpen(true)}
                      onNavigate={handleEntityNavigate}
                      onResetSelections={resetSelections}
                      onSetActiveView={setActiveView}
                      onSetActiveGenerator={setActiveGenerator}
                      onSetSelectedAdventureId={setSelectedAdventureId}
                      onSetSelectedSceneId={setSelectedSceneId}
                      onSetSelectedNpcId={setSelectedNpcId}
                      onSetSelectedLocationId={setSelectedLocationId}
                      onSetSelectedFactionId={setSelectedFactionId}
                      onSetSelectedItemId={setSelectedItemId}
                      onSetSelectedArticleId={setSelectedArticleId}
                      onSetSelectedSessionLogId={setSelectedSessionLogId}
                      onSetSelectedPlayerCharacterId={setSelectedPlayerCharacterId}
                      onSetSelectedPlotId={setSelectedPlotId}
                      onSetSelectedNoteId={setSelectedNoteId}
                      onGoLive={handleGoLive}
                      onQuickStart={handleQuickStart}
                      onDraftStarter={openStarterWizard}
                      onBringInText={bringInText}
                      askedLead={askedLead}
                      bestiaryOnly={bestiaryOnly}
                      onSetBestiaryOnly={setBestiaryOnly}
                      onImportPC={handleImportPC}
                      onAddToast={addToast}
                    />
                    </Suspense>
                  </ErrorBoundary>
                  </div>
                </main>

                {/* RealmChat: its launcher docks into the header (RealmChat/launcherSlot.tsx) */}
                <RealmChatWidget
                  campaign={activeCampaign}
                  onAddToCampaign={handleAddEntityFromChat}
                  onUpdateCampaign={handleUpdateEntityFromChat}
                  isMockMode={isMockMode}
                  onNavigate={handleEntityNavigate}
                />

                {isFirstCampaignWizardOpen && (
                  <ErrorBoundary>
                    <FirstCampaignWizard
                      key={activeCampaign.id}
                      worldSetting={activeCampaign.setting || ''}
                      officialSetting={activeCampaign.settingType === 'official' ? activeCampaign.officialSetting : undefined}
                      campaignContext={campaignContext}
                      isMockMode={isMockMode}
                      onDismiss={dismissStarterWizard}
                      onComplete={finishStarterWizard}
                    />
                  </ErrorBoundary>
                )}

                {isCoachOpen && (
                  <ErrorBoundary>
                    <Suspense fallback={null}>
                      {/*
                        Coach results reach the session log only through the
                        explicit "Send to notes" action. Auto-logging every
                        generation via onResultGenerated wrote the same
                        addAutoEvent entry, so a result the DM then sent was
                        recorded twice. addAutoEvent returns whether a live
                        session actually received the note, which drives the
                        coach's sent/no-session feedback.
                      */}
                      <DmCoach
                        key={activeCampaign.id}
                        campaign={activeCampaign}
                        activeContext={coachContext}
                        activeSceneNpcIds={activeSceneNpcIds}
                        onClose={() => setIsCoachOpen(false)}
                        onSendToNotes={(content) => campaignService.addAutoEvent('coach-used', content)}
                        onSaveAsNote={(title, content) => keepAsNote(activeCampaign.id, title, content)}
                        isMockMode={isMockMode}
                        onNavigate={handleEntityNavigate}
                      />
                    </Suspense>
                  </ErrorBoundary>
                )}

                {isWizardOpen && (
                  <ErrorBoundary>
                    <Suspense fallback={null}>
                      <EvocationWizard
                        key={activeCampaign.id}
                        campaign={activeCampaign}
                        initialMode={wizardTakesText ? 'ingest' : 'simple'}
                        onClose={() => setIsWizardOpen(false)}
                        onAddToCampaign={(data, kept) => addWizardSelection(activeCampaign.id, data, kept)}
                        isMockMode={isMockMode}
                      />
                    </Suspense>
                  </ErrorBoundary>
                )}

                {isWorldSimOpen && (
                  <ErrorBoundary>
                    <Suspense fallback={null}>
                      <WorldSimulationWizard
                        key={activeCampaign.id}
                        campaign={activeCampaign}
                        isMockMode={isMockMode}
                        onClose={() => setIsWorldSimOpen(false)}
                        onApplyEvents={(_events) => { setIsWorldSimOpen(false); }}
                      />
                    </Suspense>
                  </ErrorBoundary>
                )}

                {isExportModalOpen && (
                  <ErrorBoundary>
                    <Suspense fallback={null}>
                      <ExportModal
                        campaignTitle={activeCampaign.title}
                        onClose={() => setIsExportModalOpen(false)}
                        onExportJson={() => exportCampaignAsJson(activeCampaign)}
                        onExportObsidian={() => exportCampaignAsObsidian(activeCampaign)}
                        entityCounts={{
                          npcs: activeCampaign.npcs.length,
                          locations: activeCampaign.locations.length,
                          factions: activeCampaign.factions.length,
                          items: activeCampaign.items.length,
                          adventures: activeCampaign.adventures.length,
                          articles: activeCampaign.articles.length,
                          sessionLogs: (activeCampaign.sessionLogs ?? []).filter(isPlayableSession).length,
                          plots: (activeCampaign.plots ?? []).length,
                          playerCharacters: (activeCampaign.playerCharacters ?? []).length,
                          secrets: (activeCampaign.secrets ?? []).length,
                          notes: (activeCampaign.notes ?? []).length,
                          pictures: countPicturesLeftBehind(activeCampaign),
                        } satisfies ExportEntityCounts}
                      />
                    </Suspense>
                  </ErrorBoundary>
                )}

                {isContinuityCheckerOpen && (
                  <ErrorBoundary>
                    <Suspense fallback={null}>
                      <ContinuityChecker
                        key={activeCampaign.id}
                        campaign={activeCampaign}
                        onNavigate={handleEntityNavigate}
                        onClose={() => setIsContinuityCheckerOpen(false)}
                      />
                    </Suspense>
                  </ErrorBoundary>
                )}

                <ErrorBoundary>
                  <KeyboardShortcutsHelp
                    isOpen={isShortcutsHelpOpen}
                    onClose={() => setIsShortcutsHelpOpen(false)}
                  />
                </ErrorBoundary>

                <CommandPalette
                  isOpen={isCommandPaletteOpen}
                  initialQuery={paletteWords}
                  onClose={() => setIsCommandPaletteOpen(false)}
                  npcs={activeCampaign.npcs}
                  locations={activeCampaign.locations}
                  factions={activeCampaign.factions}
                  items={activeCampaign.items}
                  adventures={activeCampaign.adventures}
                  articles={activeCampaign.articles}
                  sessionLogs={activeCampaign.sessionLogs || []}
                  plots={activeCampaign.plots || []}
                  playerCharacters={activeCampaign.playerCharacters || []}
                  notes={activeCampaign.notes || []}
                  secrets={activeCampaign.secrets}
                  recentItems={recentItems}
                  onSelectNpc={(id) => handleSelect('npc', id)}
                  onSelectLocation={(id) => handleSelect('location', id)}
                  onSelectFaction={(id) => handleSelect('faction', id)}
                  onSelectItem={(id) => handleSelect('item', id)}
                  onSelectAdventure={(id) => handleSelect('adventure', id)}
                  onSelectArticle={(id) => handleSelect('article', id)}
                  onSelectSessionLog={(id) => handleSelect('session-log', id)}
                  onSelectPlot={(id) => handleSelect('plot', id)}
                  onSelectPlayerCharacter={(id) => handleSelect('player-character', id)}
                  onSelectScene={(id) => handleSelect('scene', id)}
                  onSelectNote={(id) => handleSelect('note', id)}
                  onSelectSecret={(id) => handleSelect('secret', id)}
                  onNavigateTo={goToPage}
                  onOpenCoach={() => setIsCoachOpen(true)}
                />
              </div>
            </>
          );
        }
        // activeCampaignId no longer resolves to a campaign (e.g. it vanished
        // from a cross-tab conflict snapshot). The effect above redirects to
        // the campaign selector; render a visible recovery state in the
        // meantime instead of a blank/black screen (finding #3).
        return <LoadingState size="screen" reveal={false} slowAfterMs={null} label="Campaign not found — returning to your campaigns…" />;
      default:
        return <div>Unhandled App Status</div>;
    }
  };

  return (
    <div
      data-workspace-shell=""
      data-ui-style={uiStyle}
      data-light={uiStyle === 'illustrated' ? light : undefined}
      data-folio-polarity={uiStyle === 'illustrated' ? light : undefined}
      className="h-dvh w-full overflow-hidden app-backdrop text-slate-100 flex flex-col font-sans antialiased"
    >
      {/*
        The conflict/recovery banners live at the root, not inside the
        'editing' branch: both flags are raised regardless of appStatus (the
        cross-tab `storage` listener, init()'s backup recovery), and while
        conflictDetected is set every save is silently dropped — so the banner
        must be visible and resolvable on the selector/welcome screens too.
      */}
      <ConflictBanner
        isOpen={conflictDetected}
        onResolve={(choice) => campaignService.resolveConflict(choice)}
      />
      <BackupRecoveryBanner
        isOpen={recoveredFromBackup}
        onDismiss={() => campaignService.dismissBackupRecoveryNotice()}
      />
      {appContent()}
    </div>
  );
};

export default App;
