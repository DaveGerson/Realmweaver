
// components/views/TonightsTable.tsx
//
// Tonight's Table (design: docs/design/storyteller-first-design.md, P1) — the
// story-first campaign home. It answers "what matters tonight?" instead of
// "what data exists?", leading with the recap and populated story signals,
// then gathering missing material into one invitation and keeping session
// and play routes close at hand.
//
// Copy rules (docs/design/schema-presentation-guide.md): second person,
// present tense, plain verbs, no data-modeling words, no exclamation marks, no
// emoji. Empty states are invitations that point at what the GM could write
// next — never a report of missing rows. Entity accents come from
// ENTITY_TYPE_CONFIG only; secrets have no accent and must not be given one.

import React, { Suspense, useMemo, useState } from 'react';
import type { Campaign } from '../../types/index';
import { Button } from '../common/Button';
import { Icons } from '../common/Icons';
import { PageHeader } from '../common/PageHeader';
import { ENTITY_TYPE_CONFIG } from '../../utils/entityUtils';
import {
  type NpcLastAppearance,
  getPlayedSessionsInOrder,
  deriveNpcLastAppearances,
  derivePlotThreadAges,
  deriveLoadedGuns,
  derivePcSpotlight,
  formatLastSeenLabel,
  formatThreadAgeLabel,
  formatSpotlightLabel,
} from '../../utils/storyDerivations';
import { findLiveSession, preparedSessions } from '../../utils/preparedSessions';
import { lastPlayedDay, planSlipped } from '../../utils/sessionDates';
import { ClockPips } from '../common/ClockPips';
import { normalizePlotClock } from '../../utils/plotClock';
import { PreviouslyOn } from './session/PreviouslyOn';
import { ReadyToRun } from './session/ReadyToRun';

// Lazy-loaded — same mechanism SessionLogDashboard uses to open the wizard;
// only bundled once the GM actually asks for it.
const SessionPrepWizard = React.lazy(() =>
  import('@/components/dialogs/SessionPrepWizard').then((m) => ({ default: m.SessionPrepWizard }))
);

/** The offstage panel caps at six rows so it stays readable at a glance. */
const OFFSTAGE_LIMIT = 6;

export interface TonightsTableProps {
  campaign: Campaign;
  /** Entity-link navigation, same signature as every editor's `onNavigate`. */
  onNavigate: (entityType: string, entityId: string) => void;
  /** Handed the new session log id when the Session Prep Wizard finishes. */
  onGoLive: (sessionLogId: string) => void;
  /**
   * The near-zero-prep on-ramp (docs/design/unstructured-play.md): start a
   * freeform live session in the Session Runner with no wizard at all. Hidden when absent.
   */
  onQuickStart?: () => void;
  /** Opens the starter wizard again. Offered while the campaign is empty. Hidden when absent. */
  onDraftStarter?: () => void;
  /**
   * Routed straight through to the Session Prep Wizard's cold-open action.
   * Optional (default `false`, the real provider path) so a pre-existing
   * render call site with no mock-mode concept of its own still compiles —
   * same reasoning as `SessionPrepWizard`'s own `isMockMode`.
   */
  isMockMode?: boolean;
}

/** The shared look of every populated story panel on this screen. */
const PANEL = 'surface-card rounded-xl p-4 md:p-5 space-y-3';
/** Panel headings: small letter-spaced caps with a quiet icon. */
const PANEL_HEADING = 'flex items-center gap-2 text-[11px] font-semibold text-amber-300/90 uppercase tracking-[0.18em]';
/** A clickable row inside a panel. */
const ROW = 'w-full text-left px-3 py-2.5 rounded-lg border border-transparent bg-white/[0.025] hover:bg-white/[0.06] hover:border-white/[0.06] transition-colors';

/** A starred running-log entry (P4's "engraved moment"), tied back to its session. */
interface EngravedMoment {
  sessionId: string;
  sessionTitle: string;
  entryId: string;
  content: string;
}

/**
 * Every starred `SessionLogEntry` (`isImportant`) across every played session
 * — zero new schema — oldest first: sessions in `getPlayedSessionsInOrder`'s
 * order (by `sessionDate`, ties broken by array position), entries within one
 * session kept in the order they were logged rather than by timestamp — that
 * IS the order they happened, and a timestamp can be missing or wrong on an
 * old save. An unstarred entry, or a starred entry with no words in it, never
 * becomes a moment.
 *
 * Deliberately re-walked here rather than shared with
 * `services/ai/dmCoach.ts`'s cold-open walker (which caps at the five most
 * recent, newest first, for the prompt). Both derive from
 * `getPlayedSessionsInOrder`, but use different order and filtering rules.
 */
function deriveEngravedMoments(campaign: Campaign): EngravedMoment[] {
  const moments: EngravedMoment[] = [];
  for (const session of getPlayedSessionsInOrder(campaign)) {
    for (const note of session.structuredNotes ?? []) {
      if (note.isImportant && (note.content ?? '').trim()) {
        moments.push({
          sessionId: session.id,
          sessionTitle: session.title,
          entryId: note.id,
          content: note.content,
        });
      }
    }
  }
  return moments;
}

function OffstagePanel({ offstage, onNavigate }: {
  offstage: NpcLastAppearance[];
  onNavigate: TonightsTableProps['onNavigate'];
}) {
  const npcAccent = ENTITY_TYPE_CONFIG.npc.color;
  return (
    <section role="region" aria-labelledby="tt-offstage" className={PANEL}>
      <h2 id="tt-offstage" className={PANEL_HEADING}>
        <Icons.NPCs className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
        Who's been offstage
      </h2>
      <p className="mb-2 text-xs text-slate-400">Last seen uses logged entrances and confirmed appearances. Older sessions may have only a plan.</p>
      <ul className="space-y-1.5">
        {offstage.map((appearance) => (
          <li key={appearance.npcId}>
            <button
              onClick={() => onNavigate('npc', appearance.npcId)}
              className={ROW}
            >
              <span className={`block font-serif font-semibold text-${npcAccent}-300`}>{appearance.npcName}</span>
              <span className="block text-xs text-slate-500">{formatLastSeenLabel(appearance)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface HeaderActionsProps {
  /** Set while a session is live: the way back to it is the only action. */
  onContinue?: () => void;
  /** A prepared session is on the page, and its Run button is the gilded one. */
  hasPlanned: boolean;
  onQuickStart?: () => void;
  onPrep: () => void;
}

/** The ways into a session: back to the live one, straight in with no prep, or through the prep wizard. */
function HeaderActions({ onContinue, hasPlanned, onQuickStart, onPrep }: HeaderActionsProps) {
  if (onContinue) {
    return (
      <Button onClick={onContinue}>
        <Icons.Play className="w-4 h-4 mr-2" aria-hidden="true" />
        Continue Session
      </Button>
    );
  }
  return (
    <>
      {onQuickStart && (
        <Button variant="secondary" onClick={onQuickStart} title="No prep tonight? Open a freeform session and run it live.">
          <Icons.Live className="w-4 h-4 mr-2" aria-hidden="true" />
          {hasPlanned ? 'Start without prep' : 'Start a live session'}
        </Button>
      )}
      <Button variant={hasPlanned ? 'secondary' : 'primary'} onClick={onPrep}>
        <Icons.Sparkles className="w-4 h-4 mr-2" aria-hidden="true" />
        {hasPlanned ? 'Prep another session' : "Prep tonight's session"}
      </Button>
    </>
  );
}

/** The starter wizard again, for a campaign with nobody, nowhere and nothing planned. */
function DraftStarterOffer({ campaign, onDraftStarter }: Pick<TonightsTableProps, 'campaign' | 'onDraftStarter'>) {
  const isEmpty = campaign.npcs.length + campaign.locations.length + campaign.adventures.length === 0;
  if (!onDraftStarter || !isEmpty) return null;
  return (
    <Button variant="secondary" size="sm" onClick={onDraftStarter}>
      Draft a starting cast
    </Button>
  );
}

/** One invitation in place of the story signals that have nothing to show yet. */
function StoryInvitation({ campaign, isSessionLive, onDraftStarter, onPrep, onQuickStart }: {
  campaign: Campaign;
  isSessionLive: boolean;
  onDraftStarter?: () => void;
  onPrep: () => void;
  onQuickStart?: () => void;
}) {
  return (
    <section aria-labelledby="tt-first-material" className="surface-card rounded-xl p-4 md:p-5 lg:col-span-2">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 id="tt-first-material" className="font-serif text-lg font-semibold text-slate-100">Give the story another thread to follow</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-300">
            Create a face in NPCs, a plot in Plots &amp; Arcs, or a clue in Leads &amp; Lore. Party &amp; Characters holds the heroes; starred moments appear here as you play.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 sm:flex-shrink-0">
          <DraftStarterOffer campaign={campaign} onDraftStarter={onDraftStarter} />
          {!isSessionLive && <Button variant="ghost" size="sm" onClick={onPrep}>Shape tonight's session</Button>}
          {!isSessionLive && onQuickStart && <Button variant="ghost" size="sm" onClick={onQuickStart}>Start live</Button>}
        </div>
      </div>
    </section>
  );
}

/** Tonight's Table: what matters tonight, read from what the GM has already written. */
export const TonightsTable: React.FC<TonightsTableProps> = ({ campaign, onNavigate, onGoLive, onQuickStart, onDraftStarter, isMockMode = false }) => {
  // The wizard is open while this is set, on a planned session when it names one.
  const [prep, setPrep] = useState<{ draftId?: string } | null>(null);

  const plotsInPlay = useMemo(() => derivePlotThreadAges(campaign), [campaign]);
  const spotlight = useMemo(() => derivePcSpotlight(campaign), [campaign]);
  const offstage = useMemo(
    () => deriveNpcLastAppearances(campaign).slice(0, OFFSTAGE_LIMIT),
    [campaign]
  );
  const loadedGuns = useMemo(() => deriveLoadedGuns(campaign), [campaign]);
  const moments = useMemo(() => deriveEngravedMoments(campaign), [campaign]);
  const hasStorySignals = plotsInPlay.length > 0 || offstage.length > 0 || spotlight.length > 0 || loadedGuns.length > 0 || moments.length > 0;

  const liveSession = findLiveSession(campaign);
  const isSessionLive = !!liveSession;
  const planned = isSessionLive ? [] : preparedSessions(campaign);
  const slipped = planned.length > 0 && planSlipped(planned[0], lastPlayedDay(campaign.sessionLogs));

  const plotAccent = ENTITY_TYPE_CONFIG.plot.color;
  const sessionLogAccent = ENTITY_TYPE_CONFIG['session-log'].color;
  const pcAccent = ENTITY_TYPE_CONFIG['player-character'].color;

  const handleWizardComplete = (sessionLogId: string) => {
    setPrep(null);
    onGoLive(sessionLogId);
  };

  return (
    <div className="p-6 md:p-10 h-full overflow-y-auto custom-scrollbar space-y-8 animate-fade-in max-w-[1400px] mx-auto">
      {/* One gilded action on this surface: back to the live session, run the prepared one, or prep tonight's. */}
      <div className="space-y-5">
        <PageHeader
          eyebrow={
            campaign.tableRun?.scheduleLabel
              ? `${campaign.title} · ${campaign.tableRun.scheduleLabel}`
              : campaign.title
          }
          icon="Tonight"
          title="Tonight's Table"
          description="Everything the table is waiting on, gathered in one place."
          actions={
            <HeaderActions
              onContinue={liveSession && (() => onGoLive(liveSession.id))}
              hasPlanned={planned.length > 0 && !slipped}
              onQuickStart={onQuickStart}
              onPrep={() => setPrep({})}
            />
          }
        />

        <ReadyToRun sessions={planned} slipped={slipped} onRun={onGoLive} onKeepPrepping={(draftId) => setPrep({ draftId })} />
      </div>

      <div className="space-y-5">
        {/* The recap and opening stay first and read like story, not another dashboard card. */}
        <PreviouslyOn campaign={campaign} onNavigate={onNavigate} />

        {/* Populated signals lead; missing categories are gathered into one invitation below. */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 md:gap-5">
          {plotsInPlay.length > 0 && <section role="region" aria-labelledby="tt-plots-in-play" className={PANEL}>
            <h2 id="tt-plots-in-play" className={PANEL_HEADING}>
              <Icons.Plot className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              Plots in play
            </h2>
            <ul className="space-y-1.5">
              {plotsInPlay.map((thread) => {
                // Pressure (unstructured play): the plot's countdown and its
                // own move when the party looks away, read straight off the plot.
                const plot = (campaign.plots ?? []).find((p) => p.id === thread.plotId);
                const clock = normalizePlotClock(plot?.clock);
                const ifIgnored = plot?.ifIgnored?.trim();
                return (
                  <li key={thread.plotId}>
                    <button
                      onClick={() => onNavigate('plot', thread.plotId)}
                      className={ROW}
                    >
                      <span className={`block font-serif font-semibold text-${plotAccent}-400`}>{thread.plotTitle}</span>
                      <span className="block text-xs text-slate-500">{formatThreadAgeLabel(thread)}</span>
                      {clock && (
                        <span className="flex items-center gap-1.5 mt-1">
                          <ClockPips clock={clock} label={thread.plotTitle} />
                          <span className="text-[10px] text-slate-500 font-mono">{clock.filled}/{clock.segments}</span>
                          {clock.filled >= clock.segments && (
                            <span className="text-[10px] font-semibold text-yellow-300 uppercase tracking-wider">Time's up</span>
                          )}
                        </span>
                      )}
                      {ifIgnored && (
                        <span className="block text-xs text-slate-500 italic mt-0.5 truncate">If ignored: {ifIgnored}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>}

          {offstage.length > 0 && <OffstagePanel offstage={offstage} onNavigate={onNavigate} />}

          {spotlight.length > 0 && <section role="region" aria-labelledby="tt-spotlight" className={PANEL}>
            <h2 id="tt-spotlight" className={PANEL_HEADING}>
              <Icons.PlayerCharacters className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              Spotlight
            </h2>
            <ul className="space-y-1.5">
              {spotlight.map((entry) => (
                <li key={entry.pcId}>
                  <button
                    onClick={() => onNavigate('player-character', entry.pcId)}
                    className={ROW}
                  >
                    <span className={`block font-serif font-semibold text-${pcAccent}-300`}>
                      {entry.pcName}
                      {entry.playerName && <span className="text-xs text-slate-500 font-normal"> · {entry.playerName}</span>}
                    </span>
                    <span className="block text-xs text-slate-500">{formatSpotlightLabel(entry)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>}

          {loadedGuns.length > 0 && <section role="region" aria-labelledby="tt-loaded-guns" className={PANEL}>
            <h2 id="tt-loaded-guns" className={PANEL_HEADING}>
              <Icons.Target className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              Loaded guns
            </h2>
            <ul className="space-y-2">
              {loadedGuns.map((gun) => {
                const names = gun.triggeringEntities.map(entity => entity.name).filter(Boolean);
                return (
                  <li key={gun.secretId} className="px-3 py-2.5 rounded-lg bg-white/[0.025] border border-white/[0.04]">
                    <p className="font-serif font-semibold text-slate-100">{gun.secretTitle}</p>
                    {names.length > 0 && <p className="text-xs text-slate-500">Points at {names.join(', ')}</p>}
                  </li>
                );
              })}
            </ul>
          </section>}


          {!hasStorySignals && (
            <StoryInvitation
              campaign={campaign}
              isSessionLive={isSessionLive}
              onDraftStarter={onDraftStarter}
              onPrep={() => setPrep({})}
              onQuickStart={onQuickStart}
            />
          )}
        </div>

        {/* Moments — the campaign's emotional spine: every star, oldest first, uncapped. */}
        {moments.length > 0 && <section role="region" aria-labelledby="tt-moments" className={PANEL}>
          <h2 id="tt-moments" className={PANEL_HEADING}>
            <Icons.Star className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            Moments
          </h2>
          <ul className="space-y-1.5">
            {moments.map((moment) => (
              <li key={`${moment.sessionId}-${moment.entryId}`}>
                <button
                  onClick={() => onNavigate('session-log', moment.sessionId)}
                  className={ROW}
                >
                  <span className={`block text-xs font-semibold uppercase tracking-wide text-${sessionLogAccent}-400`}>
                    {moment.sessionTitle}
                  </span>
                  <span className="mt-0.5 block font-serif text-[15px] leading-relaxed text-slate-100">{moment.content}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>}
      </div>

      {prep && (
        <Suspense fallback={null}>
          <SessionPrepWizard
            key={prep.draftId ?? 'new'}
            campaign={campaign}
            draftSessionId={prep.draftId}
            onComplete={handleWizardComplete}
            onClose={() => setPrep(null)}
            isMockMode={isMockMode}
          />
        </Suspense>
      )}
    </div>
  );
};
