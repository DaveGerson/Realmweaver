
import React, { useState, useMemo, Suspense } from 'react';
import type { Campaign, SessionLog } from '../../types/index';
import { useEntitySearch } from '@/hooks/useEntitySearch';
import { Icons } from '../common/Icons';
import { PageHeader } from '../common/PageHeader';
import { inputBaseClasses } from '../common/Textarea';
import { Button } from '../common/Button';
import { createDefaultSession } from '../../utils/entityUtils';
import { findLiveSession, preparedSessions } from '../../utils/preparedSessions';
import { plannedDateWords, sessionDateWords } from '../../utils/sessionDates';
import { prepNotesPreview } from '../../utils/strongStartFormat';
// Lazy-loaded — only bundled when the prep wizard is opened
const SessionPrepWizard = React.lazy(() => import('../dialogs/SessionPrepWizard').then(m => ({ default: m.SessionPrepWizard })));
import { useRovingTabIndex } from '../../hooks/useRovingTabIndex';
import { useIncrementalList } from '../../hooks/useIncrementalList';
import { IncrementalListFooter } from '../common/IncrementalListFooter';
import { buildEpisodeLookup, SessionLogStatusRow } from './SessionLogEpisodeBadges';

/** Parses a sessionDate defensively — a corrupted/empty stored value must not produce NaN and scramble sort order. */
function safeSessionTime(sessionDate: string): number {
  const t = new Date(sessionDate).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/** Returns a Tailwind color class for a completeness dot given a percentage 0-100. */
function completenessColor(pct: number): string {
  if (pct >= 67) return 'bg-green-500';
  if (pct >= 33) return 'bg-amber-500';
  return 'bg-red-500';
}

/** Key fields for SessionLog completeness: title, prepNotes, recap, beats (>0). */
function sessionCompleteness(s: { title?: string; prepNotes?: string; recap?: string; beats?: any[] }): number {
  const checks = [!!(s.title?.trim()), !!(s.prepNotes?.trim()), !!(s.recap?.trim()), (s.beats?.length ?? 0) > 0];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

interface SessionLogDashboardProps {
  campaign: Campaign;
  sessionLogs: SessionLog[];
  onSessionLogCreated: (data: Omit<SessionLog, 'id'>) => void;
  onSelectSessionLog: (id: string) => void;
  onGoLive: (sessionLogId: string) => void;
  /** Start a freeform session now, no wizard (unstructured play). Hidden when absent. */
  onQuickStart?: () => void;
  isMockMode: boolean;
}

function PrepNotesLine({ prepNotes, empty, className }: { prepNotes: string; empty: string; className: string }) {
  return <p className={className}>{prepNotesPreview(prepNotes) || empty}</p>;
}

interface SessionCardProps {
  session: SessionLog;
  adventures: Campaign['adventures'];
  episode: ReturnType<ReturnType<typeof buildEpisodeLookup>['get']>;
  onSelect: (id: string) => void;
  roving: ReturnType<ReturnType<typeof useRovingTabIndex>['getRovingProps']>;
}

/** How much of a session is written up, as the dot in its card's corner. */
function CompletenessDot({ session }: { session: SessionLog }) {
  const pct = sessionCompleteness(session);
  return <span className={`absolute right-2 top-2 h-1.5 w-1.5 rounded-full ${completenessColor(pct)}`} title={`${pct}% complete`} />;
}

/** A session still to be played. */
function PlannedCard({ session, adventures, episode, onSelect, roving }: SessionCardProps) {
  const day = plannedDateWords(session);
  return (
    <button
      onClick={() => onSelect(session.id)}
      className="card-parchment group relative w-full space-y-2 rounded-xl border border-white/[0.07] border-l-2 border-l-rose-400/80 p-4 text-left shadow-card transition-all hover:-translate-y-0.5 hover:border-white/[0.12] hover:border-l-rose-300"
      {...roving}
    >
      <CompletenessDot session={session} />
      <div className="flex items-start justify-between gap-2 pr-4">
        <span className="font-serif text-[15px] font-medium leading-snug text-rose-100 transition-colors group-hover:text-rose-50">{session.title}</span>
        {day && <span className="flex-shrink-0 rounded-full bg-white/[0.05] px-2 py-0.5 text-xs tabular-nums text-slate-400 ring-1 ring-inset ring-white/[0.08]">{day}</span>}
      </div>
      <PrepNotesLine prepNotes={session.prepNotes} empty="No prep notes yet." className="line-clamp-1 text-xs text-slate-400" />
      <SessionLogStatusRow session={session} adventures={adventures} episode={episode} kind="planned" />
    </button>
  );
}

/** A session already played. */
function PastCard({ session, adventures, episode, onSelect, roving }: SessionCardProps) {
  const day = sessionDateWords(session.sessionDate);
  return (
    <button
      onClick={() => onSelect(session.id)}
      className="relative w-full space-y-2 rounded-xl border border-white/[0.06] border-l-2 border-l-rose-400/50 bg-slate-900/40 p-4 text-left transition-all hover:border-white/[0.12] hover:border-l-rose-300 hover:bg-slate-900/70"
      {...roving}
    >
      <CompletenessDot session={session} />
      <div className="flex items-start justify-between gap-2 pr-4">
        <span className="font-serif text-[15px] leading-snug text-slate-200">{session.title}</span>
        {day && <span className="flex-shrink-0 text-xs tabular-nums text-slate-500">{day}</span>}
      </div>
      {session.recap ? (
        <p className="line-clamp-2 font-serif text-[13px] italic leading-relaxed text-slate-400">“{session.recap}”</p>
      ) : (
        <p className="text-xs italic text-slate-500">No recap recorded.</p>
      )}
      <SessionLogStatusRow session={session} adventures={adventures} episode={episode} kind="completed" />
    </button>
  );
}

/** The Session Timeline: the live session, what is planned and what was played. */
export const SessionLogDashboard: React.FC<SessionLogDashboardProps> = ({
  campaign,
  sessionLogs,
  onSessionLogCreated,
  onSelectSessionLog,
  onGoLive,
  onQuickStart,
  isMockMode,
}) => {
  const [isPrepWizardOpen, setIsPrepWizardOpen] = useState(false);

  // SessionLog uses `title` not `name`. Normalize for useEntitySearch.
  const normalizedLogs = useMemo(
    () => sessionLogs.map(s => ({ ...s, name: s.title })),
    [sessionLogs],
  );

  const { filteredEntities: filteredNormalized, searchTerm, setSearchTerm } = useEntitySearch(
    normalizedLogs,
    ['name', 'prepNotes', 'recap'],
  );

  const filteredSessionLogs = useMemo(() => {
    const ids = new Set(filteredNormalized.map(s => s.id));
    return sessionLogs.filter(s => ids.has(s.id));
  }, [filteredNormalized, sessionLogs]);

  // The live-session guard must reflect reality regardless of the search term —
  // only the rendered planned/past lists should use the filtered array.
  const activeSession = findLiveSession(campaign);
  const liveDay = sessionDateWords(activeSession?.sessionDate);
  const episodesById = useMemo(() => buildEpisodeLookup(sessionLogs), [sessionLogs]);
  // In the order Tonight's Table and the play dialog list them: the next one to play is first.
  const plannedSessions = preparedSessions(campaign).filter(s => s.status === 'planned' && filteredSessionLogs.some(({ id }) => id === s.id));
  const pastSessions = filteredSessionLogs.filter(s => s.status === 'completed').sort((a, b) => safeSessionTime(b.sessionDate) - safeSessionTime(a.sessionDate));

  // N4: each list renders a growing prefix above ~100 sessions (a long-running
  // campaign's chronicle); roving navigation grows the window as needed.
  const plannedWindow = useIncrementalList(plannedSessions, { resetKey: searchTerm });
  const pastWindow = useIncrementalList(pastSessions, { resetKey: searchTerm });
  const { getRovingProps: getPlannedRovingProps } = useRovingTabIndex({
    direction: 'vertical', columns: 1,
    itemCount: plannedSessions.length,
    onRequestIndex: plannedWindow.ensureIndexVisible,
  });
  const { getRovingProps: getPastRovingProps } = useRovingTabIndex({
    direction: 'vertical', columns: 1,
    itemCount: pastSessions.length,
    onRequestIndex: pastWindow.ensureIndexVisible,
  });

  const handleCreate = () => {
      const def = createDefaultSession();
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id, ...data } = def;
      onSessionLogCreated(data);
  };

  const handleWizardComplete = (sessionLogId: string) => {
      setIsPrepWizardOpen(false);
      onGoLive(sessionLogId);
  };

  // Section headings: small structural eyebrows, not an amber icon beside a bold serif line.
  const sectionHeadingClasses = 'mb-4 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400';

  return (
    <>
      <div className="custom-scrollbar h-full space-y-8 overflow-y-auto p-4 animate-fade-in sm:p-6 md:p-8">
        <PageHeader
            eyebrow="At the table"
            icon="SessionLog"
            title="Session Timeline"
            description="Plan future games, run your current session, and archive the past."
            actions={
              <>
                <div className="relative w-full sm:w-52">
                  <Icons.Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    placeholder="Search sessions..."
                    aria-label="Search sessions"
                    className={`${inputBaseClasses} w-full py-2 pl-9 pr-3 text-sm`}
                  />
                </div>
                <Button
                    onClick={() => setIsPrepWizardOpen(true)}
                    className="shadow-glow"
                    disabled={!!activeSession}
                    title={activeSession ? 'A session is already live' : 'Open the Session Prep Wizard'}
                >
                    <Icons.Play className="mr-2 h-4 w-4" /> Prepare Session
                </Button>
                {onQuickStart && (
                    <Button
                        onClick={onQuickStart}
                        variant="secondary"
                        disabled={!!activeSession}
                        title={activeSession ? 'A session is already live' : 'Skip the wizard — start a freeform session now'}
                    >
                        <Icons.Zap className="mr-2 h-4 w-4" /> Start Now
                    </Button>
                )}
                <Button onClick={handleCreate} variant="secondary">
                    <Icons.Plus className="mr-2 h-4 w-4" /> Quick Plan
                </Button>
              </>
            }
        />

        {/* 1. Active Session (Hero Card) */}
        {activeSession && (
            <section
                aria-label="Live session"
                className="flex flex-col gap-4 rounded-2xl border border-amber-300/30 bg-amber-400/[0.06] p-5 shadow-card sm:flex-row sm:items-start sm:justify-between sm:p-6"
            >
                <div className="min-w-0 flex-1">
                    <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-rose-400/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-rose-200 ring-1 ring-inset ring-rose-400/30">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-300" aria-hidden="true" />
                        Live Now
                    </span>
                    <h2 className="break-words font-display text-[1.75rem] font-semibold leading-tight text-slate-50">{activeSession.title}</h2>
              <PrepNotesLine prepNotes={activeSession.prepNotes} empty="No prep notes yet..." className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-slate-300" />
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-400">
                {liveDay && <span className="flex items-center gap-1.5 tabular-nums"><Icons.Calendar className="h-3.5 w-3.5" aria-hidden="true" /> {liveDay}</span>}
                        {activeSession.plannedSceneIds.length > 0 && <span className="flex items-center gap-1.5 tabular-nums"><Icons.Scenes className="h-3.5 w-3.5 text-blue-300" aria-hidden="true" /> {activeSession.plannedSceneIds.length} Scenes Planned</span>}
                    </div>
                </div>
                <Button size="lg" onClick={() => onSelectSessionLog(activeSession.id)} className="w-full flex-shrink-0 shadow-glow sm:w-auto">
                    <Icons.Play className="mr-2 h-5 w-5" /> Continue Session
                </Button>
            </section>
        )}

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            {/* 2. Upcoming Sessions */}
            <section aria-labelledby="sessions-upcoming-heading">
                <h3 id="sessions-upcoming-heading" className={sectionHeadingClasses}>
                    <Icons.Calendar className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" /> Upcoming & Planned
                    {plannedSessions.length > 0 && <span className="tabular-nums text-slate-500">{plannedSessions.length}</span>}
                </h3>
                <div className="space-y-3">
              {plannedWindow.visibleItems.map((session, index) => (
                <PlannedCard
                  key={session.id}
                  session={session}
                  adventures={campaign.adventures}
                  episode={episodesById.get(session.id)}
                  onSelect={onSelectSessionLog}
                  roving={getPlannedRovingProps(index)}
                />
              ))}
                    {plannedSessions.length === 0 && (
                        searchTerm ? (
                            <p className="py-2 text-sm italic text-slate-400">No planned sessions match "{searchTerm}".</p>
                        ) : (
                            <p className="py-2 text-sm italic text-slate-400">
                                Nothing on the calendar yet.{' '}
                                <button
                                    type="button"
                                    onClick={() => setIsPrepWizardOpen(true)}
                                    className="rounded font-medium not-italic text-amber-300 underline-offset-4 transition-colors hover:text-amber-200 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                                >
                                    Use the Prep Wizard to plan one
                                </button>
                            </p>
                        )
                    )}
                </div>
                <IncrementalListFooter
                    hasMore={plannedWindow.hasMore}
                    remaining={plannedWindow.remaining}
                    visibleCount={plannedWindow.visibleCount}
                    totalCount={plannedWindow.totalCount}
                    showMore={plannedWindow.showMore}
                    sentinelRef={plannedWindow.sentinelRef}
                    noun="planned sessions"
                />
            </section>

            {/* 3. Past Sessions */}
            <section aria-labelledby="sessions-chronicle-heading">
                <h3 id="sessions-chronicle-heading" className={sectionHeadingClasses}>
                    <Icons.BookCopy className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" /> Session Chronicle
                    {pastSessions.length > 0 && <span className="tabular-nums text-slate-500">{pastSessions.length}</span>}
                </h3>
                <div className="space-y-3">
              {pastWindow.visibleItems.map((session, index) => (
                <PastCard
                  key={session.id}
                  session={session}
                  adventures={campaign.adventures}
                  episode={episodesById.get(session.id)}
                  onSelect={onSelectSessionLog}
                  roving={getPastRovingProps(index)}
                />
              ))}
                    {pastSessions.length === 0 && (
                        <p className="py-2 text-sm italic text-slate-400">
                            {searchTerm ? `No completed sessions match "${searchTerm}".` : 'Nothing played yet — every session you finish gathers here.'}
                        </p>
                    )}
                </div>
                <IncrementalListFooter
                    hasMore={pastWindow.hasMore}
                    remaining={pastWindow.remaining}
                    visibleCount={pastWindow.visibleCount}
                    totalCount={pastWindow.totalCount}
                    showMore={pastWindow.showMore}
                    sentinelRef={pastWindow.sentinelRef}
                    noun="past sessions"
                />
            </section>
        </div>
      </div>

      {/* Session Prep Wizard */}
      {isPrepWizardOpen && (
          <Suspense fallback={null}>
              <SessionPrepWizard
                  campaign={campaign}
                  onComplete={handleWizardComplete}
                  onClose={() => setIsPrepWizardOpen(false)}
                  isMockMode={isMockMode}
              />
          </Suspense>
      )}
    </>
  );
};
