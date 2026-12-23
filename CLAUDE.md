# CLAUDE.md - AI Assistant Guide for Realmweaver

> **Last Updated:** 2026-12-23

---

## Project Overview

**Realmweaver** is an SPA for tabletop RPG Game Masters to create, manage, and run campaigns with AI assistance.

### Tech Stack

- **Frontend:** React 19.2.0 + TypeScript 5.8.2, Vite 6.2.0
- **AI:** Claude Code CLI (via `vite-plugin-ai-proxy.ts`) / Anthropic REST API (`@anthropic-ai/sdk`)
- **Styling:** Tailwind CSS 4 **build-time** via `@tailwindcss/vite` + `index.css` (the CDN `<script>` is gone), tailwind-merge
- **State:** Custom store with Immer (`services/campaignService.ts`) over `services/storageService.ts`
- **Icons:** Lucide React via `components/common/Icons.tsx`
- **Visualization:** D3 7.8.5
- **Testing:** Vitest 4 (unit; default env `node`, per-file `// @vitest-environment jsdom` + `@testing-library/react` for component tests) + Playwright (E2E)

### Quick Start

```bash
npm install && npm run dev    # http://localhost:4200 (strictPort — a taken port fails loudly)
npm run build                 # Production bundle ONLY — does not typecheck
npm run typecheck             # tsc --noEmit (run separately in CI/pre-commit)
npm test                      # Vitest unit tests (tests/**)
npm run test:e2e              # Playwright E2E (e2e/**)
```

**Runtime / deploy story:** `npm run dev` (or `npm run preview` after `npm run build`) IS the
runtime — `vite-plugin-ai-proxy.ts` registers `/api/ai/*` on BOTH `configureServer` (dev) and
`configurePreviewServer` (preview), so a live Vite process is required for AI generation. A
statically hosted `dist/` (no Vite process behind it) has no AI backend at all; every
`/api/ai/*` call 404s.

The proxy gates every request three ways: TCP peer address must be loopback, `Origin` **and**
`Host` must both resolve to localhost/127.0.0.1/[::1], and an `x-realmweaver-token` header — if
present — must match the per-session token (validated, not yet required).

Create `.env.local` (all read via `loadEnv(mode, '.', '')`, so plain `process.env` keys work too):

```env
# Client-visible (injected by vite.config.ts `define`, consumed by services/ai/modelConfig.ts)
REALMWEAVER_AI_PROVIDER=claude-cli   # 'claude-cli' (default) | 'anthropic-api' (stub — see below)
REALMWEAVER_DEFAULT_TIER=standard    # 'lite' | 'standard' (default) | 'quality'
REALMWEAVER_MAX_RETRIES=3            # total ATTEMPTS, min 1 (default 3)
REALMWEAVER_TIMEOUT_MS=120000        # request timeout ms (default 120000)
REALMWEAVER_API_BASE_URL=            # anthropic-api only; proxy / self-hosted base URL

# Server-only — deliberately NOT injected into the client bundle
ANTHROPIC_API_KEY=your_key_here      # only if anthropic-api (stub — see below)
CLAUDE_CLI_PATH=claude               # path to the `claude` binary (default: on $PATH)
REALMWEAVER_DEV_HOST=127.0.0.1       # widen the dev-server bind at your own risk
REALMWEAVER_PICTURES_DIR=            # where places' pictures are kept (default ~/.realmweaver/pictures)
```

`anthropic-api` is a **stub** — `services/ai/providers/anthropic-api.ts` throws
`'Anthropic API provider not yet implemented'` from all three methods, so selecting it breaks
every AI feature. `claude-cli` is the only working provider; mock mode is the only other
working path.

`GEMINI_API_KEY` is **not** wired into `define` — the Gemini key is sourced per-campaign from
`campaign.gcpApiKey`.

---

## Project Structure

### CRITICAL: No `src/` Directory

All code lives at the **project root**. Import alias: `@/` maps to root.

```
Realmweaver/
├── App.tsx, index.tsx, index.html, index.css, vite.config.ts, vite-plugin-ai-proxy.ts,
│   vite-plugin-sheet-reader.ts (D&D Beyond and PDF sheets, no AI; PDFs need `pdftotext`),
│   vite-plugin-pictures.ts (places' pictures, kept as files on this computer)
├── hooks/           # useEntitySelection, useModalState, useConfirmDialog, useToast,
│                      useEntitySearch, useRovingTabIndex, useDebouncedFieldCommit,
│                      useAiRequest (abortable AI calls), useIncrementalList (bounded big lists)
├── components/
│   ├── common/      # Button, Icons, Textarea, DialogShell, ConfirmDialog, ToastContainer,
│   │                  ErrorBoundary, EntityCreationPanel, EntityLink, EntityQuickCard,
│   │                  EntityHistoryManager, BacklinksPanel, LinkedText, MentionInput,
│   │                  LinkSuggestionsPanel, CommandPalette, Breadcrumbs, RegenerateButton,
│   │                  SkeletonCard, TabLayout, DmStylePanel, StepIndicator,
│   │                  KeyboardShortcutsHelp, GenerateHerePanel, SceneResourcesPanel,
│   │                  SceneSmartLinkBar, ClockPips (plot countdown pips),
│   │                  CanonCapturePicker ("Make this canon" note → entity),
│   │                  ContinuityThreadIcon (loose-end kind → entity accent)
│   ├── layout/      # Header, CampaignSidebar, ContentWrapper, ViewRouter,
│   │                  StatusBanners (ConflictBanner + BackupRecoveryBanner) + sidebar/
│   ├── views/       # front/ (title page parts), library/ (campaign list, both looks), TonightsTable, WelcomeScreen, CampaignCreator, FirstCampaignWizard,
│   │                  CrossCampaignDashboard, SessionRunner + session/ (SceneListPanel,
│   │                  ActiveScenePanel, StagePanel, QuickToolsPanel + GmIntrusionCard,
│   │                  DormantShelf, ExtrasPanel, QuickTablesPanel, QuickNpcGenerator, RunningLog,
│   │                  LooseEndsPanel)
│   ├── dashboards/  # One per entity type (NPC, Location, Faction, Item, Adventure, Article, etc.)
│   ├── generators/  # QuickGeneratorForm (shared, cancellable) + 7 thin per-type configs,
│   │                  EntityChatGenerator
│   ├── editors/     # record/, npc/, place/ (illustrated pages; ClassicNpcEditor and ClassicLocationEditor are the
│   │                  forms) + detail editors per entity type + CampaignSettingEditor, PrepDocumentView
│   ├── dialogs/     # DmCoach (+ DmCoachCheckIn), EvocationWizard, WorldSimulationWizard,
│   │                  ContinuityChecker, SessionPrepWizard (+ prep/ sub-panels),
│   │                  SessionEndWizard, ExportModal, StartTableDialog, AddSavedModuleDialog,
│   │                  SavedCharacterSheetDialog
│   ├── characterLibrary/ # characters across campaigns, copy a hero
│   ├── tools/       # CombatTracker (parts in combat/), EncounterZonesPanel, EncounterDifficultyReadout, DiceRoller,
│   │                  SecretsTracker
│   ├── visualizers/ # WorldGraphView (RelationshipGraph and PlaceMap, the region maps), PlotTimeline
│   └── RealmChat/   # RealmChatWidget (indigo accent ONLY here)
├── services/
│   ├── aiService.ts          # AI facade — THE ONLY import point for components
│   ├── campaignService.ts    # Central state store
│   ├── storageService.ts     # localStorage + IndexedDB fallback, rotating backups, conflict events
│   ├── contextBuilder.ts     # Tiered token-budget-aware context assembly
│   ├── continuityChecker.ts  # Rule-based consistency checks
│   ├── importExportService.ts
│   ├── sheetReader.ts        # client of vite-plugin-sheet-reader.ts
│   ├── pictureClient.ts      # keeps a portrait (inside the campaign) or a place's picture (a file, by link)
│   ├── campaignMarkdown.ts   # the Obsidian export
│   ├── campaign/             # sessions.ts: the store's live-session methods
│   ├── linking/              # matchingEngine.ts (TextMatchingEngine), engineRegistry.ts,
│   │                           autoLinker.ts, sceneLinks.ts, batchLinks.ts — swappable entity-name matching
│   └── ai/                   # core.ts, modelConfig.ts, realmWeaver.ts, dmCoach.ts,
│                               evocationWizard.ts, realmChat.ts, worldSimulation.ts,
│                               styleMatching.ts, audioTranscription.ts, notesCopilot.ts,
│                               statBlocks.ts, mockService.ts,
│                               providers/ (registry, claude-cli, anthropic-api, retry, types)
├── types/           # One file per entity, barrel export via index.ts
├── utils/           # uiStyle, pageLight, deviceScale (look and text size), appRoutes (addresses), pageAtmosphere,
│                      build5e/, statBlock5e/, nativeSheet/ (character sheets and stat blocks), entityUtils.ts (factories + ENTITY_TYPE_CONFIG), backlinkUtils,
│                      dmStyleUtils, entityFieldSave, formReconciliation, demoTemplates,
│                      diceUtils, keyboardShortcuts, popoverPosition, entityDetailExtractors,
│                      storyDerivations (Tonight's Table derivations, campaign-wide scene
│                      lookup, scene shelf, PC spotlight), dormantMaterial (Callback Machine
│                      sampler), strongStartFormat (strong-start marker encoding shared by
│                      prep wizard + Session Runner), plotClock (countdown normalisation),
│                      canonCapture (note → entity drafts), lazyChecklist (prep checklist rows),
│                      continuityThreads (ranked loose ends for prep/runner), encounterDifficulty
│                      (5e XP budget), abort (AbortError helpers), modalStack (dialog inert stack),
│                      partyKnowledge (what the party has learned), recordEntry (one shape check for
│                      optional record fields), mirrorReconcile (repairs two-ended links on import),
│                      placePictures / pins / placeZones / placeWays / mapLayers (a place's pictures, pins, zones,
│                      roads and map layers), sessionFacts / sessionRoster / preparedSessions / sessionDates (what the
│                      sessions say), plannedFight (a prepared fight's foes and their numbers)
├── data/            # templates/ (4 campaign JSONs), randomTables.ts (canned Quick Tables)
├── tests/           # Vitest — top-level suites + components/, services/, helpers/,
│                      and ship/ (the ship-readiness regression suite, wp-*.test.ts[x])
└── e2e/             # Playwright specs (port 4200 is hardcoded in playwright.config.ts)
```

---

## Architecture Patterns

### State Store (`campaignService.ts`)

Factory-based store (`createCampaignStore({ persist })`) using Immer.
React integration via `useSyncExternalStore(campaignService.subscribe, campaignService.getState)`.

- `updateState()` → Immer produce + notify + `scheduleSave()`. `_internalUpdate()` bypasses save
  (used for `saveStatus`/`appStatus` meta-state) to avoid save loops.
- **Autosave:** 2s debounce with a **10s max-wait** ceiling, so a long uninterrupted typing burst
  still flushes. `init()` registers `pagehide` / `beforeunload` / `visibilitychange` handlers that
  call `flushPendingSaveSync()` — the localStorage write lands before the handler returns.
- **Durability:** `storageService.save()` returns a `pending` promise; on localStorage quota
  exhaustion the write falls back to IndexedDB and `pending` resolves only on real completion.
  `saveStatus` becomes `'quota-warning'` on fallback, `'error'` if the write never durably lands.
  A monotonic sequence token stops a slow in-flight save from stamping stale status.
- **Backups:** `storageService` keeps 3 rotating slots **namespaced per primary key**
  (`<key>__backup_<n>`, newest = 1). Pass `{ skipBackup: true }` for tiny scalar keys.
- **Backup recovery:** if the primary payload fails to `JSON.parse`, `init()` walks the backup
  slots newest-first and recovers from the first that parses, setting `recoveredFromBackup`.
  It never `remove()`s a corrupt payload — manual recovery stays possible.
- **Cross-tab conflict:** another tab's write raises `conflictDetected`; `persistToStorage()`
  then **refuses to write** until `resolveConflict('reload' | 'overwrite')` is called
  (`'reload'` adopts the on-disk snapshot, `'overwrite'` force-saves this tab's memory).
- `destroy()` disposes everything `init()` registered — call it in `afterEach` for
  `persist: true` stores. `flushPendingSave()` is the public sync flush (used by ErrorBoundary).
- `init()` is idempotent: a second call disposes the first registration set.
- **CRUD factory:** create/update/delete for the 11 flat collections come from a private
  `makeEntityCrud(key, spec)`. A spec only declares per-type rules (`build`, `onCreate`, `canUpdate`,
  `prepareUpdate`, `onUpdate`, `onDelete`); the factory enforces the rest centrally — every delete
  runs `onDelete → _purgeEntityReferences → remove`, unknown ids are no-ops, a vetoed update leaves
  state untouched. Location/Article trees share `makeHierarchy()`. Scenes (nested under adventures)
  stay bespoke.

`ConflictBanner` / `BackupRecoveryBanner` (`components/layout/StatusBanners.tsx`) are the UI for
`conflictDetected` and `recoveredFromBackup`, wired in `App.tsx`.

### AI Service Architecture

```
Component → aiService.ts (facade) → ai/core.ts (adapter) → providers/registry → claude-cli | anthropic-api
```

**MANDATORY: Components import ONLY from `aiService.ts`.** Never import `ai/` modules directly —
including `audioTranscription` (use `startAudioTranscription({ ...config, isMockMode })`).

- Registry default provider is `claude-cli`; anything unrecognised falls back to it. `gemini` is
  a removed provider name that throws if selected. `anthropic-api` is registered but unimplemented
  — every method throws, so never route a user to it as a workaround.
- Model tiers: `lite` (haiku), `standard` (sonnet), `quality` (opus). `core.ts` maps legacy
  Gemini model names to tiers automatically; `modelConfig.resolveModelName()` maps a tier or
  legacy name to the active provider's model id (CLI alias vs. API model id).
- Zero-prompt table tools (`docs/design/lazy-dm-lens.md` §5): `generateCallbackComplication`,
  `generateGmIntrusion`, `generateExtras`, `generateSceneMenu`, `generateStrongStart`,
  `generateCheckInQuestions` (all `ai/dmCoach.ts`) and `generateLocationAspects` (`ai/realmWeaver.ts`)
  take campaign context plus a click — never a typed prompt — and each has a `mockService.ts` twin.
  Quick Tables (`data/randomTables.ts`) roll with no AI call at all.
- **Cancellation:** facade generate/chat functions take an optional trailing `signal?: AbortSignal`,
  threaded through `core.ts` → provider `fetch` → `withRetry` (aborts are never retried) → mocks.
  The ai-proxy kills the spawned `claude` process when the client disconnects. In components, use
  `hooks/useAiRequest` (`run(signal => …)`, aborts on unmount/re-run, late results come back as
  `'cancelled'`) — never an `isMountedRef` guard.
- `modelConfig.toModelTier()` is the one tier mapper (legacy RealmChat `'performance'`/`'medium'` and
  Gemini names included); there is no second `ModelTier` type.
- `generateText` takes the role and rules as `instructions` (the system prompt) and the request as the prompt. Keep them
  apart. Prompts ask for concrete, plain writing: no accents, catchphrases or vibe labels.
- Retry: `withRetry({ maxAttempts, signal })` — `REALMWEAVER_MAX_RETRIES` is an **attempts count**
  (minimum 1, default 3), not an "extra tries after the first" count.
- `modelConfig`'s `ENV` object uses live getters, not a snapshot, so Node-side callers that
  mutate `process.env` at runtime are honoured.

### Dialog System

All modals use `DialogShell` (focus trap, Escape, ARIA, scroll lock). It portals into
`document.body` and, via `utils/modalStack`, marks everything behind the topmost dialog `inert` +
`aria-hidden` (restored exactly on close; stacked dialogs handled). Elements that must stay reachable
opt out with `data-modal-inert-exempt` — toasts (z-[110]) and the conflict/backup banners (z-[105]).
Z ladder: content < header 60 < drawer 70 < pop-ups 95 < dialogs 100 < banners 105 < toasts 110. Confirmations via
`useConfirmDialog()`. Toast feedback via `useToast()`.

### Data Flow

```
User Action → Component → campaignService method → Immer update →
debounced localStorage save → notify subscribers → React re-render
```

Relationships: bidirectional syncing (NPC ↔ Faction), cycle detection (Location and Article
hierarchies), cascade deletion via `_purgeEntityReferences` (mentions, relationships, pins,
connections, plot progressions, secrets — every delete path calls it).

---

## State Management

```typescript
type CampaignState = {
  campaigns: Campaign[];
  activeCampaignId: string | null;
  appStatus: 'loading' | 'welcome' | 'selecting' | 'creating' | 'editing';
  saveStatus: 'idle' | 'saved' | 'saving' | 'error' | 'quota-warning';
  lastSavedAt: string | null;
  conflictDetected: boolean;      // another tab wrote; saves are blocked until resolved
  recoveredFromBackup: boolean;   // init() restored from a backup slot
};
```

**Core API pattern** (same for all entity types — NPC, Location, Faction, Item, Adventure, Scene,
Article, SessionLog, PlayerCharacter, Plot, Note, Secret):
```typescript
campaignService.createNpc(data) / updateNpc(id, updates) / deleteNpc(id)
// e.g. deleteAdventure(id) — deletion cascades to clean up all related references
```

**Relationships have no dedicated link methods.** (Membership can also be edited from the faction, with
`updateFaction(id, { memberIds })`.) Edit the relationship field through the normal
updater — `updateNpc(id, { factionId })`, `updateLocation(id, { parentLocationId })`,
`updateArticle(id, { parentArticleId })`, `updateScene(adventureId, sceneId, { locationId, npcIds })` — and the store
applies bidirectional sync and cycle validation internally — `_synchronizeNpcFactionLink` for
NPC ↔ Faction, and the `locationTree` / `articleTree` instances built by `makeHierarchy()` for the
two parent hierarchies (an update that would create a parent cycle is vetoed by the spec's
`canUpdate`, leaving state unchanged).

Lifecycle methods: `init`, `destroy`, `saveCampaign`, `flushPendingSave`, `resolveConflict`,
`dismissBackupRecoveryNotice`.

**Combat:** `endCombat(campaignId?, sessionId?)` archives a non-empty `activeEncounter` onto the
session's `encounterLog` and resets it (mid-session fights are never lost); `endSession()` archives a
still-live fight and never logs an empty one. `endSession(review)` writes the wrap-up wizard's recap, loose ends, plot
changes and appearances in the same update, and returns `false` if that session is no longer live. `Combatant` carries optional `ac`, `cr`, `level`, and
`conditions[{ name, roundsRemaining? }]` (ticked on round advance); `utils/encounterDifficulty`
rates a fight from party levels + monster CRs.

**Several groups and reused modules:** `startTable(campaignId, { title })` copies a campaign's preparation for another
group and leaves behind everything that was played; `copyModules(sourceId, adventureIds)` brings adventures over from
another campaign with what their scenes rely on. New fields that record *play* must be cleared in `startTable`.

**Live-session methods (the Stage & the scene menu — `docs/design/unstructured-play.md`).** A session
does not need a scene track. `SessionLog.stage?: SessionStage` (`{ locationId?, place?, npcIds, focus? }`)
is the live where/who/what of the table, layered over — or replacing — the active prepped scene:
`setStageLocation(locationId | null, place?)`, `addNpcToStage(id)`, `removeNpcFromStage(id)`,
`setStageFocus(text)`, `updateStage(partial)`. The scene list is a menu that may draw from ANY
adventure: `enterScene(id)` (previous scene stays `in-progress`, Stage cleared), `leaveScene({ complete })`
("Done" / "Set Aside" — the Stage inherits the scene's place and cast), `addPlannedScene(id)` /
`removePlannedScene(id)` (the shelf), plus the pre-existing `advanceScene()` ("Next Scene") and `goLive(id)`
(idempotent for the live session), both now resolving scenes campaign-wide via
`utils/storyDerivations.resolveSceneById`. `createFreeformSession(title?)` is the one-click on-ramp
(mints a planned freeform log; the caller routes it through `goLive`). `tickPlotClock(plotId, delta?)`
moves a plot's countdown and logs a `world-moved` entry. Every Stage change auto-logs a
`scene-transition` running-log entry. Consumers must read `presentNpcs = sceneCast ∪ stage.npcIds` and
`presentLocation = stage location ?? scene location` — never the scene alone.

---

## Component Patterns

### Three-Tier Hierarchy

1. **Dashboards** — Entity list + a creation UI. `useEntitySearch` (search/filter) and `useRovingTabIndex` (keyboard grid navigation) are universal. `EntityCreationPanel` (chat/form toggle) covers the six AI-generated types — NPC, location, faction, item, adventure, article — and is required for any *new* AI-generated type; plot and note use local title-only creators, player character uses `PlayerCharacterImporter`, and session log creates from `createDefaultSession()`. Completeness indicators (green/amber/red dots) are on 6 of 10 dashboards — adventure, article, note, player character, plot, session log — not the NPC/location/faction/item grids. See `components/CLAUDE.md` for the per-dashboard detail.
2. **Generators** — AI creation forms. Accept `isMockMode`, `campaignContext`. Call `aiService` functions.
3. **Editors** — Detail views with tabs and inline AI-assist. Accept `onNavigate` for EntityLink clicks. Editors are **not** remounted when navigating between entities of the same type — use `useDebouncedFieldCommit` for debounced field writes so pending edits commit against the id they were typed against.

### EditorView

Defined in `types/navigation.ts`. A new view also needs `ViewRouter.tsx`, `CampaignSidebar.tsx` and `VALID_DOC_VIEWS` in
`utils/appRoutes.ts` (its address):
```typescript
export type EditorView = 'tonight' | 'setting' | 'npcs' | 'locations' | 'factions' | 'items' |
  'adventures' | 'lorebook' | 'session-logs' | 'player-characters' | 'plots' | 'notes' |
  'combat' | 'relationships' | 'session-runner' | 'secrets';
```

---

## Type System

All entities require `id: string` + `name: string`. Each has its own file in `types/`, re-exported via `types/index.ts`.

Optional, non-array fields added by the storyteller / unstructured-play waves (see `types/CLAUDE.md` for the
integrity contract each one carries): `NPC.voiceNotes?`, `Secret.revealsSecretId?` / `isVital?` /
`cluesNeeded?`, `SessionLog.stage?` (**id-bearing** — in the purge sweep and both remap passes),
`Plot.clock?` / `Plot.ifIgnored?` (read through `utils/plotClock`), `PlayerCharacter.playerFlags?`,
`Location.aspects?`. The shared-model fields (`aliases?`, `tags?`, `statBlock?`, `lifeStatus?`, `Item.holderId?`,
`Location.lair?` / `pictures?`, `Scene.encounter?`, `PlayerCharacter.storyProfile?` and the rest) are listed in `types/CLAUDE.md`;
they come from the AI DM app's model so a campaign can move between the two apps without loss. Every one of them is optional on every surface and never lints as a gap; an old save
without them is exactly as valid as a new one.

### What the party knows

A `Secret` does not say whether it has been revealed. The record is a `discovery` entry in a `SessionLog`
(`discovery-alone` when one character learned it), and `utils/partyKnowledge.readPartyKnowledge` is the only reader.
Write it with `campaignService.recordPartyLearned(secretId, sessionId?, characterId?)` and undo it with
`takeBackDiscovery(secretId, scope?)`. With no session it goes in the one log whose status is `outside-session`; that
log is not a session, so filter with `isPlayableSession` wherever logs are counted, numbered or listed as sessions.
Old saves' `isRevealed` / `revealedInSessionId` become entries on load (`migrateRevealFlags`).

### Adding a New Entity Type (13 Steps)

1. Create `types/NewEntity.ts` (must have `id`, `name`)
2. Export from `types/index.ts`
3. Add array to `Campaign` interface in `types/Campaign.ts`
4. Add the key to `EntityCollectionKey` and a `makeEntityCrud` spec in `campaignService.ts` (the purge runs automatically; add any new id-bearing field to `_purgeEntityReferences`)
5. Add mock data in `ai/mockService.ts`
6. Add facade function in `aiService.ts`
7. Add default factory in `utils/entityUtils.ts`
8. Add entry to `ENTITY_TYPE_CONFIG` in `entityUtils.ts` (and confirm its color/shades are covered by `index.css`'s safelist)
9. Create generator in `components/generators/`
10. Create dashboard in `components/dashboards/` (use `EntityCreationPanel` + `useEntitySearch`)
11. Create editor in `components/editors/`
12. Add to `EditorView` in `types/navigation.ts`, to `ViewRouter.tsx`, and to `VALID_DOC_VIEWS` in `utils/appRoutes.ts`
13. Add sidebar entry in `CampaignSidebar.tsx`

---

## Styling Conventions

Tailwind is compiled at build time by `@tailwindcss/vite`. `index.css` is the entry point
(`@import "tailwindcss"`) and is linked from `index.html`; it also carries the
`@source inline(...)` safelist for runtime-composed entity-accent classes. `index.html` has no styles, only a CSP that
restricts `script-src` to `'self'` — no remote script or font origins. Fonts are self-hosted (`@fontsource-variable/*`).

**Two looks** (`docs/design/look-and-feel.md`, read it before styling): Classic ink and gold on a desktop, Illustrated paper
on a phone or tablet, picked by `utils/uiStyle.ts`. Illustrated recolours the Classic classes in `index.css` §8; the title,
the library, and a person's or place's page have layouts of their own built from `components/common/page/`.

### Classic Tokens (slate + amber)

| Token | Usage |
|-------|-------|
| `bg-slate-900/800/700` | Page / card / secondary bg |
| `text-slate-100/300/400` | Primary / secondary / muted text |
| `text-amber-300`, `bg-gilded text-slate-950` | Accent text; the one primary button per surface (`<Button>`) |
| `surface-card`, `font-serif`, `font-display` | Cards, names and prose, titles of 20px or more |
| `border-slate-700/600` | Borders, input borders |
| `rounded-lg/md` | Cards / inputs |

Use `inputBaseClasses` / `textareaBaseClasses` from `components/common/Textarea.tsx` for form fields.

### Entity Type Colors (via `ENTITY_TYPE_CONFIG`)

npc=amber, location=emerald, faction=violet, item=sky, adventure=orange, article=cyan,
sessionLog=rose, playerCharacter=teal, plot=yellow, note=slate, **scene=blue**, secret=fuchsia

`ENTITY_TYPE_CONFIG` is typed against the closed `EntityTypeKey` union — a missing entry is a compile
error. Look up an arbitrary string with `getEntityTypeConfig` / `isEntityTypeKey`.

(`session-log` / `player-character` kebab aliases map to the same entries.)

**Indigo is reserved exclusively for RealmChatWidget.**

---

## Common Tasks

### Adding a New AI Function

1. Implement in `services/ai/[module].ts`
2. Add mock in `ai/mockService.ts`
3. Add facade in `aiService.ts` with mock/real switching
4. Import only from `aiService.ts` in components

### Adding a New View

1. Add to `EditorView` in `types/navigation.ts` and `VALID_DOC_VIEWS` in `utils/appRoutes.ts`
2. Add rendering in `ViewRouter.tsx`
3. Add sidebar entry in `CampaignSidebar.tsx`

### Campaign Context for AI Calls

`buildCampaignContext` takes a single options object (`ContextOptions`), not positional args:

```typescript
import { buildCampaignContext } from '@/services/contextBuilder';
const ctx = buildCampaignContext({
  variant: 'generation',        // 'generation' | 'coach' | 'chat'
  campaign,
  maxTokenEstimate: 4000,       // default 4000 (≈16 000 chars)
  // optional: activeSceneId, activeSessionId, focusEntityId, focusEntityType, focusSelection
});
```

Pass `activeSessionId` whenever a session is live: the builder reads the session's Stage from it ("On
Stage Now" — place, present cast, and what is happening), so the AI knows who is in the room
even when no prepped scene is active. Plot lines carry `[clock n/m]` and `— if ignored: …`; the
Player Characters roster carries each player's `playerFlags`. Every variant carries reveal state:
unrevealed secrets linked to what is in scope, and revealed secrets as party knowledge (in-scope ones
first, capped at a quarter of the budget).

---

## Conventions & Pitfalls

| Rule | Details |
|------|---------|
| No `src/` directory | All code at project root |
| Icons via `Icons.tsx` | Never import directly from `lucide-react` |
| Types via `types/index.ts` | Use barrel export |
| Named exports only | No `export default` (`App.tsx` is the one exception) |
| AI facade only | Import from `aiService.ts`, never `ai/` modules directly — audio transcription included |
| Mock mode required | Every AI function needs a mock in `mockService.ts` |
| Always pass campaignContext | AI content needs world context for consistency |
| Spoiler control is the prompt plus the GM's review | Realmweaver is the GM's private workspace: the GM reads all AI output and reviews anything before sharing it. `Secret` reveal state (`discovery` entries in Session Logs, clue → revelation edges) tracks what the party has discovered. The context builder chooses what is relevant and what fits the budget, not what is safe to show. A prompt whose output players will hear or read carries one sentence telling the model to keep undiscovered material out — the unrevealed-secrets header, the session recap and the cold open do. Anything beyond that sentence (extra variants, field filters, split calls, never-leak tests) needs an explicit request from the user. This rule covers campaign content only — data durability, credential and proxy safeguards stay |
| Check a value's shape where it enters | Saved campaigns and file imports pass through `migrateCampaignsData`, templates through `importTemplateData`, and generated entities through their module's normaliser. Readers past those points use a plain `?? []` for optional fields and add no `Array.isArray` or `typeof` re-checks. A new loose field, or a new path that writes model output into the store, gets its one check at that entry |
| No direct state mutation | Use campaignService methods (Immer internally) |
| `useSyncExternalStore` | React subscription pattern for campaignService |
| Never write to the store in a setState updater | Functional updaters run during render and StrictMode double-invokes them — derive in the updater, commit outside it |
| `useDebouncedFieldCommit` | Use for debounced entity-field commits in editors; it flushes on entity switch and unmount so edits can't land on the wrong id |
| ENV reads stay literal | In `modelConfig.ts` every read must be a literal `process.env.<KEY>` token inside `safeEnv(() => …)`; a whole-object `process.env` shim breaks Vite's `define` substitution and silently disconnects every `REALMWEAVER_*` setting |
| No dynamic Tailwind class strings | Build-time scanning only sees literal class names — prefer static class maps; any runtime-composed utility must be covered by `index.css`'s `@source inline(...)` safelist |
| `DialogShell` for all modals | Focus trap, Escape, ARIA |
| `useConfirmDialog` not `window.confirm` | Branded UI |
| `useToast` not `window.alert` | Non-blocking |
| `ENTITY_TYPE_CONFIG` | Single source for entity colors/icons, never hardcode |
| `slate-*` not `stone-*` | Consistent color tokens |
| Update `ViewRouter.tsx` | New views need `types/navigation.ts`, `ViewRouter.tsx`, the sidebar and `utils/appRoutes.ts` |
| `EntityCreationPanel` | Required for all dashboard creation UIs |
| Cascade deletion | Automatic through `makeEntityCrud`; only bespoke deletes (`deleteScene`, `deleteAdventure`'s scene sweep) call `_purgeEntityReferences` by hand. New id-bearing fields must be added to the sweep |
| `useAiRequest` for AI calls in components | Aborts on unmount so a stale generation can't create an entity later; show a Cancel `<Button>` while loading |
| `useIncrementalList` for entity grids | Lists over 100 items render 60 at a time; pass `itemCount`/`onRequestIndex` to `useRovingTabIndex` so keyboard nav still reaches every card |
| `buildEntityContext` for editor AI context | One builder for every `RegenerateButton`; never inline a template string |
| Entity names in prose → `getMatchingEngine()` | One matcher for inline links, suggestions and auto-linking; ambiguous shared names are flagged, never auto-applied |
| No indigo outside RealmChat | Indigo is reserved for the AI assistant widget |
| `<Button>` for action buttons | Use `Button` component (primary/secondary/ghost/danger/icon variants) for action buttons. Raw `<button>` only for cards, tabs, chips, toggles, semantic role buttons |
| jsdom is opt-in | Vitest's default environment is `node`; component tests need `// @vitest-environment jsdom` as the file's first line |

---

## Documentation Maintenance (MANDATORY)

| What Changed | Update |
|-------------|--------|
| New component/service/type | `docs/architecture/high-level-design.md` |
| Architecture pattern | `high-level-design.md` + `technical-design.md` |
| New entity type / data model | `high-level-design.md` + `CLAUDE.md` (type system) |
| New AI service function | `CLAUDE.md` (AI Service Integration) |
| Major feature | `README.md` |
