/**
 * continuityThreads — pure "loose ends" selector for the Prep-to-Play
 * Continuity Bridge (roadmap L3).
 *
 * Given a Campaign, compute the threads a GM should pick back up next
 * session:
 *
 *   - `session-loose-ends` — one per line of the `looseEnds` the GM wrote, from
 *     the last completed session with anything written up (SessionEndWizard
 *     writes it).
 *   - `plot`               — every plot whose status is not `resolved`, annotated
 *     with how it fared in the most recent completed session's
 *     `plotProgressions`.
 *   - `scene`              — scenes left `in-progress`.
 *   - `adventure`          — adventures part-way through (≥1 completed scene and
 *     ≥1 scene still to run).
 *   - `secret`             — the "loaded guns": unrevealed secrets linked to
 *     something on stage in the last completed session or a planned/live one
 *     (`storyDerivations.deriveLoadedGuns`, reused verbatim).
 *
 * The GM's own loose ends come first, in the order they wrote them. The rest
 * rank by recency: the thread touched by the newest played session comes
 * first; untouched threads sink to the bottom. Ties break by kind (order
 * above), then active-before-dormant for plots, then title.
 *
 * Built on `utils/storyDerivations.ts` (the Tonight's Table derivations) —
 * same played-session order, same last-completed-session rule, same
 * campaign-wide scene lookup and on-stage id net — so this list and
 * Tonight's Table never disagree about what "last session" means. What this
 * module adds is the flattening into one ranked, checkable list that
 * SessionPrepWizard carries into prepNotes and the Session Runner's
 * LooseEndsPanel navigates from.
 *
 * No store access, no React — callers pass the campaign in.
 */
import type { Campaign, SessionLog, PlotSessionStatus } from '../types/index';
import type { QuickCardEntityType } from './entityDetailExtractors';
import { secretScope, type SecretScope } from './secretLinks';
import { stillOpen } from './sessionFacts';
import { plotMark } from './sessionPlots';
import {
    getPlayedSessionsInOrder,
    getLastCompletedSession,
    getSessionOnStageIds,
    deriveLoadedGuns,
    resolveSceneById,
} from './storyDerivations';

export type ContinuityThreadKind = 'session-loose-ends' | 'plot' | 'scene' | 'adventure' | 'secret';

export interface ContinuityThread {
  /** Stable unique key: `${kind}:${entityId}`, plus `:${line}` for a loose end. */
    id: string;
    kind: ContinuityThreadKind;
    /** Id of the underlying entity (session log, plot, scene, adventure, secret). */
    entityId: string;
    title: string;
    /** Most recent played session that touched this thread, if any. */
    lastTouchedSessionId?: string;
    summary: string;
    /** How the most recent completed session left this plot (plot threads only). */
    lastProgression?: PlotSessionStatus;
    /** Where a click should navigate, when the thread maps to a navigable entity. */
    navigateTo?: { type: QuickCardEntityType; id: string };
}

const KIND_ORDER: Record<ContinuityThreadKind, number> = {
    'session-loose-ends': 0,
    plot: 1,
    scene: 2,
    adventure: 3,
    secret: 4,
};

export const CONTINUITY_THREAD_LABELS: Record<ContinuityThreadKind, string> = {
  'session-loose-ends': 'Loose end',
    plot: 'Plot',
    scene: 'Scene',
    adventure: 'Adventure',
    secret: 'Secret',
};

const SUMMARY_EXCERPT = 160;

const excerpt = (text: string | undefined, max: number): string => {
    const t = (text ?? '').replace(/\s+/g, ' ').trim();
    return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

/** Resolve an arbitrary entity id (type unknown) to a navigable type + display name. */
export const resolveContinuityEntity = (
    campaign: Campaign,
    id: string,
): { type: QuickCardEntityType; name: string } | null => {
    const byName = <T extends { id: string; name: string }>(list: T[] | undefined, type: QuickCardEntityType) => {
        const e = list?.find(x => x.id === id);
        return e ? { type, name: e.name } : null;
    };
    const byTitle = <T extends { id: string; title: string }>(list: T[] | undefined, type: QuickCardEntityType) => {
        const e = list?.find(x => x.id === id);
        return e ? { type, name: e.title } : null;
    };
    const direct =
        byName(campaign.npcs, 'npc') ??
        byName(campaign.locations, 'location') ??
        byName(campaign.factions, 'faction') ??
        byName(campaign.items, 'item') ??
        byTitle(campaign.adventures, 'adventure') ??
        byTitle(campaign.articles, 'article') ??
        byTitle(campaign.plots, 'plot');
    if (direct) return direct;
    const pc = campaign.playerCharacters?.find(p => p.id === id);
    if (pc) return { type: 'player-character', name: pc.characterSocial?.characterName || pc.playerName };
    const scene = resolveSceneById(campaign, id);
    return scene ? { type: 'scene', name: scene.scene.title } : null;
};

/** Legacy inquiry links can name a scene, PC or adventure outside the picker. */
function linkedEntity(campaign: Campaign, scope: SecretScope, ref: string) {
  const target = scope.byRef.get(ref);
  if (target) return target;
  if (ref.startsWith('rec:') || !scope.tagRefs(ref).length) return null;
  const other = resolveContinuityEntity(campaign, ref);
  return other && { id: ref, ...other };
}

// The thread only needs the destination, never the full record.
const navigation = (target?: ContinuityThread['navigateTo']) =>
  target ? { navigateTo: { type: target.type, id: target.id } } : {};

/** Use the same typed links to date a lead, describe it and open its record. */
function secretThreads(campaign: Campaign, played: SessionLog[]): ContinuityThread[] {
  const scope = secretScope(campaign);
  const onStage = played.map(s => ({ session: s, ids: getSessionOnStageIds(campaign, s, scope) }));
  const linkedDetails = (secretId: string) => {
    const refs = scope.selected(secretId);
    const touched = onStage.find(({ ids }) => refs.some(ref => ids.has(ref)));
    const entities = refs.flatMap(ref => linkedEntity(campaign, scope, ref) ?? []);
    const names = entities.map(entity => entity.name).filter(Boolean);
    return { lastTouchedSessionId: touched?.session.id, entities, names };
  };

  const threads: ContinuityThread[] = [];
  const guns = deriveLoadedGuns(campaign, scope);
  for (const gun of guns) {
    const { lastTouchedSessionId, entities, names } = linkedDetails(gun.secretId);
    const target = gun.triggeringEntities[0] ?? entities.find(e => gun.triggeringEntityIds.includes(e.id));
    const lead = gun.reason === 'planned' ? 'On stage tonight' : 'Primed from last session';
    const tied = names.length ? `, tied to ${names.join(', ')}` : '';
    threads.push({
      id: `secret:${gun.secretId}`,
      kind: 'secret',
      entityId: gun.secretId,
      title: gun.secretTitle,
      lastTouchedSessionId,
      summary: `${lead}: ${gun.category} not yet learned${tied}.`,
      ...navigation(target),
    });
  }

  return threads;
}

/** What the GM wrote down as still open, one thread per line, whole, each on the session that first wrote it. */
export function looseEndThreads(campaign: Campaign): ContinuityThread[] {
  const sessions = campaign.sessionLogs ?? [];
  const titles = new Map(sessions.map((session) => [session.id, session.title]));
  return stillOpen(sessions).map(({ text, since, listed }, index) => ({
    id: `session-loose-ends:${listed}:${index}`,
    kind: 'session-loose-ends',
    entityId: since,
    title: text,
    lastTouchedSessionId: listed,
    summary: `From "${titles.get(since)}"`,
    navigateTo: { type: 'session-log', id: since },
  }));
}

/**
 * Compute the ranked list of continuity threads ("loose ends") for the next
 * session. Pure: same campaign in, same list out.
 */
export const computeContinuityThreads = (campaign: Campaign): ContinuityThread[] => {
    // Newest first — storyDerivations orders oldest first.
    const played = getPlayedSessionsInOrder(campaign).slice().reverse();
    const recency = new Map(played.map((s, i) => [s.id, i]));
    const previous = getLastCompletedSession(campaign);
    const threads: ContinuityThread[] = [];
    const dormantPlotIds = new Set<string>();

    // ── Unresolved plots ───────────────────────────────────────────────────
    for (const plot of campaign.plots ?? []) {
        if (plot.status === 'resolved') continue;
        if (plot.status === 'dormant') dormantPlotIds.add(plot.id);
    const touched = played.find(s => plotMark(s, plot.id) !== null);
        const lastProgression = previous?.plotProgressions?.[plot.id];
        const parts: string[] = [];
        if (plot.status === 'dormant') parts.push('Dormant.');
        if (lastProgression) parts.push(`Last session: ${lastProgression}.`);
        else if (touched) parts.push(`Last touched in "${touched.title}".`);
        else parts.push('Not yet touched in play.');
        const desc = excerpt(plot.description, SUMMARY_EXCERPT);
        if (desc) parts.push(desc);
        threads.push({
            id: `plot:${plot.id}`,
            kind: 'plot',
            entityId: plot.id,
            title: plot.title,
            lastTouchedSessionId: touched?.id,
            summary: parts.join(' '),
            ...(lastProgression ? { lastProgression } : {}),
            navigateTo: { type: 'plot', id: plot.id },
        });
    }

    // ── Scenes left in progress / adventures part-way through ──────────────
    for (const adv of campaign.adventures ?? []) {
        const scenes = adv.scenes ?? [];
        for (const scene of scenes) {
            if (scene.status !== 'in-progress') continue;
            const touched = played.find(s => (s.plannedSceneIds ?? []).includes(scene.id));
            const notes = excerpt(scene.gmNotes, SUMMARY_EXCERPT);
            threads.push({
                id: `scene:${scene.id}`,
                kind: 'scene',
                entityId: scene.id,
                title: scene.title,
                lastTouchedSessionId: touched?.id,
                summary: [`Left in progress in "${adv.title}".`, notes].filter(Boolean).join(' '),
                navigateTo: { type: 'scene', id: scene.id },
            });
        }
        const done = scenes.filter(s => s.status === 'completed').length;
        if (done > 0 && done < scenes.length) {
            const touched = played.find(s => s.adventureId === adv.id);
            threads.push({
                id: `adventure:${adv.id}`,
                kind: 'adventure',
                entityId: adv.id,
                title: adv.title,
                lastTouchedSessionId: touched?.id,
                summary: `${done} of ${scenes.length} scenes completed.`,
                navigateTo: { type: 'adventure', id: adv.id },
            });
        }
    }

  threads.push(...secretThreads(campaign, played));

  const rank = (t: ContinuityThread) => recency.get(t.lastTouchedSessionId ?? '') ?? Number.MAX_SAFE_INTEGER;
  const isDormant = (t: ContinuityThread) => Number(dormantPlotIds.has(t.entityId));
  threads.sort((a, b) =>
    rank(a) - rank(b)
    || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
    || isDormant(a) - isDormant(b)
    || a.title.localeCompare(b.title));
  return [...looseEndThreads(campaign), ...threads];
};

const CARRIED_HEADING = 'Carried forward from previous sessions:';

/**
 * Render a set of threads as plain text suitable for appending to a
 * session's prep notes (and therefore to any AI context built from them).
 * Returns '' for an empty list.
 */
export const formatThreadsForPrep = (threads: ContinuityThread[]): string => {
    if (threads.length === 0) return '';
    const lines = threads.map(t => {
        const summary = t.summary ? ` — ${t.summary}` : '';
        return `- [${CONTINUITY_THREAD_LABELS[t.kind]}] ${t.title}${summary}`;
    });
  return [CARRIED_HEADING, ...lines].join('\n');
};

/** Prep notes without what an earlier session of this group carried into them. The GM's own notes stay. */
export function withoutCarriedThreads(prepNotes: string): string {
  // "Loose ends" is how an earlier version of the app labelled them.
  const bullets = [...Object.values(CONTINUITY_THREAD_LABELS), 'Loose ends'].map(label => `- [${label}] `);
  let carried = false;
  const kept = prepNotes.split('\n').filter(line => {
    carried = line === CARRIED_HEADING || (carried && bullets.some(bullet => line.startsWith(bullet)));
    return !carried;
  });
  return kept.join('\n').trimEnd();
}
