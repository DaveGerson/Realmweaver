# High-Level Design Document: RealmWeaver

> **Last Updated:** 2026-08-14
> **Status:** Phases A through F complete, plus UX refactoring sprint, Claude migration, Phase 7 polish, and the 124-finding ship-readiness hardening pass (`docs/ship-readiness/remediation-plan.md`). Local-only SPA, fully functional.
> **See also:** `system-architecture.md` is the authoritative reference for runtime topology, the AI-proxy security posture, and the full component catalog.

---

## 1. System Overview

RealmWeaver is an AI-native campaign management tool for tabletop RPG Game Masters. It runs as a client-side single-page application (React 19 + Vite) with localStorage persistence. AI generation is powered by the Claude Code CLI (local development) or the Anthropic REST API (future production path).

### Core Responsibilities

| Concern | How It's Handled |
|---------|-----------------|
| **World Building** | AI-powered entity generation (NPCs, locations, factions, items, adventures, articles, plots) with campaign context injection |
| **Session Management** | Session Prep Wizard, Session Runner with scene advancement, running log, beats mode, voice capture |
| **In-Session Tools** | DM Coach (narrate, improvise, rollable tables, NPC roleplay), Combat Tracker, Dice Roller, Leads & Lore |
| **Navigation** | Entity cross-linking (EntityLink + QuickCard hover), backlinks ("Referenced By"), back stack, recent items, pinned favorites, command palette (Ctrl+K) |
| **World Intelligence** | Continuity Checker (8 rules), Plot Timeline, World Simulation Engine, Content Style Matching, Smart Context Builder (tiered, token-budget-aware) |
| **Smart Linking** | `services/linking/` matching engine behind `@mention` capture, template-import auto-linking, scene smart-link bar, link suggestions panel |
| **Onboarding** | First Campaign Wizard (5-step), 4 template campaigns, DM Style progressive disclosure (guided/standard/power) |
| **Persistence** | localStorage with debounced auto-save (2s debounce / 10s max wait / synchronous flush on page teardown), IndexedDB fallback on quota overflow, 3-slot rotating backups with startup recovery, cross-tab conflict detection, JSON import/export, Obsidian markdown export |
| **Cross-Campaign** | CrossCampaignDashboard with search/filter across all stored campaigns |

---

## 2. Architecture

```
+---------------------------------------------------------------------+
|                        React 19 SPA (Vite)                          |
+----------------+---------------------------+-------------------------+
|   Components   |   State Management        |   AI Services           |
|                |                           |                         |
|  Views         |  campaignService.ts       |  aiService.ts           |
|  Dashboards    |  +------------------+     |  (facade)               |
|  Editors       |  | Factory Store    |     |       |                 |
|  Generators    |  | + Immer          |     |       v                 |
|  Dialogs       |  | + Auto-save      |     |  ai/core.ts             |
|  Tools         |  |   (2s / 10s max) |     |  ai/realmWeaver.ts      |
|  RealmChat     |  | + Relationship   |     |  ai/dmCoach.ts          |
|  Visualizers   |  |   syncing        |     |  ai/realmChat.ts        |
|  StatusBanners |  | + Cascade delete |     |  ai/evocationWizard.ts  |
|                |  +--------+---------+     |  ai/worldSimulation.ts  |
|                |           |               |  ai/styleMatching.ts    |
|                |           v               |  ai/audioTranscription  |
|                |  storageService.ts        |  ai/mockService.ts      |
|                |  | localStorage           |       |                 |
|                |  | -> IndexedDB (quota)   |       v                 |
|                |  | + 3-slot backups       |  providers/             |
|                |  | + conflict events      |  claude-cli.ts (default)|
|                |                           |  anthropic-api.ts (stub)|
|                |  useSyncExternalStore()   |                         |
|                |  contextBuilder.ts        |                         |
|                |  continuityChecker.ts     |                         |
|                |  linking/ (match engine)  |                         |
+----------------+---------------------------+-------------------------+
|  Vite dev/preview server: vite-plugin-ai-proxy.ts (/api/ai/*)       |
+---------------------------------------------------------------------+
|           Claude CLI (local) / Anthropic API (future) / Mock        |
+---------------------------------------------------------------------+
```

### Key Architectural Patterns

1. **Factory-based external store** — `createCampaignStore()` returns a service object with Immer-powered immutable updates, debounced persistence, and `subscribe`/`getState` for React's `useSyncExternalStore`. `createCampaignStore({ persist: false })` gives tests an isolated, non-writing instance; `destroy()` tears down the listeners `init()` registered.

2. **Three-layer AI facade** — Components call `aiService.ts` (never `ai/` modules directly). The facade routes to mock or real implementations based on `isMockMode`. Real implementations use `ai/core.ts`, which delegates to the active provider via `providers/registry.ts`.

3. **Provider abstraction layer** — `providers/registry.ts` manages which AI backend is active. Default is `claude-cli` (Claude Code CLI via Vite proxy middleware). A stub `anthropic-api` provider is ready for future production deployment. Legacy Gemini model names and RealmChat's old `'performance'`/`'medium'` tiers are mapped to the one `ModelTier` vocabulary by `modelConfig.toModelTier()`. Every call accepts an optional `AbortSignal`, threaded through `core.ts`, the provider's `fetch`, `withRetry` (aborts are never retried) and the mocks; the proxy kills the spawned `claude` process when the client disconnects. Components drive AI calls through `hooks/useAiRequest`, and the seven quick generators share `generators/QuickGeneratorForm.tsx`.

4. **Tiered context builder** — `contextBuilder.ts` assembles AI context with token-budget awareness. Tier 1 (always): setting, style profile, active scene. Tier 2 (contextual): scene NPCs, location, plots. Tier 3 (on-demand): full entity overviews.

5. **Three-tier component hierarchy** — Dashboards (list + generate via EntityCreationPanel) → Generators (AI creation forms) → Editors (detail editing with tabbed layouts and inline AI-assist).

6. **Entity cross-linking** — `EntityLink` renders clickable references with `EntityQuickCard` hover popovers. `LinkedText` auto-detects entity names in text. `BacklinksPanel` shows inbound references ("Referenced By").

7. **Decomposed App shell** — `App.tsx` delegates view routing to `ViewRouter.tsx`, entity selection state to `useEntitySelection`, the address bar to `useUrlNavigation` (over `utils/appRoutes.ts`), and modal lifecycle to `useModalState`. `SessionRunner` and `CampaignSidebar` are each decomposed into focused sub-components under `views/session/` and `layout/sidebar/` respectively.

8. **Accessible dialog system** — All modals compose `DialogShell` for consistent focus trap, Escape-to-close, body scroll lock, and ARIA roles. `DialogShell` portals into `document.body`, and `utils/modalStack.ts` marks everything behind the topmost dialog `inert` + `aria-hidden` (toasts and status banners opt out via `data-modal-inert-exempt`). Confirmations go through `useConfirmDialog` (context-provider); ephemeral feedback through `useToast` (context-provider). Direct use of `window.confirm` / `window.alert` is prohibited. Phase 7 additions: `DmStylePanel` uses `role="radiogroup"` semantics; `BacklinksPanel` exposes collapsed link count to screen readers.

9. **ENTITY_TYPE_CONFIG** — Canonical map in `utils/entityUtils.ts` from entity type key to `{ icon, color, label }`. All components that render entity type metadata (dashboards, quick cards, command palette, sidebar) derive from this config. Colors: npc=amber, location=emerald, faction=violet, item=sky, adventure=orange, article=cyan, sessionLog=rose, playerCharacter=teal, plot=yellow, note=slate, **scene=blue**. Adding a color here also requires extending the `@source inline(...)` safelist in `index.css`, since these classes are composed at runtime and invisible to Tailwind's scanner. **secret=fuchsia**. The record is typed against the closed `EntityTypeKey` union, so a missing entry is a compile error; `getEntityTypeConfig` / `isEntityTypeKey` handle arbitrary strings. Editors build `RegenerateButton` context through the single `buildEntityContext`.

10. **Shared Button component** — `components/common/Button.tsx` provides a unified button abstraction with 5 variants (`primary`, `secondary`, `ghost`, `danger`, `icon`) and 3 sizes (`sm`, `md`, `lg`). `twMerge` handles className composition and override. 219+ instances across the codebase use it. Cards, tabs, and chip elements with semantic roles may stay as raw `<button>` elements.

11. **Sidebar persistence defaults** — All `CampaignSidebar` sections expand by default. Drag-and-drop reordering tracks state in React (`draggingSceneId`, `dragOverSceneId`) rather than via direct DOM manipulation. The First Campaign Wizard hands off to the sidebar and expands the relevant section automatically.

12. **Durable persistence ladder** — `services/storageService.ts` sits between the store and the browser. Writes go to `localStorage`; a `QuotaExceededError` falls back to IndexedDB and surfaces `saveStatus: 'quota-warning'` (with the stale localStorage copy removed so `load()` cannot shadow the fresher IDB copy). Every write rotates the previous value through 3 backup slots namespaced per primary key (`<key>__backup_1..3`), and `init()` walks those slots newest-first when the primary payload fails to parse — the corrupt payload is never deleted. Autosave debounces 2s with a 10s max wait, and `pagehide`/`beforeunload`/`visibilitychange` flush any pending write synchronously.

13. **Explicit cross-tab conflict resolution** — a `storage` event from another tab sets `state.conflictDetected`; `persistToStorage` refuses to write while it is set, so no tab silently clobbers another. `components/layout/StatusBanners.tsx` renders the `ConflictBanner` (reload the other tab's snapshot vs. keep mine → `campaignService.resolveConflict`) and the `BackupRecoveryBanner` (fired by `state.recoveredFromBackup` → `dismissBackupRecoveryNotice`).

14. **Debounced per-field store commits** — `hooks/useDebouncedFieldCommit.ts` coalesces the per-keystroke `onUpdate(id, updates)` writes that `MentionInput`-backed editor fields produce. Editors are not remounted when the user switches between entities of the same type, so the hook flushes pending edits against the id they were typed under whenever `entityId` changes, and again on unmount. Used by the NPC, Location, Faction, Article, and Plot editors.

15. **Build-time Tailwind + provider env flow** — Tailwind is compiled by `@tailwindcss/vite` from `index.css` (no CDN script, no runtime JIT); classes composed at runtime from `ENTITY_TYPE_CONFIG` colors are kept alive by `@source inline(...)` safelists in that file. Provider knobs (`REALMWEAVER_AI_PROVIDER`, `_DEFAULT_TIER`, `_MAX_RETRIES`, `_TIMEOUT_MS`, `_API_BASE_URL`) travel from `.env.local` through `vite.config.ts`'s `define` as literal `process.env.<KEY>` tokens, and `services/ai/modelConfig.ts` reads them back through guarded live getters so Node-side callers (tests, middleware) still see runtime mutations.

16. **Two looks, one app** — `utils/uiStyle.ts` picks Classic (desktop) or Illustrated (phone, tablet) from the viewport and pointer. Illustrated recolours the Classic classes in `index.css`; the title, the library, and a person's or place's page have layouts of their own over the same state. `RecordLayout` keeps one draft across both. Rules: `docs/design/look-and-feel.md`.

16. **Localhost-only AI proxy** — `vite-plugin-ai-proxy.ts` registers `/api/ai/generate` and `/api/ai/health` on both the dev server (`configureServer`) and the preview server (`configurePreviewServer`). Requests must arrive from a loopback TCP peer (unforgeable), with `Origin` and `Host` both resolving to localhost; bodies are capped at 4 MB, CLI invocation at 120 s and 1 MB of stdout. A per-session token is injected into the page and validated when present, but is not yet required.

17. **Generic entity CRUD factory** — `campaignService.ts` builds create/update/delete for the 11 flat collections from a private `makeEntityCrud(key, spec)`: specs declare per-type rules (`build`, `onCreate`, `canUpdate`, `prepareUpdate`, `onUpdate`, `onDelete`), the factory enforces purge-on-delete, no-op on unknown ids, and veto-leaves-state-unchanged. `makeHierarchy()` supplies the Location/Article parent trees and their cycle guards. Scenes stay bespoke (nested under adventures).

18. **Bounded rendering for large campaigns** — `hooks/useIncrementalList.ts` engages above 100 items, renders 60 and grows on scroll or "Show more"; `useRovingTabIndex` can request unrendered indices so keyboard navigation still reaches every card. Nine dashboards use it; `CommandPalette` caps entity results at 50.

19. **One entity-name matcher** — `services/linking` is the only name-in-prose matcher (`LinkedText`, suggestions, auto-linking, `storyDerivations`). It scores confidence, honours aliases, and returns names shared by several entities as a single `ambiguous` match with `candidates`, which `autoLinker` never auto-applies.

20. **Continuity & combat utilities** — `utils/continuityThreads.ts` ranks last session's loose ends, unresolved plots, in-progress scenes/adventures and loaded-gun secrets for the prep wizard's opt-in carry-forward and the runner's `LooseEndsPanel`. `utils/encounterDifficulty.ts` rates a fight from party levels and monster CRs for `CombatTracker`, whose combatants now carry `ac` / `cr` / `level` / timed `conditions`; `campaignService.endCombat()` archives mid-session fights to the session's `encounterLog`.

21. **Party knowledge is a record of play** — a `Secret` is a prepared lead with no reveal flag. What the party learned is a `discovery` entry in a `SessionLog` (`discovery-alone` for one character), read only through `utils/partyKnowledge.ts` and written by `recordPartyLearned` / `takeBackDiscovery`. Discoveries made with no live session go in one `outside-session` log that nothing counts as a session.

22. **One model with the AI DM app** — the optional fields and rules of the AI DM app's semantic model that are not about its AI are declared here (`types/CLAUDE.md` lists them), so a campaign file can move between the apps. `utils/recordEntry.ts` checks their shape on entry and `utils/mirrorReconcile.ts` repairs two-ended links.

---

## 3. Data Model

All data lives in a single `Campaign` object with arrays of typed entities:

```
Campaign
├── npcs: NPC[]                # Characters with personality, faction links, relationships, optional voiceNotes, and a quote ledger kept in history[] (`Said: "…"` rows)
├── locations: Location[]      # Places with hierarchy, connections, points of interest
├── factions: Faction[]        # Organizations with goals, members, headquarters
├── items: Item[]              # Artifacts, equipment, treasures
├── adventures: Adventure[]    # Story arcs containing Scene[] (nested)
├── articles: Article[]        # Lore entries with parent/child hierarchy
├── sessionLogs: SessionLog[]  # Session records with notes, beats, recaps, and the live `stage?` (where / who / what, scene-optional)
├── playerCharacters: PC[]     # D&D Beyond link/JSON, PDF, another campaign or by hand; 5.5e build or another ruleset's sheet; optional playerFlags (what the player wants more of)
├── plots: Plot[]              # Cross-session storyline threads; optional pressure — `clock?` (countdown) + `ifIgnored?` (the plot's move)
├── notes: Note[]              # Quick freeform notes
├── secrets?: Secret[]         # DM secrets/clues with reveal tracking + the E1 mystery edge (revealsSecretId/isVital/cluesNeeded)
├── activeEncounter?: Encounter # Live combat state
├── activeSceneId?: string     # Scene currently being played
├── activeSessionId?: string   # Session Runner active session
├── pinnedEntities?: PinnedRef[] # Sidebar favorites
├── dmStyle?: DmStyle          # guided | standard | power
├── featureOverrides?: Record  # Per-feature manual visibility toggles
├── tableRun?: TableRunMetadata # Set on a copy made for another group
├── wizardDismissed?: boolean  # First Campaign Wizard completion flag
├── styleProfile?: string      # AI-learned DM writing voice
└── gcpApiKey?: string         # Optional GCP key for real-time audio transcription
```

### Entity Relationships

```
NPC.factionId                    -> Faction    (member-of, bidirectional)
NPC.relationships[]              -> NPC        (ally/rival/family)
Location.parentLocationId        -> Location   (within, cycle-detected)
Location.subLocationIds[]        -> Location   (contains, bidirectional)
Location.connections[]           -> Location   (connected-to, via targetLocationId)
Location.controllingFactionId    -> Faction    (controlled-by)
Faction.leaderId                 -> NPC        (led-by)
Faction.memberIds[]              -> NPC        (has-member, bidirectional)
Faction.headquartersLocationId   -> Location   (headquartered-at)
Article.parentArticleId          -> Article    (Lorebook tree, cycle-detected)
Scene.locationId                 -> Location   (set-in)
Scene.npcIds[]                   -> NPC        (features)
Article.relatedEntityIds[]       -> Any entity (references)
Plot.relatedEntityIds[]          -> Any entity (involves)
Secret.linkedEntityIds[]         -> Any entity (concerns)
Secret.revealsSecretId           -> Secret     (E1 clue -> revelation, optional)
SessionLog.stage.locationId      -> Location   (the party is here, live; optional)
SessionLog.stage.npcIds[]        -> NPC        (on stage now, beyond the scene's cast)
SessionLog.plannedSceneIds[]     -> Scene      (any adventure — resolved campaign-wide)
*.mentionedEntityIds[]           -> Any entity (@mention backlinks)
```

### Cascade Deletion

Every `deleteX()` does two things: type-specific relationship unwinding (the spec's `onDelete`), plus a shared
`_purgeEntityReferences(campaign, id)` sweep so no dangling reference survives anywhere. For the 11 flat
collections both run through `makeEntityCrud`, so the sweep cannot be forgotten; `deleteScene` and
`deleteAdventure`'s per-scene sweep call it by hand.

| Deleted entity | Type-specific cascade |
|----------------|----------------------|
| NPC | Removed from `Faction.memberIds`; removed from `Scene.npcIds` |
| SessionLog | Its `discovery` entries move to the "Outside a session" log |
| Faction | Clears `factionId` on member NPCs; clears `Location.controllingFactionId` |
| Location | Un-parents child locations; clears `Scene.locationId` |
| Article | Detaches from its parent and un-parents every sub-article in the Lorebook tree |
| Adventure | Clears `Campaign.activeSceneId` if it belonged to the adventure; nulls `SessionLog.adventureId`; strips its scene ids from every `SessionLog.plannedSceneIds` |
| Scene | Removed from `Adventure.scenes`; `Campaign.activeSceneId` cleared if it matches |

`_purgeEntityReferences` additionally strips the deleted id from: `NPC.relationships`,
`Faction.leaderId` / `headquartersLocationId`, `Location.connections[].targetLocationId`,
`Plot`/`Article.relatedEntityIds`, `SessionLog.relatedPlotIds` / `plotProgressions` /
`structuredNotes[].taggedEntityIds` / `plannedNpcIds` / `plannedLocationIds` / `stage.locationId` / `stage.npcIds`,
`Secret.linkedEntityIds` / `linkedEntityRefs` / `revealsSecretId`, `Item.holderId`, `Location.lair.of`,
`Scene.encounter.locationId`, `PlayerCharacter.storyProfile.ties[].localEntityId`, `NPC.knowsPlayerHistory[].playerId`,
every archived and live fight's links, `Campaign.pinnedEntities`, and
`mentionedEntityIds` on every entity type that carries it.

---

## 4. Feature Map

| Feature | Component(s) | Service(s) |
|---------|-------------|-----------|
| Entity Generation | `generators/*.tsx` | `aiService` -> `ai/realmWeaver` |
| DM Coach | `dialogs/DmCoach.tsx` | `aiService` -> `ai/dmCoach` |
| NPC Roleplay | `dialogs/DmCoach.tsx` (roleplay mode) | `aiService` -> `ai/realmChat` |
| RealmChat | `RealmChat/RealmChatWidget.tsx` | `aiService` -> `ai/realmChat` |
| Evocation Wizard | `dialogs/EvocationWizard.tsx` | `aiService` -> `ai/evocationWizard` |
| World Simulation | `dialogs/WorldSimulationWizard.tsx` | `aiService` -> `ai/worldSimulation` |
| Style Matching | `editors/CampaignSettingEditor.tsx` | `aiService` -> `ai/styleMatching` |
| Session Runner | `views/SessionRunner.tsx` | `campaignService` |
| Session Prep | `dialogs/SessionPrepWizard.tsx` | `campaignService` |
| Session End | `dialogs/SessionEndWizard.tsx` | `aiService` -> `ai/dmCoach` |
| Combat Tracker | `tools/CombatTracker.tsx` | `campaignService` |
| Dice Roller | `tools/DiceRoller.tsx` | `utils/diceUtils` |
| Prepared fights | `editors/EncounterPlanPanel.tsx` (scene), `editors/BattlefieldPanel.tsx` (place), `views/session/PreparedFightPanel.tsx`, `tools/combat/*`, `tools/EncounterZonesPanel.tsx` | `utils/plannedFight`, `utils/encounterZones`, `utils/encounterDifficulty` |
| Stat blocks and bestiary | `editors/StatBlockEditor.tsx`, `dashboards/NpcDashboard.tsx` | `utils/statBlock5e/readStatBlock`; `aiService.generateNpcStatBlock` / `generateNpcTactics` -> `ai/statBlocks` |
| Character sheets | `editors/characterSheet/*`, `editors/nativeSheet/*`, `editors/SystemSheets.tsx` | `utils/build5e`, `utils/nativeSheet` |
| Character import | `generators/DirectDdbImport.tsx`, `generators/PlayerCharacterImporter.tsx`, `generators/manifestImport/*` | `sheetReader.ts` -> `vite-plugin-sheet-reader.ts` (no AI); `aiService.parseCharacterSheetPdf` as the fallback |
| Character library | `characterLibrary/*`, `dashboards/ForkCharacterCorePanel.tsx` | `utils/characterLibrary` |
| Several groups | `dialogs/StartTableDialog.tsx` from `views/CrossCampaignDashboard.tsx` | `campaignService.startTable` |
| Saved modules | `dialogs/AddSavedModuleDialog.tsx` from `dashboards/AdventureDashboard.tsx` | `campaignService.copyModules`, `utils/modulePreparation` |
| Look up lore | `views/SessionRunner.tsx` (`WorldResearchView`) | Pure search over the campaign |
| Story digest and questions | `dashboards/NoteDashboard.tsx` | `aiService` -> `ai/notesCopilot` |
| Link review | `common/SceneLinkReview.tsx`, `common/DraftLinkReview.tsx` | `linking/sceneLinks`, `linking/batchLinks` |
| Leads & Lore | `tools/SecretsTracker.tsx` | `campaignService`; `aiService.generateSecretBatch` -> `ai/realmWeaver` for R2 "Generate ten" |
| Continuity Check | `dialogs/ContinuityChecker.tsx` | `continuityChecker.ts` (pure, no AI) |
| Plot Timeline | `visualizers/PlotTimeline.tsx` | Pure component |
| World Graph | `visualizers/WorldGraphView.tsx` (`RelationshipGraph.tsx`, `PlaceMap.tsx`) | Pure components (D3); `utils/mapLayers` |
| Pictures of places | `editors/place/PlacePictures.tsx`, `editors/place/PicturePins.tsx` | `pictureClient.ts` -> `vite-plugin-pictures.ts`; `utils/placePictures`, `utils/pins` |
| Zone drafts | `editors/place/ZoneDrafts.tsx` | `aiService.generateZoneDrafts` -> `ai/zoneDrafts` |
| AI Scribe (voice capture) | `editors/SessionLogEditor.tsx` | `aiService.startAudioTranscription` -> `ai/audioTranscription` (mocked in mock mode) |
| Smart Linking | `common/SceneSmartLinkBar.tsx`, `common/LinkSuggestionsPanel.tsx`, `common/MentionInput.tsx` | `services/linking/` (`matchingEngine`, `engineRegistry`, `autoLinker`) |
| Navigation | `EntityLink`, `BacklinksPanel`, `LinkedText`, `Breadcrumbs` | `backlinkUtils.ts` |
| Persistence status | `layout/StatusBanners.tsx` (conflict + backup recovery) | `campaignService` / `storageService` |
| Command Palette | `common/CommandPalette.tsx` | `campaignService` |
| First Campaign Wizard | `views/FirstCampaignWizard.tsx` | `aiService` -> `ai/evocationWizard` |
| Campaign Templates | `views/CampaignCreator.tsx` | `data/templates/` |
| Cross-Campaign | `views/CrossCampaignDashboard.tsx` (with search/filter) | `campaignService` |
| Tonight's Table | `views/TonightsTable.tsx` (story-first campaign home: previously on, open threads, offstage cast, loaded guns) | `utils/storyDerivations.ts` |
| Callback Machine | `views/session/QuickToolsPanel.tsx` ("Complicate This" — zero-prompt reincorporation of dormant campaign material, logged as a `coach-used` entry) | `utils/dormantMaterial.ts` (over `storyDerivations`) -> `aiService.generateCallbackComplication` -> `ai/dmCoach` |
| Engraved moments & cold open | `views/TonightsTable.tsx` (Moments reel over starred `structuredNotes`, zero schema) + `dialogs/SessionPrepWizard.tsx` ("Draft it from last session", folded into `prepNotes` via `utils/strongStartFormat.ts`) | `aiService.generateColdOpen` / `hasColdOpenMaterial` -> `ai/dmCoach` |
| The Stage (unstructured play) | `views/session/StagePanel.tsx` inside `ActiveScenePanel.tsx` (place / present cast / what's happening, scene-optional; "Save as a location" promotes a freeform place) | `campaignService` Stage methods (`setStageLocation`, `addNpcToStage`, `removeNpcFromStage`, `setStageFocus`) — every change auto-logged; `contextBuilder` "On Stage Now" |
| Scene menu & shelf | `views/session/SceneListPanel.tsx` (any-order scenes from any adventure, paused glyph, "Pull a scene from the shelf", put back) + `ActiveScenePanel` Done / Next Scene / Set Aside | `campaignService.enterScene` / `leaveScene` / `addPlannedScene` / `removePlannedScene`; `utils/storyDerivations.resolveSceneById` / `deriveSceneShelf` |
| Plot pressure (clocks) | `editors/PlotEditor.tsx` (Pressure block), `common/ClockPips.tsx`, `views/session/QuickToolsPanel.tsx` (tick), `views/TonightsTable.tsx` (open threads) | `utils/plotClock.ts`; `campaignService.tickPlotClock` (`world-moved` log entry); `continuityChecker` `clock-expired` (info) |
| Spotlight | `views/TonightsTable.tsx` (Spotlight panel) + `views/session/SceneListPanel.tsx` ("Spotlight tonight" strip) | `utils/storyDerivations.derivePcSpotlight` / `countPcSpotlightInSession` (running-log text + tags, zero schema) |
| Freeform start | `views/TonightsTable.tsx` ("Just start playing"), `dashboards/SessionLogDashboard.tsx` ("Start Now") via `App.handleQuickStart` | `campaignService.createFreeformSession` -> `goLive` (idempotent) |
| GM Intrusion | `views/session/GmIntrusionCard.tsx` in `QuickToolsPanel` (zero-prompt, zero-precondition live complication; "Use It" logs a `coach-used` entry) | `aiService.generateGmIntrusion` -> `ai/dmCoach` |
| Browse the shelf | `views/session/DormantShelf.tsx` (pick the dormant piece to spend instead of sampling) | `utils/dormantMaterial.collectDormantCandidates` -> `aiService.generateCallbackComplication` |
| Extras & Quick Tables | `views/session/ExtrasPanel.tsx` (name + one-line throwaway NPCs, promote on demand), `views/session/QuickTablesPanel.tsx` (canned, zero-latency tables) | `aiService.generateExtras` -> `ai/dmCoach`; `data/randomTables.ts` + `utils/diceUtils` |
| Prep wizard: scene menu, checklist, strong-start styles | `dialogs/SessionPrepWizard.tsx` + `dialogs/prep/*` ("Suggest a few" beats, Lazy DM checklist, previously-on / drop-into-action / reincorporate strong starts) | `aiService.generateSceneMenu` / `generateStrongStart` -> `ai/dmCoach`; `utils/lazyChecklist.ts` |
| Table Pulse | `editors/PlayerCharacterEditor.tsx` (`playerFlags` — "what this player wants more of"), `dialogs/DmCoachCheckIn.tsx` ("Ask the Table" tab) | `aiService.generateCheckInQuestions` -> `ai/dmCoach`; `contextBuilder` PC roster line |
| Location aspects | `editors/LocationEditor.tsx` (Aspects section + "Suggest aspects"), `views/session/ActiveScenePanel.tsx` location card | `aiService.generateLocationAspects` -> `ai/realmWeaver` (`locationSchema.aspects`); prep sheet line in `importExportService` |
| Make this canon | `common/CanonCapturePicker.tsx` in `views/session/RunningLog.tsx` (live) and `editors/SessionLogEditor.tsx` (post-hoc) | `utils/canonCapture.ts` -> `campaignService.createNpc/createLocation/createItem/createNote` (+ scene link / `addNpcToStage`) |
| DM Style Settings | `common/DmStylePanel.tsx` | `utils/dmStyleUtils` |

---

## 5. Testing Strategy

| Layer | Framework | Count | Purpose |
|-------|-----------|-------|---------|
| Unit + component | Vitest | 4,534 (347 files) | Service logic, storage/migration/backup recovery, context builder, utilities, linking engine, AI adapters/providers, archetype scenarios, plus jsdom render tests (`@testing-library/react`) for editors, dialogs and hooks under `tests/ship/` |
| E2E | Playwright | 117 per project × 2 projects (chromium, mobile-chrome), 15 spec files, incl. `session-journey.spec.ts` (one whole in-person session) | User workflows: campaign CRUD, navigation, entity CRUD, generators, dialogs, session runner, DM tools, visualizers, mobile, RealmChat |
| Smoke | Built-in (`smokeTest.ts`) | ~20 | Service function availability, entity CRUD on app startup — opt-in via `VITE_RUN_SMOKE_TESTS=true` in dev only |
| Type Check | `npm run typecheck` (`tsc --noEmit`) | 0 errors | Standalone gate; `npm run build` does **not** typecheck |
| CI | GitHub Actions (`.github/workflows/ci.yml`) | — | typecheck → unit → build → Chromium E2E on push to `main` and every PR (`mobile-chrome` temporarily excluded) |
| Manual | Mock mode | — | Full app testing without API key |

---

## 6. Project Structure

```
Realmweaver/
├── App.tsx                          # Root: campaign state, isMockMode, top-level layout (~751L)
├── index.tsx                        # React entry point (ErrorBoundary > ToastProvider > ConfirmDialogProvider)
├── index.html                       # CSP meta, no styles of its own
├── index.css                        # Tailwind build-time entry (`@import "tailwindcss"` + @source safelists)
├── vite.config.ts                   # Dev server (127.0.0.1:4200, strictPort), Tailwind plugin, AI proxy, path alias, env define, vendor chunking
├── vite-plugin-ai-proxy.ts          # Vite dev + preview middleware: POST /api/ai/generate -> claude CLI
├── vite-plugin-sheet-reader.ts      # Vite dev + preview middleware: D&D Beyond sheets and PDF text, no AI (same local-request gate)
├── vite-plugin-pictures.ts          # Vite dev + preview middleware: places' pictures as files on this computer (same gate)
├── .github/workflows/ci.yml         # typecheck -> unit -> build -> Chromium E2E
│
├── hooks/                           # Custom React hooks (extracted from App.tsx)
│   ├── useEntitySelection.ts        # Selected entity state, nav stack, breadcrumbs, recent items
│   ├── useModalState.ts             # All modal open/close state with closeTopModal() priority
│   ├── useConfirmDialog.ts          # Context-provider: programmatic confirm dialogs
│   ├── useToast.ts                  # Context-provider: toast notification queue (capped at 3)
│   ├── useEntitySearch.ts           # Dashboard search/filter (case-insensitive multi-field)
│   ├── useDebouncedFieldCommit.ts   # Coalesced per-field store writes; flushes across entity switch + unmount
│   └── useRovingTabIndex.ts         # Keyboard roving tabindex (grid/list navigation)
│
├── components/
│   ├── common/                      # Shared primitives
│   │   ├── Button.tsx               # Styled button (5 variants, 3 sizes, twMerge composition; 219+ uses)
│   │   ├── StepIndicator.tsx        # Multi-step wizard progress indicator
│   │   ├── Icons.tsx                # Centralized re-export from lucide-react (mandatory)
│   │   ├── Textarea.tsx             # AiTextarea + inputBaseClasses/textareaBaseClasses exports
│   │   ├── DialogShell.tsx          # Base modal wrapper (focus trap, Escape, ARIA, scroll lock)
│   │   ├── ConfirmDialog.tsx        # Confirmation modal (consumed via useConfirmDialog)
│   │   ├── ToastContainer.tsx       # Toast renderer (consumed via useToast)
│   │   ├── ErrorBoundary.tsx        # React class-based error boundary
│   │   ├── EntityCreationPanel.tsx  # Chat vs form creation toggle for dashboards
│   │   ├── EntityHistoryManager.tsx # Entity version history + undo
│   │   ├── EntityLink.tsx           # Inline entity link with QuickCard hover popover
│   │   ├── EntityQuickCard.tsx      # Floating entity preview (portal-rendered, mobile bottom sheet)
│   │   ├── BacklinksPanel.tsx       # "Referenced By" inbound cross-references
│   │   ├── LinkedText.tsx           # Auto-linkify entity names in text (Unicode word-boundary tokenizer)
│   │   ├── LinkSuggestionsPanel.tsx # Detected-but-unlinked entity suggestions with per-item dismissal
│   │   ├── SceneSmartLinkBar.tsx    # Inline "+Add" chips for NPCs/locations found in a scene's text
│   │   ├── MentionInput.tsx         # Textarea with @mention autocomplete; accepts `initialMentions` so persisted mentions are recognized after an editor remount
│   │   ├── CommandPalette.tsx       # Ctrl+K global entity search
│   │   ├── Breadcrumbs.tsx          # Navigation breadcrumb trail
│   │   ├── RegenerateButton.tsx     # Inline AI field regeneration with preview panel
│   │   ├── SkeletonCard.tsx         # Loading skeleton placeholder
│   │   ├── TabLayout.tsx            # Reusable tabbed panel layout
│   │   ├── DmStylePanel.tsx         # DM Style settings (guided/standard/power)
│   │   ├── GenerateHerePanel.tsx    # Inline generation trigger panel
│   │   ├── SceneResourcesPanel.tsx  # Collapsible scene NPC/location reference panel
│   │   └── KeyboardShortcutsHelp.tsx # Keyboard shortcut reference overlay
│   │
│   ├── layout/                      # App shell
│   │   ├── Header.tsx, HeaderMenu.tsx # Top navigation bar and its keyboard-driven menus
│   │   ├── CampaignSidebar.tsx      # Left nav (orchestrates sidebar/ sub-components)
│   │   ├── ContentWrapper.tsx       # Main content area wrapper
│   │   ├── StatusBanners.tsx        # ConflictBanner (multi-tab) + BackupRecoveryBanner
│   │   ├── ViewRouter.tsx           # Renders active EditorView (extracted from App.tsx)
│   │   └── sidebar/                 # Sidebar sub-components
│   │       ├── SidebarSearch.tsx
│   │       ├── PinnedEntities.tsx
│   │       ├── RecentItems.tsx
│   │       ├── ArticleTreeItem.tsx
│   │       └── sidebarUtils.ts
│   │
│   ├── views/                       # High-level screens
│   │   ├── WelcomeScreen.tsx, front/  # Title page: build, more ways to build, the way back to the last campaign
│   │   ├── CampaignCreator.tsx
│   │   ├── FirstCampaignWizard.tsx  # Guided 5-step world-building onboarding
│   │   ├── CrossCampaignDashboard.tsx, library/ # All campaigns, in the Classic and Illustrated looks
│   │   ├── TonightsTable.tsx        # Story-first campaign home (+ Spotlight, plot clocks, "Just start playing")
│   │   ├── SessionRunner.tsx        # Live session orchestrator — derives everything from the Stage ∪ the active scene
│   │   └── session/                 # SessionRunner sub-components
│   │       ├── ActiveScenePanel.tsx # Stage + scene body; Done / Next Scene / Set Aside
│   │       ├── StagePanel.tsx       # Where / who / what — scene-optional live truth of the table
│   │       ├── SceneListPanel.tsx   # Scenes as a menu (any adventure), shelf, beats, spotlight strip
│   │       ├── RunningLog.tsx       # + "Make this canon"
│   │       ├── QuickToolsPanel.tsx  # + plot clocks, GM Intrusion, dormant shelf, Extras, Quick Tables
│   │       ├── GmIntrusionCard.tsx, DormantShelf.tsx, ExtrasPanel.tsx, QuickTablesPanel.tsx
│   │       └── QuickNpcGenerator.tsx
│   │
│   ├── dashboards/                  # Entity list views (10 dashboards, all use EntityCreationPanel)
│   ├── generators/                  # AI creation forms (8 generators + EntityChatGenerator)
│   ├── editors/                     # Detail editors with tabbed layouts (12 editors + PrepDocumentView)
│   ├── dialogs/                     # Modals (all use DialogShell): DmCoach, 4 wizards, ContinuityChecker, ExportModal
│   ├── characterLibrary/            # Characters across campaigns
│   ├── tools/                       # CombatTracker (+ combat/), EncounterZonesPanel, DiceRoller, SecretsTracker
│   ├── visualizers/                 # WorldGraphView (RelationshipGraph, D3; PlaceMap), PlotTimeline
│   └── RealmChat/                   # Floating chat assistant (indigo accent only)
│
├── services/
│   ├── campaignService.ts           # Central state store (factory, Immer, auto-save, conflict/backup state)
│   ├── storageService.ts            # Persistence ladder: localStorage -> IndexedDB, backups, conflict events
│   ├── aiService.ts                 # AI facade -- the ONLY import for AI in components
│   ├── contextBuilder.ts            # Tiered token-budget-aware context assembly
│   ├── continuityChecker.ts         # 13 rule-based consistency checks, incl. the E2 mystery lints and the expired-clock nudge (pure function)
│   ├── importExportService.ts       # JSON/Obsidian import-export with validation warnings; generateSessionPrepSheetMarkdown/exportSessionPrepSheet (R3 one-page session prep sheet)
│   ├── sheetReader.ts               # Client of vite-plugin-sheet-reader.ts
│   ├── linking/                     # Smart linking: matchingEngine, engineRegistry, autoLinker, sceneLinks, batchLinks
│   └── ai/                          # AI implementation layer
│       ├── core.ts                  # Backward-compat adapter (preserves 3 func signatures)
│       ├── modelConfig.ts           # ModelTier type, tier->model mappings, provider config
│       ├── realmWeaver.ts           # Entity generation
│       ├── dmCoach.ts               # Session assistance
│       ├── realmChat.ts             # Conversational AI
│       ├── evocationWizard.ts       # Batch generation & parsing
│       ├── worldSimulation.ts       # World event simulation
│       ├── styleMatching.ts         # DM writing style analysis
│       ├── notesCopilot.ts          # Story digest and cited answers over notes and logs
│       ├── statBlocks.ts            # Stat block and tactics drafts
│       ├── audioTranscription.ts    # AI Scribe live transcription (reached via the aiService facade)
│       ├── mockService.ts           # Static mock data for offline dev and tests
│       └── providers/               # AI provider backends
│           ├── types.ts             # AIProvider interface
│           ├── registry.ts          # Provider registry (default: claude-cli)
│           ├── claude-cli.ts        # Claude CLI via Vite proxy
│           ├── anthropic-api.ts     # Anthropic API stub (future production)
│           └── retry.ts             # Transient failure retry
│
├── types/                           # TypeScript interfaces (barrel via index.ts)
│
├── utils/                           # Full table in utils/CLAUDE.md
│   ├── build5e/                     # The 5.5e character build: read, derive, edit, check, import, re-import
│   ├── statBlock5e/, nativeSheet/   # NPC stat blocks; Kids on Bikes, Draw Steel, Blades in the Dark
│   ├── entityUtils.ts               # Entity factories + ENTITY_TYPE_CONFIG
│   ├── formReconciliation.ts        # Merge in-progress editor form state with incoming entity prop updates
│   ├── entityDetailExtractors.ts    # Extract display strings from entity fields
│   ├── entityFieldSave.ts           # Dispatch field saves by entity type
│   ├── backlinkUtils.ts             # Compute inbound cross-references (incl. the E1 clue -> revelation edge)
│   ├── dmStyleUtils.ts              # Feature visibility per DM Style mode
│   ├── demoTemplates.ts             # Starter campaign demo data
│   ├── diceUtils.ts                 # Dice formula parsing and rolling
│   ├── keyboardShortcuts.ts         # Shortcut definitions and matching
│   ├── popoverPosition.ts           # Popover screen coordinate calculation
│   ├── storyDerivations.ts          # Tonight's Table derivations, campaign-wide scene lookup, scene shelf, PC spotlight
│   ├── dormantMaterial.ts           # Callback Machine sampler (Stage cast counts as present)
│   ├── strongStartFormat.ts         # Strong-start marker encoding inside prepNotes
│   ├── plotClock.ts                 # Plot countdown normalisation shared by every clock surface
│   ├── canonCapture.ts              # Running-log note -> entity drafts ("Make this canon")
│   └── lazyChecklist.ts             # Lazy DM checklist rows derived from prep-wizard state
│
├── data/templates/                  # 4 campaign templates (JSON)
├── data/randomTables.ts             # Hand-authored Quick Tables (RollableTable shape, zero latency)
├── data/testCampaigns.ts            # Loader for local-only test campaigns dropped into data/test-campaigns/ (gitignored; no-op on a fresh clone)
├── e2e/                             # Playwright E2E tests
├── tests/                           # Vitest unit tests
└── docs/                            # Architecture and design documentation
    ├── architecture/                # This file, technical design, implementation plan
    └── design/                      # DM archetypes, session cockpit review
```
