
// components/dialogs/ContinuityChecker.tsx
// Modal dialog that displays continuity issues for the active campaign.

import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { Campaign } from '@/types/index';
import { checkContinuity, issueKey } from '@/services/continuityChecker';
import type { ContinuityIssue, IssueSeverity } from '@/services/continuityChecker';
import { Icons } from '@/components/common/Icons';
import { EntityLink } from '@/components/common/EntityLink';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { nameOfRecord } from '@/utils/recordLabels';
import { twMerge } from 'tailwind-merge';
import { DialogShell } from '@/components/common/DialogShell';
import { DialogPanel, DialogHeader, DialogBody, DialogFooter } from '@/components/common/DialogFrame';
import { Button } from '@/components/common/Button';
import { hiddenIssues, saveHiddenIssues } from '@/utils/continuityHidden';

// ─── Props ────────────────────────────────────────────────────────────────────

interface ContinuityCheckerProps {
  campaign: Campaign;
  onNavigate?: (entityType: string, entityId: string) => void;
  onClose: () => void;
}

// ─── Severity helpers ─────────────────────────────────────────────────────────

const SEVERITY_ORDER: Record<IssueSeverity, number> = { error: 0, warning: 1, info: 2 };

const SEVERITY_LABEL: Record<IssueSeverity, string> = {
  error: 'Error',
  warning: 'Warning',
  info: 'Info',
};

// Calm tints: the issue's severity is read from its icon and badge, not from a
// saturated slab. Info is neutral ink — sky is the item accent, not a mood.
const SEVERITY_ICON_CLASS: Record<IssueSeverity, string> = {
  error: 'text-red-300',
  warning: 'text-amber-300',
  info: 'text-slate-400',
};

const SEVERITY_CARD_CLASS: Record<IssueSeverity, string> = {
  error: 'border-red-400/25 bg-red-500/[0.06]',
  warning: 'border-amber-300/20 bg-amber-400/[0.04]',
  info: 'border-white/[0.07] bg-white/[0.025]',
};

const SEVERITY_BADGE_CLASS: Record<IssueSeverity, string> = {
  error: 'bg-red-500/10 text-red-200 ring-1 ring-inset ring-red-400/30',
  warning: 'bg-amber-400/10 text-amber-200 ring-1 ring-inset ring-amber-400/25',
  info: 'bg-white/[0.06] text-slate-300 ring-1 ring-inset ring-white/10',
};

function SeverityIcon({ severity, className }: { severity: IssueSeverity; className?: string }) {
  const base = twMerge('w-4 h-4 flex-shrink-0', SEVERITY_ICON_CLASS[severity], className);
  if (severity === 'error') return <Icons.AlertCircle className={base} />;
  if (severity === 'warning') return <Icons.AlertTriangle className={base} />;
  return <Icons.Help className={base} />;
}

// ─── Filter tabs ──────────────────────────────────────────────────────────────

type FilterTab = 'all' | IssueSeverity;

const TABS: { id: FilterTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'error', label: 'Errors' },
  { id: 'warning', label: 'Warnings' },
  { id: 'info', label: 'Info' },
];

// ─── Entity names ─────────────────────────────────────────────────────────────

/** What to call an entity whose id no longer resolves ("Unknown NPC"). */
const ENTITY_TYPE_NOUN: Record<string, string> = {
  npc: 'NPC',
  location: 'location',
  faction: 'faction',
  item: 'item',
  adventure: 'adventure',
  scene: 'scene',
  article: 'article',
  plot: 'plot',
  note: 'note',
  'player-character': 'player character',
  playerCharacter: 'player character',
  secret: 'lead',
  'session-log': 'session log',
  sessionLog: 'session log',
};

/** Two kinds an issue spells in camel case, as a link and the page spell them. */
const LINK_TYPE: Record<string, QuickCardEntityType> = {
  playerCharacter: 'player-character',
  sessionLog: 'session-log',
};

/**
 * The display name of an entity referenced by an issue, read from the campaign
 * itself — an issue carries only ids, and a raw id (a UUID in a real campaign)
 * means nothing to a GM. Falls back to "Unknown <type>" for an id that no
 * longer resolves.
 */
function resolveContinuityEntityName(campaign: Campaign, type: string, id: string): string {
  return nameOfRecord(campaign, LINK_TYPE[type] ?? type, id)?.trim() || `Unknown ${ENTITY_TYPE_NOUN[type] ?? 'entity'}`;
}

// ─── Issue card ───────────────────────────────────────────────────────────────

interface IssueCardProps {
  issue: ContinuityIssue;
  campaign: Campaign;
  /** The GM hid it, and it shows because they asked to see what they hid. */
  isHidden: boolean;
  onHide: (issue: ContinuityIssue) => void;
  onPutBack: (issue: ContinuityIssue) => void;
  onNavigate?: (entityType: string, entityId: string) => void;
}

/** Hands the keyboard to the finding beside one that is about to leave, or to the dialog after the last. */
function focusBeside(button: HTMLElement): void {
  const card = button.closest('article');
  const next = card?.nextElementSibling ?? card?.previousElementSibling ?? button.closest('[role="dialog"]');
  (next as HTMLElement | null)?.focus();
}

const IssueCard: React.FC<IssueCardProps> = ({ issue, campaign, isHidden, onHide, onPutBack, onNavigate }) => {
  // Build entity link pairs, deduplicating by ID
  const uniqueEntities: Array<{ id: string; type: string }> = [];
  issue.entityIds.forEach((id, idx) => {
    if (!uniqueEntities.some(e => e.id === id)) {
      uniqueEntities.push({ id, type: issue.entityTypes[idx] });
    }
  });

  // Each link is labelled with the entity's name from the campaign (never its
  // raw id) — see resolveContinuityEntityName above.

  return (
    <article
      tabIndex={-1}
      className={twMerge(
        'rounded-xl border p-3.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 sm:p-4',
        SEVERITY_CARD_CLASS[issue.severity], isHidden && 'border-dashed',
      )}
    >
      <div className={twMerge('flex items-start justify-between gap-3', isHidden && 'max-sm:flex-col')}>
        {/* Left: icon + title */}
        <div className="flex min-w-0 items-start gap-2.5">
          <SeverityIcon severity={issue.severity} className="mt-0.5" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold leading-snug text-slate-100">
                {issue.title}
              </h3>
              <span className={twMerge('rounded-full px-2 py-0.5 text-[11px] font-semibold', SEVERITY_BADGE_CLASS[issue.severity])}>
                {SEVERITY_LABEL[issue.severity]}
              </span>
            </div>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">{issue.description}</p>

            {/* The entities involved, by name */}
            {uniqueEntities.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                {uniqueEntities.map(({ id, type }) => {
                  const label = resolveContinuityEntityName(campaign, type, id);
                  return onNavigate ? (
                    <EntityLink
                      key={id}
                      entityType={LINK_TYPE[type] ?? type as QuickCardEntityType}
                      entityId={id}
                      label={label}
                      onNavigate={onNavigate}
                      className="text-xs"
                    />
                  ) : (
                    <span key={id} className="font-serif text-xs text-slate-200">{label}</span>
                  );
                })}
              </div>
            )}

            {/* Suggested fix */}
            {issue.suggestedFix && (
              <p className="mt-2 text-xs italic leading-relaxed text-slate-400">{issue.suggestedFix}</p>
            )}
          </div>
        </div>

        {isHidden ? (
          <Button variant="ghost" size="sm" type="button" onClick={() => onPutBack(issue)} className="flex-shrink-0 sm:-mr-1 sm:-mt-1">
            Put it back on the list
          </Button>
        ) : (
          <Button
            variant="icon"
            type="button"
            onClick={(e) => { focusBeside(e.currentTarget); onHide(issue); }}
            className="-mr-1 -mt-1 flex-shrink-0 text-slate-400 hover:text-slate-100"
            aria-label="Hide this"
            title="Hide this"
          >
            <Icons.X className="h-4 w-4" />
          </Button>
        )}
      </div>
    </article>
  );
};

// ─── What the check found, and what the GM hid ────────────────────────────────

/** Checks the campaign once, when the dialog opens, and again when asked. What the GM hides is kept for next time. */
function useContinuityCheck(campaign: Campaign) {
  const [issues, setIssues] = useState<ContinuityIssue[]>([]);
  const [hidden, setHidden] = useState(() => hiddenIssues(campaign.id));
  const [isRunning, setIsRunning] = useState(true);
  const runTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Run the checker. We defer via setTimeout so the spinner renders first.
  const runCheck = useCallback(() => {
    if (runTimerRef.current) clearTimeout(runTimerRef.current);
    setIsRunning(true);
    runTimerRef.current = setTimeout(() => {
      const result = checkContinuity(campaign);
      result.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
      setIssues(result);
      // A problem that is gone is forgotten, so it is listed should it ever come back.
      const found = new Set(result.map(issueKey));
      setHidden(prev => new Set([...prev].filter(key => found.has(key))));
      setIsRunning(false);
    }, 50);
  }, [campaign]);

  useEffect(() => {
    runCheck();
    return () => {
      if (runTimerRef.current) clearTimeout(runTimerRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only run on mount; re-check is manual via runCheck()

  useEffect(() => saveHiddenIssues(campaign.id, hidden), [campaign.id, hidden]);

  const hide = useCallback((issue: ContinuityIssue) => setHidden(prev => new Set([...prev, issueKey(issue)])), []);
  const putBack = useCallback((issue: ContinuityIssue) => {
    setHidden(prev => new Set([...prev].filter(key => key !== issueKey(issue))));
  }, []);

  return { issues, hidden, isRunning, runCheck, hide, putBack };
}

/** In place of the list when it shows nothing. The green mark is only for a tab with nothing hidden in it. */
const NothingListed: React.FC<{ found: number; hiddenHere: number; isWholeList: boolean }> = ({ found, hiddenHere, isWholeList }) => {
  if (hiddenHere > 0) {
    return (
      <p className="py-12 text-center font-serif text-base font-semibold text-slate-100">
        {`Nothing new${isWholeList ? '' : ' in this category'}. ${hiddenHere} hidden.`}
      </p>
    );
  }
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-400/10 ring-1 ring-inset ring-emerald-400/30" aria-hidden="true">
        <Icons.CheckCircle className="h-6 w-6 text-emerald-300" />
      </span>
      <p className="font-serif text-base font-semibold text-slate-100">
        {found === 0 ? 'No issues found! Your campaign is consistent.' : 'No issues in this category.'}
      </p>
      {found === 0 && (
        <p className="text-sm italic text-slate-400">All entity references, hierarchies, and relationships look good.</p>
      )}
    </div>
  );
};

/** How many findings are hidden, and the button that lists them. */
const HiddenCount: React.FC<{ count: number; shown: boolean; onToggle: () => void }> = ({ count, shown, onToggle }) => (
  <div className="flex items-center gap-1 text-xs tabular-nums text-slate-400">
    {count > 0 && (
      <>
        {count} hidden
        <Button variant="ghost" size="sm" type="button" aria-expanded={shown} onClick={onToggle}>
          {shown ? 'Hide them again' : 'Show them'}
        </Button>
      </>
    )}
  </div>
);

/** The findings still listed, by how serious they are. "All clear" is only for a check that found nothing at all. */
const Counts: React.FC<{ of: Record<FilterTab, number>; isClear: boolean }> = ({ of: { error, warning, info }, isClear }) => (
  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs" aria-live="polite">
    {error > 0 && (
      <span className="rounded-full bg-red-500/10 px-2 py-0.5 tabular-nums text-red-200 ring-1 ring-inset ring-red-400/30">
        {error} {error === 1 ? 'error' : 'errors'}
      </span>
    )}
    {warning > 0 && (
      <span className="rounded-full bg-amber-400/10 px-2 py-0.5 tabular-nums text-amber-200 ring-1 ring-inset ring-amber-400/25">
        {warning} {warning === 1 ? 'warning' : 'warnings'}
      </span>
    )}
    {info > 0 && (
      <span className="rounded-full bg-white/[0.06] px-2 py-0.5 tabular-nums text-slate-300 ring-1 ring-inset ring-white/10">
        {info} info
      </span>
    )}
    {isClear && (
      <span className="rounded-full bg-emerald-400/10 px-2 py-0.5 text-emerald-300 ring-1 ring-inset ring-emerald-400/25">
        All clear
      </span>
    )}
  </div>
);

// ─── Main component ───────────────────────────────────────────────────────────

/** The continuity findings of a campaign, by how serious they are. */
export const ContinuityChecker: React.FC<ContinuityCheckerProps> = ({
  campaign,
  onNavigate,
  onClose,
}) => {
  const { issues, hidden, isRunning, runCheck, hide, putBack } = useContinuityCheck(campaign);
  const [showHidden, setShowHidden] = useState(false);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');

  const inTab = (issue: ContinuityIssue) => activeTab === 'all' || issue.severity === activeTab;
  const liveIssues = issues.filter(i => !hidden.has(issueKey(i)));
  const putAway = issues.filter(i => hidden.has(issueKey(i)));
  const hiddenInTab = putAway.filter(inTab);
  const shownIssues = [...liveIssues.filter(inTab), ...(showHidden ? hiddenInTab : [])];
  const errorCount = liveIssues.filter(i => i.severity === 'error').length;
  const warningCount = liveIssues.filter(i => i.severity === 'warning').length;
  const infoCount = liveIssues.filter(i => i.severity === 'info').length;

  const tabCount: Record<FilterTab, number> = {
    all: liveIssues.length,
    error: errorCount,
    warning: warningCount,
    info: infoCount,
  };

  return (
    <DialogShell isOpen={true} onClose={onClose} ariaLabel="Continuity Check">
      <DialogPanel size="lg">
        <DialogHeader
          icon="Continuity"
          eyebrow="Campaign health"
          title="Continuity Check"
          onClose={onClose}
          closeLabel="Close continuity checker"
          actions={
            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={runCheck}
              disabled={isRunning}
              className="min-h-10 px-2.5 text-xs text-slate-300 hover:text-amber-200 md:min-h-0"
              aria-label="Re-run continuity check"
              title="Re-check for issues"
            >
              <Icons.RefreshCw className={twMerge('h-3.5 w-3.5 sm:mr-1.5', isRunning && 'animate-spin')} aria-hidden="true" />
              <span className="hidden sm:inline">Re-check</span>
            </Button>
          }
        >
          {!isRunning && <Counts of={tabCount} isClear={issues.length === 0} />}

          {/* Filter tabs — a segmented control */}
          <div className="mt-3 flex w-full max-w-full gap-1 overflow-x-auto rounded-xl border border-white/[0.07] bg-slate-950/50 p-1 [scrollbar-width:none] sm:w-fit [&::-webkit-scrollbar]:hidden">
            {TABS.map(tab => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-pressed={isActive}
                  className={twMerge(
                    'inline-flex min-h-9 flex-1 flex-shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors sm:flex-none',
                    'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70',
                    isActive ? 'bg-white/[0.08] text-slate-50 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                  )}
                >
                  {tab.label}
                  {!isRunning && tabCount[tab.id] > 0 && (
                    <span className={twMerge(
                      'rounded-full px-1.5 text-xs tabular-nums',
                      tab.id === 'error' ? 'bg-red-500/10 text-red-200'
                      : tab.id === 'warning' ? 'bg-amber-400/10 text-amber-200'
                      : 'bg-white/[0.08] text-slate-300'
                    )}>
                      {tabCount[tab.id]}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </DialogHeader>

        {/* Issue list */}
        <DialogBody className="space-y-3">
          {isRunning && (
            <div className="flex items-center justify-center gap-3 py-12 text-slate-300" role="status">
              <Icons.Continuity className="h-5 w-5 animate-ember text-amber-300" aria-hidden="true" />
              <span className="text-sm">Analysing campaign…</span>
            </div>
          )}

          {!isRunning && shownIssues.length === 0 && (
            <NothingListed found={issues.length} hiddenHere={hiddenInTab.length} isWholeList={activeTab === 'all'} />
          )}

          {!isRunning && shownIssues.map(issue => (
            <IssueCard
              key={issue.id}
              issue={issue}
              campaign={campaign}
              isHidden={hidden.has(issueKey(issue))}
              onHide={hide}
              onPutBack={putBack}
              onNavigate={onNavigate}
            />
          ))}
        </DialogBody>

        {/* Footer */}
        <DialogFooter className="justify-between">
          <HiddenCount count={putAway.length} shown={showHidden} onToggle={() => setShowHidden(was => !was)} />
          <Button
            variant="secondary"
            type="button"
            onClick={onClose}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogPanel>
    </DialogShell>
  );
};
