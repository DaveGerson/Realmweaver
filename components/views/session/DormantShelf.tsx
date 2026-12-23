
import React, { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Campaign, Scene } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { twMerge } from 'tailwind-merge';
import { collectDormantCandidates, collectUnstagedPeople, DORMANT_KIND_ORDER } from '@/utils/dormantMaterial';
import type { DormantPiece, DormantKind } from '@/utils/dormantMaterial';
import { LIFE_BADGE } from '@/utils/npcLife';
import { generateCallbackComplication } from '@/services/aiService';
import { useAiRequest } from '@/hooks/useAiRequest';
import { requestErrorText } from '@/components/dialogs/requestErrorText';
import { sceneLine } from './GmIntrusionCard';
import { buildCampaignContext } from '@/services/contextBuilder';
import { TwistCard, TwistProblem, TwistWait, type Twist } from './TwistCard';

/**
 * §4.7 — Browse the Shelf (Monte Cook: "prep what excites you, discard
 * freely" — unused prep is inventory, not a failure). The Callback Machine's
 * own sampler in `QuickToolsPanel.tsx` is random; this is the same
 * inventory, made choosable. A disclosure — collapsed by default, so it
 * costs nothing to a DM who never opens it — listing every bucket
 * `collectDormantCandidates` already computes, each item spendable on its
 * own via the exact same `generateCallbackComplication` facade Callback
 * uses, bypassing the random sampler entirely. `utils/dormantMaterial.ts` is
 * read-only here — nothing in this file changes it. Its last group is the
 * people the GM wrote and no session has used, whom the sampler never draws.
 *
 * It keeps its own twist rather than sharing `QuickToolsPanel.tsx`'s
 * `complication`, so one from each can be on screen at once.
 * The card they show it on is the same one (`TwistCard.tsx`).
 */

/** The groups on the shelf: the dormant kinds, then the people no session has used. */
type ShelfGroupKey = DormantKind | 'unstaged';

const SHELF_GROUPS: readonly ShelfGroupKey[] = [...DORMANT_KIND_ORDER, 'unstaged'];

/** How many people not yet on stage show before "Show all". */
const UNSTAGED_SHOWN = 5;

const BUCKET_LABELS: Record<ShelfGroupKey, string> = {
  npc: 'Offstage cast',
  secret: 'Leads not yet learned',
  plot: 'Stalled threads',
  scene: 'Unused scenes',
  unstaged: 'Not yet on stage',
};

/** The piece last spent, and the complication it gave. */
interface Spent {
  piece: DormantPiece;
  group: ShelfGroupKey;
  /** Its place in its group. */
  at: number;
  twist: Twist;
}

/**
 * The dormant pieces by group. A spent piece can leave the shelf while its complication is on screen, as when a lead is
 * recorded as learned or someone walks on stage. Its row stays in its place until another piece is spent: the card
 * would otherwise jump away from under the press.
 */
function shelfRows(pools: Record<ShelfGroupKey, DormantPiece[]>, spent: Spent | null) {
  if (!spent || pools[spent.group].some(other => other.id === spent.piece.id)) return pools;
  const { piece, group, at } = spent;
  const others = pools[group];
  return { ...pools, [group]: [...others.slice(0, at), piece, ...others.slice(at)] };
}

export interface DormantShelfProps {
  campaign: Campaign;
  activeScene: Scene | null;
  activeSceneNpcs: { id: string; name: string }[];
  /** Everyone on stage right now (scene cast ∪ Stage cast): none of them is offered. */
  presentNpcIds?: string[];
  /** Unstructured play's derived stage line, when the runner supplies one. */
  stageSummary?: string;
  isMockMode: boolean;
}

interface ShelfRowProps {
  piece: DormantPiece;
  rowRef?: React.Ref<HTMLLIElement>;
  spendRef?: React.Ref<HTMLButtonElement>;
  isWaiting: boolean;
  onSpend: (piece: DormantPiece) => void;
  /** What spending it gave. */
  children: React.ReactNode;
}

/** One dormant piece at the column's full width, with Spend this under it. */
const ShelfRow: React.FC<ShelfRowProps> = ({ piece, rowRef, spendRef, isWaiting, onSpend, children }) => (
  <li
    ref={rowRef}
    tabIndex={-1}
    className="flex flex-col items-start gap-0.5 rounded-lg border border-white/[0.06] bg-white/[0.025] px-2.5 py-2 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400/70"
  >
    <p className="text-xs text-slate-100 font-medium leading-snug break-words">{piece.label}</p>
    <p className="text-[11px] leading-snug text-slate-400">{piece.reason}</p>
    {piece.life && <p className="text-[11px] font-medium leading-snug text-slate-200">{LIFE_BADGE[piece.life]}</p>}
    <Button
      ref={spendRef}
      variant="ghost"
      size="sm"
      onClick={() => onSpend(piece)}
      disabled={isWaiting}
      className="-ml-2 mt-0.5 h-8 text-xs text-slate-300 hover:text-amber-200"
      aria-label={`Spend this: ${piece.label}`}
    >
      <Icons.Zap className="w-3.5 h-3.5 mr-1 text-amber-300" aria-hidden="true" />
      Spend this
    </Button>
    {children}
  </li>
);

/** What each group holds for the scene open now. */
function useShelfPools(campaign: Campaign, activeSceneId: string | undefined, presentNpcIds: string[] | undefined) {
  return useMemo(
    () => ({
      ...collectDormantCandidates(campaign, activeSceneId, presentNpcIds),
      unstaged: collectUnstagedPeople(campaign, activeSceneId, presentNpcIds),
    }),
    [campaign, activeSceneId, presentNpcIds],
  );
}

interface ShelfGroupProps {
  label: string;
  pieces: DormantPiece[];
  /** How many show until the GM asks for the rest; all of them without it. */
  first?: number;
  /** The rows that always show: the one spent, and the one asked for. */
  isKept: (piece: DormantPiece) => boolean;
  children: (piece: DormantPiece) => React.ReactNode;
}

/** One group: its heading, its rows, and the way to the rest of a long one. */
const ShelfGroup: React.FC<ShelfGroupProps> = ({ label, pieces, first = Infinity, isKept, children }) => {
  const [showsAll, setShowsAll] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const shown = showsAll ? pieces : pieces.filter((piece, at) => at < first || isKept(piece));

  const showAll = () => {
    const revealed = pieces.findIndex(piece => !shown.includes(piece));
    // The button leaves with the press: the focus goes to the first row it revealed.
    flushSync(() => setShowsAll(true));
    (listRef.current?.children[revealed] as HTMLElement | undefined)?.focus();
  };

  return (
    <div>
      <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-[0.14em] mb-1.5">{label}</p>
      <ul ref={listRef} className="space-y-1">{shown.map(children)}</ul>
      {shown.length < pieces.length && (
        <Button variant="ghost" size="sm" onClick={showAll} className="mt-1 text-xs text-slate-300">
          Show all {pieces.length}
        </Button>
      )}
    </div>
  );
};

export const DormantShelf: React.FC<DormantShelfProps> = ({
  campaign,
  activeScene,
  activeSceneNpcs,
  presentNpcIds,
  stageSummary,
  isMockMode,
}) => {
  const [expanded, setExpanded] = useState(false);
  // The last complication is kept while another is on its way, so neither Cancel nor a failure loses it.
  const [spent, setSpent] = useState<Spent | null>(null);
  /** The piece the last run was asked for: a failure is said there. */
  const [askedId, setAskedId] = useState<string | null>(null);
  const request = useAiRequest<string>();
  const { isLoading } = request;
  const error = requestErrorText(request.error, 'Something went wrong generating that complication.');
  const inFlightRef = useRef(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  /** Spend this in the row of `askedId`. */
  const askedRef = useRef<HTMLButtonElement>(null);
  /** The row that holds the complication. */
  const spentRowRef = useRef<HTMLLIElement>(null);

  const pools = useShelfPools(campaign, activeScene?.id, presentNpcIds);

  const rows = shelfRows(pools, spent);
  const groups = SHELF_GROUPS.filter(group => rows[group].length > 0);

  // A piece can leave the shelf while the GM waits for it: what went wrong is then said under the list.
  const askedIsListed = groups.some(group => rows[group].some(piece => piece.id === askedId));

  const handleSpend = async (piece: DormantPiece, group: ShelfGroupKey) => {
    if (inFlightRef.current) return;

    const sceneSummary = sceneLine(stageSummary, activeScene, activeSceneNpcs);

    const campaignContext = buildCampaignContext({
      variant: 'coach',
      campaign,
      activeSceneId: campaign.activeSceneId,
      activeSessionId: campaign.activeSessionId,
    });

    inFlightRef.current = true;
    setAskedId(piece.id);
    const outcome = await request.run(signal =>
      generateCallbackComplication({ material: [piece], sceneSummary, campaignContext }, isMockMode, signal));
    // Cancel already freed the latch, and a newer run may hold it by now.
    if (outcome.status === 'cancelled') return;
    inFlightRef.current = false;
    if (outcome.status !== 'success') return;
    const leadId = piece.kind === 'secret' ? piece.id : undefined;
    setSpent({ piece, group, at: rows[group].indexOf(piece), twist: { words: outcome.data, documentId: campaign.id, leadId } });
  };

  const handleCancel = () => {
    request.cancel();
    inFlightRef.current = false;
  };

  /** Where the focus goes when the card is closed: its row's Spend this, or the shelf when the row leaves with it. */
  const focusAfterClose = () => {
    const stays = spent && pools[spent.group].some(piece => piece.id === spent.piece.id);
    return (stays && spentRowRef.current?.querySelector('button')) || toggleRef.current;
  };

  /** What spending a piece gave: what went wrong, or the complication. */
  const answerFor = (pieceId: string) => !isLoading && (
    <>
      {error && askedId === pieceId && <TwistProblem message={error} />}
      {spent?.piece.id === pieceId && (
        <TwistCard
          kind="complication"
          twist={spent.twist}
          onChange={twist => setSpent({ ...spent, twist })}
          useItName="Use it — from the shelf"
          close={{
            name: `Close the complication from ${spent.piece.label}`,
            onPress: () => setSpent(null),
            focusAfter: focusAfterClose,
          }}
        />
      )}
    </>
  );

  return (
    <div className="border-t border-white/[0.06]">
      <button
        ref={toggleRef}
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full min-h-11 flex items-center gap-2 px-3 py-2.5 text-left text-[11px] font-semibold text-slate-400 hover:text-slate-200 uppercase tracking-[0.18em] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70"
      >
        <Icons.FolderOpen className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
        Browse dormant material
        <Icons.ChevronDown className={twMerge('w-3.5 h-3.5 ml-auto flex-shrink-0 transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
      </button>

      {expanded && (
        <div className="px-3 pb-3 space-y-3">
          {groups.length === 0 && (
            <p role="status" className="text-xs text-slate-400 italic">
              Nothing dormant to browse yet — maybe it's time to write something new.
            </p>
          )}

          {groups.map(group => (
            <ShelfGroup
              key={group}
              label={BUCKET_LABELS[group]}
              pieces={rows[group]}
              first={group === 'unstaged' ? UNSTAGED_SHOWN : undefined}
              isKept={piece => piece.id === spent?.piece.id || piece.id === askedId}
            >
              {piece => (
                <ShelfRow
                  key={piece.id}
                  piece={piece}
                  rowRef={piece.id === spent?.piece.id ? spentRowRef : undefined}
                  spendRef={piece.id === askedId ? askedRef : undefined}
                  isWaiting={isLoading}
                  onSpend={asked => void handleSpend(asked, group)}
                >
                  {answerFor(piece.id)}
                </ShelfRow>
              )}
            </ShelfGroup>
          ))}

          {askedId && !askedIsListed && answerFor(askedId)}
        </div>
      )}

      {/* Outside the disclosure, so Cancel stays when it is closed or the piece leaves the list. */}
      {isLoading && (
        <div className="sticky bottom-2 mx-3 mb-3">
          <TwistWait
            tool="Dormant material"
            label="Bringing it back into play…"
            onCancel={handleCancel}
            focusAfter={expanded && askedIsListed ? askedRef : toggleRef}
            className="rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5"
          />
        </div>
      )}
    </div>
  );
};
