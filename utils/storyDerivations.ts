// utils/storyDerivations.ts
//
// Shared, pure story-shape derivations over a Campaign. Nothing here holds
// state, touches the store, or reads the clock — every function is safe to
// call inside a `useMemo`. Time is measured in **session ordinals**, never in
// dates: "last seen 3 sessions ago" is the unit a GM actually thinks in.
//
// Consumed first by `components/views/TonightsTable.tsx` (P1); P2's Callback
// Machine sampler and P6's story-health checks reuse the same functions.

import type { Campaign, SessionLog, SessionLogEntry, Scene, Secret, Adventure, PlayerCharacter } from '../types/index';
import { getMatchingEngine } from '../services/linking/engineRegistry';
import type { EntityCandidate } from '../services/linking/matchingEngine';
import { listOf, stageEventKind } from './stageEvents';
import { unlearnedSecrets } from './partyKnowledge';
import { entryKind } from './sessionFacts';
import { plotMark } from './sessionPlots';
import { secretScope, type SecretScope, type NamedSecretTarget, secretLinkId } from './secretLinks';

// ---------------------------------------------------------------------------
// Scene lookup — a session may pull scenes from ANY adventure (the scene
// menu, unstructured play), so every consumer that resolves a scene id must
// search the whole campaign, never one adventure.
// ---------------------------------------------------------------------------

/** A scene together with the adventure that owns it. */
export interface ResolvedScene {
  scene: Scene;
  adventure: Adventure;
}

/**
 * Finds a scene by id across every adventure in the campaign, with its owning
 * adventure. Returns null for a blank/unknown id. Pure; safe on an Immer draft
 * (it only `find`s — the objects it returns are the draft's own).
 */
export function resolveSceneById(campaign: Campaign, sceneId: string | null | undefined): ResolvedScene | null {
  if (!sceneId) return null;
  for (const adventure of campaign.adventures ?? []) {
    const scene = adventure.scenes?.find((s) => s.id === sceneId);
    if (scene) return { scene, adventure };
  }
  return null;
}

/**
 * The party's current place for coach suggestions: live Stage location/place first, then the
 * active prepped scene's location. The same active scene/session ids are passed to
 * `buildCampaignContext`; this structured value is for display and never parsed from prose.
 */
export function deriveCoachActiveLocation(
  campaign: Campaign,
  activeSceneId: string | null | undefined = campaign.activeSceneId,
  activeSessionId: string | null | undefined = campaign.activeSessionId,
): string | undefined {
  const activeSession = campaign.sessionLogs?.find(session => session.id === activeSessionId);
  const stage = activeSession?.stage;
  const stageLocation = stage?.locationId
    ? campaign.locations.find(location => location.id === stage.locationId)
    : undefined;
  if (stageLocation?.name) return stageLocation.name;
  if (stage?.place?.trim()) return stage.place.trim();

  const scene = resolveSceneById(campaign, activeSceneId)?.scene;
  return scene?.locationId
    ? campaign.locations.find(location => location.id === scene.locationId)?.name
    : undefined;
}

/** One prepped scene sitting on the shelf, ready to be pulled into tonight. */
export interface ShelfScene {
  scene: Scene;
  adventureId: string;
  adventureTitle: string;
}

/**
 * The scene shelf: every scene in the campaign that is still runnable
 * (`planned` or `in-progress`) and not already in the given session's
 * `plannedSceneIds`. Adventure order, then scene order. This is what the
 * Session Runner's "pull a scene from the shelf" picker lists — a menu of
 * prepped material across ALL adventures, not one adventure's track.
 */
export function deriveSceneShelf(campaign: Campaign, session: Pick<SessionLog, 'plannedSceneIds'> | null | undefined): ShelfScene[] {
  const planned = new Set(session?.plannedSceneIds ?? []);
  const shelf: ShelfScene[] = [];
  for (const adventure of campaign.adventures ?? []) {
    for (const scene of adventure.scenes ?? []) {
      if (scene.status === 'completed') continue;
      if (planned.has(scene.id)) continue;
      shelf.push({ scene, adventureId: adventure.id, adventureTitle: adventure.title });
    }
  }
  return shelf;
}

/** A played session, reduced to what a story-age label needs. */
export interface SessionRef {
  id: string;
  title: string;
  sessionDate: string;
  /** A sighting in a session still being played. */
  active?: boolean;
  /** 1-based position in the campaign's played-session order (oldest = 1). */
  ordinal: number;
}

/** Where one NPC stands relative to the table's attention. */
export interface NpcLastAppearance {
  npcId: string;
  npcName: string;
  /** The latest session with evidence of an appearance, if any. */
  lastSeen: SessionRef | null;
  /** Played sessions since `lastSeen` (0 = the most recent one); null without a record. */
  sessionsSinceSeen: number | null;
}

/** How long an open thread has been sitting still. */
export interface PlotThreadAge {
  plotId: string;
  plotTitle: string;
  /** The most recent played session that moved this thread; null if none did. */
  lastAdvanced: SessionRef | null;
  /** Played sessions since `lastAdvanced` (0 = the most recent one); null if never advanced. */
  sessionsSinceAdvanced: number | null;
  /**
   * Sort key for "stalest first". Equals `sessionsSinceAdvanced` when the
   * thread has ever advanced; otherwise the total number of played sessions —
   * a thread that has never moved has been sitting still for all of them.
   */
  sessionsStale: number;
}

/** Why an unrevealed secret is primed right now. */
export type LoadedGunReason = 'planned' | 'recent';

/** An unrevealed secret pointing at something about to be — or just — on stage. */
export interface LoadedGun {
  secretId: string;
  secretTitle: string;
  category: Secret['category'];
  /** The secret's own linked ids that are on stage, in the secret's order. */
  triggeringEntityIds: string[];
  /** Keep the matching record for the label and the link, even if IDs collide. */
  triggeringEntities: NamedSecretTarget[];
  reason: LoadedGunReason;
}

/**
 * Parses a `sessionDate` defensively. A blank or unparseable date sorts as
 * the epoch (earliest) rather than producing NaN and scrambling the order —
 * mirrors `SessionLogDashboard`'s `safeSessionTime`.
 */
function parseSessionDate(dateStr: string | undefined): number {
  if (!dateStr) return 0;
  const t = new Date(dateStr).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Sorts sessions oldest-first by `sessionDate`, breaking ties by the
 * session's original position in `sessions` (a stable sort by hand, so
 * behaviour never depends on the engine's sort-stability guarantees).
 */
function sortSessionsByDate(sessions: SessionLog[]): SessionLog[] {
  return sessions
    .map((session, index) => ({ session, index }))
    .sort((a, b) => {
      const diff = parseSessionDate(a.session.sessionDate) - parseSessionDate(b.session.sessionDate);
      return diff !== 0 ? diff : a.index - b.index;
    })
    .map(({ session }) => session);
}

/**
 * Sessions the table has actually sat down for — `completed` and `active` —
 * oldest first by `sessionDate`. An unparseable or empty date sorts as the
 * epoch (earliest) rather than scrambling the order with NaN. Ties keep the
 * campaign array's own order. `planned` sessions are excluded: they have not
 * happened yet.
 */
export function getPlayedSessionsInOrder(campaign: Pick<Campaign, 'sessionLogs'>): SessionLog[] {
  const played = (campaign.sessionLogs ?? []).filter(
    (s) => s.status === 'completed' || s.status === 'active'
  );
  return sortSessionsByDate(played);
}

/**
 * The newest `completed` session, or null. A live (`active`) session is
 * deliberately ignored — its recap has not been written yet.
 */
export function getLastCompletedSession(campaign: Campaign): SessionLog | null {
  const completed = (campaign.sessionLogs ?? []).filter((s) => s.status === 'completed');
  if (completed.length === 0) return null;
  const ordered = sortSessionsByDate(completed);
  return ordered[ordered.length - 1];
}

/**
 * The newest `completed` session with a recap to read, or null. One ended without a recap does not
 * hide the one before it. What is still open is `stillOpen` (`sessionFacts.ts`).
 */
export function getLastRecappedSession(campaign: Campaign): SessionLog | null {
  const told = (campaign.sessionLogs ?? []).filter((s) => s.status === 'completed' && s.recap?.trim());
  return sortSessionsByDate(told).at(-1) ?? null;
}

/** Finds a scene by id across every adventure in the campaign. */
function findSceneById(campaign: Campaign, sceneId: string): Scene | undefined {
  return resolveSceneById(campaign, sceneId)?.scene;
}

/**
 * Evidence stays on the played log. A live Stage can be seeded from a plan
 * when the GM leaves a scene, so the Stage snapshot and departures alone
 * cannot establish who actually appeared. The Stage
 * logs real entrances. A GM can also confirm appearances at wrap-up.
 */
export function getSessionAppearanceIds(campaign: Campaign, session: SessionLog): Set<string> {
  if (session.status !== 'active' && session.status !== 'completed') return new Set();
  const ids = listOf(session.structuredNotes)
    .filter(note => entryKind(note) === 'npc')
    .flatMap(note => listOf(note.taggedEntityIds));
  if (!ids.length) return new Set();
  const roster = new Set((campaign.npcs ?? []).map(n => n.id));
  return new Set(ids.filter(id => roster.has(id)));
}

type AddSessionRef = (id: string, type?: string) => void;

function addLoggedReferences(session: SessionLog, add: AddSessionRef) {
  for (const note of listOf(session.structuredNotes)) {
    if (note?.type === 'discovery-withdrawn') continue;
    // Stage entries carry a specific kind even when an NPC and location share a bare ID.
    // Ordinary GM tags remain untyped.
    const kind = entryKind(note);
    if (note?.type === 'scene-transition' && !kind) continue;
    for (const id of listOf(note?.taggedEntityIds)) add(id, kind);
  }
  for (const id of Object.keys(session.plotProgressions ?? {})) add(id, 'plot');
}

function addPlannedReferences(campaign: Campaign, session: SessionLog, add: AddSessionRef) {
  for (const id of listOf(session.plannedNpcIds)) add(id, 'npc');
  for (const id of listOf(session.plannedLocationIds)) add(id, 'location');
  for (const id of listOf(session.relatedPlotIds)) add(id, 'plot');
  // The lists above say who and where the planned scenes show (utils/sessionRoster.ts); a session
  // without them shows its scenes as written.
  for (const sceneId of listOf(session.plannedSceneIds)) {
    const scene = findSceneById(campaign, sceneId);
    if (!session.plannedNpcIds) for (const id of listOf(scene?.npcIds)) add(id, 'npc');
    if (!session.plannedLocationIds && scene?.locationId) add(scene.locationId, 'location');
  }
}

/**
 * The wider set of references that can prompt a GM lead. A logged mention
 * can suggest a callback without counting as a sighting. Consult the current
 * scene definitions only for upcoming or live prep. Recasting a scene must
 * never change the past session's leads.
 */
export function getSessionOnStageIds(campaign: Campaign, session: SessionLog, scope?: SecretScope): Set<string> {
  const ids = new Set<string>();
  const add = (id: string, type?: string) => {
    if (!id) return;
    if (!scope) ids.add(id);
    else for (const ref of type ? scope.refs(id, type) : scope.tagRefs(id)) ids.add(ref);
  };
  addLoggedReferences(session, add);
  if (session.status === 'planned' || session.status === 'active') addPlannedReferences(campaign, session, add);
  return ids;
}

/**
 * One entry per NPC in the campaign, ranked most-offstage first: NPCs with
 * recorded appearances sort by `sessionsSinceSeen` descending, ahead of NPCs
 * with no recorded appearance. Equal staleness breaks by name.
 */
export function deriveNpcLastAppearances(campaign: Campaign): NpcLastAppearance[] {
  const playedSessions = getPlayedSessionsInOrder(campaign);
  const total = playedSessions.length;
  const sessionRefs: SessionRef[] = playedSessions.map((s, i) => ({
    id: s.id,
    title: s.title,
    sessionDate: s.sessionDate,
    ordinal: i + 1,
    active: s.status === 'active',
  }));
  const appearanceSets = playedSessions.map((s) => getSessionAppearanceIds(campaign, s));

  const results: NpcLastAppearance[] = (campaign.npcs ?? []).map((npc) => {
    for (let i = total - 1; i >= 0; i--) {
      if (appearanceSets[i].has(npc.id)) {
        return {
          npcId: npc.id,
          npcName: npc.name,
          lastSeen: sessionRefs[i],
          sessionsSinceSeen: total - 1 - i,
        };
      }
    }
    return { npcId: npc.id, npcName: npc.name, lastSeen: null, sessionsSinceSeen: null };
  });

  results.sort((a, b) => {
    if (a.sessionsSinceSeen === null && b.sessionsSinceSeen === null) {
      return a.npcName.localeCompare(b.npcName);
    }
    if (a.sessionsSinceSeen === null) return 1;
    if (b.sessionsSinceSeen === null) return -1;
    if (a.sessionsSinceSeen !== b.sessionsSinceSeen) return b.sessionsSinceSeen - a.sessionsSinceSeen;
    return a.npcName.localeCompare(b.npcName);
  });

  return results;
}

/**
 * One entry per **active** plot, stalest first (`sessionsStale` descending,
 * then title ascending). A session moves a thread only when the GM marked it
 * `'advanced'` (`plotMark`); a link on its own does not count.
 */
export function derivePlotThreadAges(campaign: Campaign): PlotThreadAge[] {
  const playedSessions = getPlayedSessionsInOrder(campaign);
  const total = playedSessions.length;
  const sessionRefs: SessionRef[] = playedSessions.map((s, i) => ({
    id: s.id,
    title: s.title,
    sessionDate: s.sessionDate,
    ordinal: i + 1,
  }));

  const activePlots = (campaign.plots ?? []).filter((p) => p.status === 'active');

  const results: PlotThreadAge[] = activePlots.map((plot) => {
    for (let i = total - 1; i >= 0; i--) {
      if (plotMark(playedSessions[i], plot.id) === 'advanced') {
        const sessionsSinceAdvanced = total - 1 - i;
        return {
          plotId: plot.id,
          plotTitle: plot.title,
          lastAdvanced: sessionRefs[i],
          sessionsSinceAdvanced,
          sessionsStale: sessionsSinceAdvanced,
        };
      }
    }
    return {
      plotId: plot.id,
      plotTitle: plot.title,
      lastAdvanced: null,
      sessionsSinceAdvanced: null,
      sessionsStale: total,
    };
  });

  results.sort((a, b) => {
    if (a.sessionsStale !== b.sessionsStale) return b.sessionsStale - a.sessionsStale;
    return a.plotTitle.localeCompare(b.plotTitle);
  });

  return results;
}

function plannedStage(campaign: Campaign, scope: SecretScope): Set<string> {
  const refs = new Set<string>();
  for (const session of campaign.sessionLogs ?? []) {
    if (session.status !== 'planned' && session.status !== 'active') continue;
    for (const ref of getSessionOnStageIds(campaign, session, scope)) refs.add(ref);
  }
  return refs;
}

/** An unlearned lead in an upcoming or live session, or the last completed
 * session. A planned match takes precedence over a recent match.
 */
export function deriveLoadedGuns(campaign: Campaign, scope = secretScope(campaign)): LoadedGun[] {
  const unrevealed = unlearnedSecrets(campaign);
  if (unrevealed.length === 0) return [];

  const plannedOnStageIds = plannedStage(campaign, scope);
  const lastCompleted = getLastCompletedSession(campaign);
  const recentOnStageIds = lastCompleted ? getSessionOnStageIds(campaign, lastCompleted, scope) : new Set<string>();

  const guns: LoadedGun[] = [];
  for (const secret of unrevealed) {
    const linked = scope.selected(secret.id);
    const planned = linked.filter(ref => plannedOnStageIds.has(ref));
    const hits = planned.length ? planned : linked.filter(ref => recentOnStageIds.has(ref));
    if (!hits.length) continue;
    guns.push({
      secretId: secret.id,
      secretTitle: secret.title,
      category: secret.category,
      triggeringEntityIds: [...new Set(hits.map(secretLinkId))],
      triggeringEntities: hits.flatMap(ref => scope.byRef.get(ref) ?? []),
      reason: planned.length ? 'planned' : 'recent',
    });
  }

  guns.sort((a, b) => {
    if (a.reason !== b.reason) return a.reason === 'planned' ? -1 : 1;
    return a.secretTitle.localeCompare(b.secretTitle);
  });

  return guns;
}

/** The leads for tonight, as the prep wizard's "Leads for tonight" and the prep sheet list them. */
export interface LeadsForTonight {
  /** Leads not learned that are linked to tonight's roster (every such lead when there is no roster). */
  tied: Secret[];
  /** Leads not learned linked to nothing: they drop into any scene (empty when there is no roster). */
  anyScene: Secret[];
}

type PrepRoster = { npcIds: Iterable<string>; locationIds: Iterable<string> };

function rosterRefs(roster: PrepRoster | readonly string[], scope: SecretScope): Set<string> {
  if ('npcIds' in roster) {
    const cast = Array.from(roster.npcIds).flatMap(id => scope.refs(id, 'npc'));
    const places = Array.from(roster.locationIds).flatMap(id => scope.refs(id, 'location'));
    return new Set([...cast, ...places]);
  }
  // A bare ID with no record may still be an import. Keep the
  // original key so an ambiguous roster never looks like an empty one.
  return new Set(roster.flatMap(id => {
    const refs = scope.refs(id);
    if (refs.includes(id)) return [id, ...scope.refs(id, 'npc'), ...scope.refs(id, 'location')];
    return [id, ...refs];
  }));
}

/** Keep cast and places distinct, including when both share one old ID.
 * With no roster, keep every unlearned lead once. An ambiguous old link is
 * still a link and must never drop into the unlinked group.
 */
export function leadsForTonight(campaign: Campaign, roster: PrepRoster | readonly string[]): LeadsForTonight {
  const leads = unlearnedSecrets(campaign);
  const scope = secretScope(campaign);
  const keys = rosterRefs(roster, scope);
  if (!keys.size) return { tied: leads, anyScene: [] };
  return {
    tied: leads.filter(item => scope.selected(item.id).some(ref => keys.has(ref))),
    anyScene: leads.filter(item => !item.linkedEntityIds?.length),
  };
}

// ---------------------------------------------------------------------------
// PC spotlight — "review the characters" (Shea, step 1) / "be a fan of the
// players" (Cook), as a derivation. Player characters are not @-mention
// candidates today, so a PC's presence in a session is read from the running
// log's TEXT or from an explicit PC id tag. Inferred names use the shared
// matcher over the full party, and only unique matches above its documented
// minimum confidence count.
// ---------------------------------------------------------------------------

/** Where one player character stands relative to the table's attention. */
export interface PcSpotlight {
  pcId: string;
  pcName: string;
  playerName: string;
  /** The most recent played session whose log named this character; null if none ever did. */
  lastSpotlight: SessionRef | null;
  /** Played sessions since `lastSpotlight` (0 = the most recent one); null if never. */
  sessionsSinceSpotlight: number | null;
}

const MIN_SPOTLIGHT_NAME_LENGTH = 3;
/**
 * Keep distinctive exact short names and normal case-insensitive full names,
 * but reject common-word matches (May/Will), which score at most 0.60, and
 * low-confidence collisions. A unique first-name alias at 0.60 remains viable
 * for backwards compatibility; canonical common-word matches at that score
 * need a clearer full name. Matching scores are documented in matchingEngine.ts.
 */
export const MIN_SPOTLIGHT_CONFIDENCE = 0.6;

/** The name forms a note is scanned for: the full name plus its usable first-name alias. */
function spotlightNameForms(fullName: string): string[] {
  const trimmed = fullName.trim();
  if (trimmed.length < MIN_SPOTLIGHT_NAME_LENGTH) return [];
  const forms = [trimmed];
  const first = trimmed.split(/\s+/)[0];
  if (first && first !== trimmed && first.length >= MIN_SPOTLIGHT_NAME_LENGTH) forms.push(first);
  return forms;
}

type SpotlightCharacter = { id: string; name: string; playerName?: string };

/**
 * Every form that means this character: their own name, then their player's, since a GM writes down either. A form
 * another character bears stays that character's, so a player called Sam never blurs a character called Sam.
 */
function spotlightForms({ id, name, playerName = '' }: SpotlightCharacter, characters: SpotlightCharacter[]): string[] {
  const borne = new Set(
    characters.filter(other => other.id !== id).flatMap(other => spotlightNameForms(other.name)).map(form => form.toLowerCase()),
  );
  return [...spotlightNameForms(name), ...spotlightNameForms(playerName).filter(form => !borne.has(form.toLowerCase()))];
}

/** Stable party-wide arrays let the shared matching engine reuse its compiled index. */
const spotlightCandidateCache = new Map<string, EntityCandidate[]>();

function spotlightCandidates(characters: SpotlightCharacter[]): EntityCandidate[] {
  const key = JSON.stringify(characters);
  let cached = spotlightCandidateCache.get(key);
  if (!cached) {
    cached = characters.flatMap(character => {
      const [full, ...aliases] = spotlightForms(character, characters);
      return full ? [{ id: character.id, name: full, type: 'player-character', aliases }] : [];
    });
    if (spotlightCandidateCache.size >= 256) spotlightCandidateCache.clear();
    spotlightCandidateCache.set(key, cached);
  }
  return cached;
}

function confidentlyMentionedIds(text: string, characters: SpotlightCharacter[]): Set<string> {
  if (!text || characters.length === 0) return new Set();
  const matches = getMatchingEngine().findMatches(text, spotlightCandidates(characters));
  return new Set(
    matches
      .filter(match =>
        !match.ambiguous && (
          match.confidence > MIN_SPOTLIGHT_CONFIDENCE ||
          (match.confidence === MIN_SPOTLIGHT_CONFIDENCE && match.candidates?.length === 1 && match.candidates[0].viaAlias)
        )
      )
      .map(match => match.entityId),
  );
}

/**
 * True when `text` names the character, on Unicode word boundaries, ignoring
 * case. Routed through the shared linking engine (`services/linking`) so the
 * spotlight heuristic can never disagree with LinkedText / link suggestions
 * about what counts as a name occurrence (roadmap L7).
 */
export function textNamesCharacter(text: string, characterName: string): boolean {
  return confidentlyMentionedIds(text, [{ id: 'pc', name: characterName }]).has('pc');
}

function pcDisplayName(pc: PlayerCharacter): string {
  return pc.characterSocial?.characterName?.trim() || '';
}

// Automatic NPC and location entries cannot establish that a player character with the same ID or
// first name had a moment, and the end of a fight names everyone who was in it.
function isNobodysMoment(note: SessionLogEntry): boolean {
  return note.type === 'npc-created' || note.type === 'npc-appearance' || note.type === 'combat' || !!stageEventKind(note);
}

/**
 * How many running-log entries in `session` put each player character in the
 * spotlight (named in the text, themselves or their player, or tagged by id). Every PC gets a key, so a
 * zero reads as "hasn't had a moment tonight" rather than as absence.
 */
export function countPcSpotlightInSession(campaign: Campaign, session: SessionLog): Map<string, number> {
  const counts = new Map<string, number>();
  const pcs = campaign.playerCharacters ?? [];
  for (const pc of pcs) counts.set(pc.id, 0);
  const characters = pcs.map(pc => ({ id: pc.id, name: pcDisplayName(pc), playerName: pc.playerName?.trim() }));
  for (const note of listOf(session.structuredNotes)) {
    if (!note || isNobodysMoment(note)) continue;
    // A scene's place can share an id with a character.
    const tagged = new Set(entryKind(note) ? [] : listOf(note.taggedEntityIds));
    const inferred = confidentlyMentionedIds(note.content ?? '', characters);
    for (const pc of pcs) {
      if (tagged.has(pc.id) || inferred.has(pc.id)) {
        counts.set(pc.id, (counts.get(pc.id) ?? 0) + 1);
      }
    }
  }
  return counts;
}

/**
 * One entry per player character, quietest first: characters never named in
 * any played session's log come first (they are the ones being missed), then
 * by `sessionsSinceSpotlight` descending, ties by character name. A campaign
 * with no PCs yields an empty list.
 */
export function derivePcSpotlight(campaign: Campaign): PcSpotlight[] {
  const playedSessions = getPlayedSessionsInOrder(campaign);
  const total = playedSessions.length;
  const sessionRefs: SessionRef[] = playedSessions.map((s, i) => ({
    id: s.id,
    title: s.title,
    sessionDate: s.sessionDate,
    ordinal: i + 1,
  }));
  const spotlightSets = playedSessions.map((s) => {
    const counts = countPcSpotlightInSession(campaign, s);
    return new Set(Array.from(counts.entries()).filter(([, n]) => n > 0).map(([id]) => id));
  });

  const results: PcSpotlight[] = (campaign.playerCharacters ?? []).map((pc) => {
    const pcName = pcDisplayName(pc) || 'Unnamed character';
    const playerName = pc.playerName ?? '';
    for (let i = total - 1; i >= 0; i--) {
      if (spotlightSets[i].has(pc.id)) {
        return { pcId: pc.id, pcName, playerName, lastSpotlight: sessionRefs[i], sessionsSinceSpotlight: total - 1 - i };
      }
    }
    return { pcId: pc.id, pcName, playerName, lastSpotlight: null, sessionsSinceSpotlight: null };
  });

  results.sort((a, b) => {
    if (a.sessionsSinceSpotlight === null && b.sessionsSinceSpotlight === null) {
      return a.pcName.localeCompare(b.pcName);
    }
    if (a.sessionsSinceSpotlight === null) return -1;
    if (b.sessionsSinceSpotlight === null) return 1;
    if (a.sessionsSinceSpotlight !== b.sessionsSinceSpotlight) return b.sessionsSinceSpotlight - a.sessionsSinceSpotlight;
    return a.pcName.localeCompare(b.pcName);
  });

  return results;
}

/** Session-ordinal phrasing for a character's last spotlight. */
export function formatSpotlightLabel(spotlight: PcSpotlight): string {
  if (spotlight.sessionsSinceSpotlight === null) return "Hasn't had a moment yet";
  if (spotlight.sessionsSinceSpotlight === 0) return 'In the spotlight last session';
  if (spotlight.sessionsSinceSpotlight === 1) return 'Quiet for 1 session';
  return `Quiet for ${spotlight.sessionsSinceSpotlight} sessions`;
}

/** Session-ordinal phrasing for an NPC's last appearance. */
export function formatLastSeenLabel(appearance: NpcLastAppearance): string {
  if (appearance.sessionsSinceSeen === null) return 'No appearance logged';
  if (appearance.lastSeen?.active) return 'Seen this session';
  if (appearance.sessionsSinceSeen === 0) return 'Last seen last session';
  if (appearance.sessionsSinceSeen === 1) return 'Last seen 1 session ago';
  return `Last seen ${appearance.sessionsSinceSeen} sessions ago`;
}

/** Session-ordinal phrasing for how long a thread has sat still. */
export function formatThreadAgeLabel(thread: PlotThreadAge): string {
  if (thread.sessionsSinceAdvanced === null) return "Hasn't moved yet";
  if (thread.sessionsSinceAdvanced === 0) return 'Moved last session';
  if (thread.sessionsSinceAdvanced === 1) return "Hasn't moved in 1 session";
  return `Hasn't moved in ${thread.sessionsSinceAdvanced} sessions`;
}
