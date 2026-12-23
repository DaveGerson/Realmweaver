/**
 * The Session Runner's fight: opening and closing the Combat Tracker, seating the heroes, bringing in the fight
 * prepared for the scene, and ending it. Every change goes through `campaignService`.
 */
import { useEffect, useState } from 'react';
import type { Campaign, Encounter, Scene, SessionLog } from '@/types';
import { UNDO_MS, withUndo } from '@/components/common/useDraftUndo';
import type { EndedFightOffer } from '@/components/tools/combat/FightNotices';
import type { PreparedFight } from '@/components/tools/combat/PreparedFightOffer';
import { useToast } from '@/hooks/useToast';
import type { EndedFight } from '@/services/campaign/sessions';
import { campaignService } from '@/services/campaignService';
import { heroRows, withNewHeroes } from '@/utils/heroWounds';
import { newId } from '@/utils/newId';
import { placeZones, type PlaceZone } from '@/utils/placeZones';
import { allFoesDown, fightHasBegun, plannedFoesLine, plannedZones, preparedFightState, startPlannedFight } from '@/utils/plannedFight';

/** The live session a fight belongs to, and the scene on stage. */
export interface SessionFightInput {
  campaign: Campaign;
  sessionLog: SessionLog;
  activeScene: Scene | null;
}

/** The board with any hero on it who has joined the campaign since it was made. */
const withEveryHero = (board: Encounter, { campaign, sessionLog }: SessionFightInput): Encounter =>
  withNewHeroes(board, campaign.playerCharacters ?? [], sessionLog.encounterLog);

/**
 * The board as it stands, or a new one with the heroes on it, as hurt as this session left them. A board where the
 * heroes only stand ready belongs to the scene on stage now, not the one it was first opened in, and takes in anyone
 * who has joined the campaign since.
 */
export function boardWithHeroes(input: SessionFightInput): Encounter {
  const { campaign, sessionLog, activeScene } = input;
  const encounter = campaign.activeEncounter;
  const here = { sessionId: sessionLog.id, sceneId: activeScene?.id };
  if (encounter && encounter.combatants.length > 0) {
    const isHere = encounter.sceneId === here.sceneId && encounter.sessionId === here.sessionId;
    const hasBegun = fightHasBegun(encounter);
    const board = isHere || encounter.encounterPlan || hasBegun ? encounter : { ...encounter, ...here };
    return hasBegun ? board : withEveryHero(board, input);
  }
  // A prepared fight whose people were all taken off is over; zones the GM drew on an empty board stay.
  const kept = encounter?.encounterPlan ? undefined : encounter;
  return {
    ...kept,
    ...here,
    id: encounter?.id ?? newId(),
    round: 1,
    turnIndex: 0,
    combatants: heroRows(campaign.playerCharacters ?? [], sessionLog.encounterLog),
    seatedPcIds: (campaign.playerCharacters ?? []).map(pc => pc.id),
  };
}

/** The same campaign and session as the store has them now. */
function asStored({ campaign, sessionLog, activeScene }: SessionFightInput): SessionFightInput {
  const now = campaignService.getState().campaigns.find(one => one.id === campaign.id) ?? campaign;
  return { campaign: now, sessionLog: now.sessionLogs.find(log => log.id === sessionLog.id) ?? sessionLog, activeScene };
}

/** What a prepared fight does to the tracker when it starts. */
interface StartActions {
  openTracker: () => void;
  /** Called when the last fight was over and went into the log first, with the board that took its place. */
  onReplaced: (ended: EndedFight, started: Encounter) => void;
}

/** The scene's prepared fight as the table offers it, or null when the scene has none. */
function preparedFight(input: SessionFightInput, { openTracker, onReplaced }: StartActions): PreparedFight | null {
  const { campaign, sessionLog, activeScene } = input;
  const plan = activeScene?.encounter;
  if (!activeScene || !plan) return null;
  const { npcs, activeEncounter } = campaign;
  const state = preparedFightState(plan, activeScene.id, npcs, activeEncounter, sessionLog.encounterLog ?? []);
  // With every foe down the GM says whether the last fight is over, or one of them may get up again.
  const isLastDown = state !== 'running' && !!activeEncounter && allFoesDown(activeEncounter);
  const start = (endsLast: boolean) => {
    // The last fight is logged like any other, and the heroes come on as it left them.
    const ended = endsLast ? campaignService.endCombat(campaign.id, sessionLog.id) : null;
    const zones = plannedZones(activeScene, campaign.locations);
    const now = ended ? asStored(input) : input;
    const started = startPlannedFight(
      withEveryHero(boardWithHeroes(now), now), plan, { npcs, zones, sceneId: activeScene.id, sessionId: sessionLog.id },
    );
    campaignService.updateEncounter(started);
    if (ended) onReplaced(ended, started);
  };
  const onStart = () => {
    if (state !== 'running') start(isLastDown);
    openTracker();
  };
  const onJoin = () => { start(false); openTracker(); };
  return { title: plan.title, foes: plannedFoesLine(plan, npcs), state, onStart, ...(isLastDown && { onJoin }) };
}

/** What the runner's screen needs of the fight: the drawer, its actions and the prepared fight on offer. */
export interface SessionFight {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  update: (encounter: Encounter) => void;
  end: () => void;
  /** The scene's prepared fight, or null when it has none. */
  prepared: PreparedFight | null;
  /** The zones it would bring. */
  preparedZones: PlaceZone[];
  /** The fights this session ended, oldest first. */
  earlier: Encounter[];
  /** The fight that has just ended, for as long as the tracker's turn bar offers to bring it back. */
  lastFight?: EndedFightOffer;
}

/** The Undo of a fight that ended with the tracker open. The turn bar has it: a message would lie over Next Turn. */
function useUndoInBar() {
  const [offer, setOffer] = useState<EndedFightOffer | null>(null);
  useEffect(() => {
    if (!offer) return undefined;
    const timer = setTimeout(() => setOffer(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [offer]);
  const lastFight = offer ? { words: offer.words, onUndo: () => { setOffer(null); offer.onUndo(); } } : undefined;
  return { offerInBar: (words: string, onUndo: () => void) => setOffer({ words, onUndo }), forgetOffer: () => setOffer(null), lastFight };
}

/** Takes the end of a fight back. A new one that `started` in its place goes unlogged, unless the GM has begun it. */
function reopen(ended: EndedFight, started?: Encounter): boolean {
  if (started && campaignService.getActiveCampaign()?.activeEncounter === started) {
    campaignService.updateEncounter({ id: newId(), round: 1, turnIndex: 0, combatants: [] });
  }
  return campaignService.reopenCombat(ended);
}

/**
 * The fight of the session on screen, for the Session Runner with its Combat Tracker drawer and for the Combat page.
 * End Combat closes the drawer, so a message offers its Undo; with `staysOpen`, the page's tracker does.
 */
export function useSessionFight(input: SessionFightInput, { staysOpen = false } = {}): SessionFight {
  const { campaign, sessionLog, activeScene } = input;
  const [isOpen, setIsOpen] = useState(false);
  const { addToast } = useToast();
  const { offerInBar, forgetOffer, lastFight } = useUndoInBar();
  const show = () => setIsOpen(true);
  const close = () => setIsOpen(false);

  const open = () => {
    const board = boardWithHeroes(input);
    if (board !== campaign.activeEncounter) campaignService.updateEncounter(board);
    show();
  };

  const undoEnd = (ended: EndedFight, started?: Encounter) => {
    if (campaignService.inDocument(ended.campaignId, () => reopen(ended, started))) show();
    else addToast('That session has ended, so the fight stays in its log.', 'info');
  };

  const end = () => {
    const ended = campaignService.endCombat(campaign.id, sessionLog.id);
    close();
    forgetOffer();
    if (!ended) return;
    if (staysOpen) offerInBar('Combat ended.', () => undoEnd(ended));
    else addToast('Combat ended', 'success', withUndo(() => undoEnd(ended)));
  };

  return {
    isOpen, open, close, end,
    update: encounter => campaignService.updateEncounter(encounter),
    prepared: preparedFight(input, {
      openTracker: show,
      // A new fight stands on the board by then, so the words are about the last one.
      onReplaced: (ended, started) => offerInBar('The last fight was logged.', () => undoEnd(ended, started)),
    }),
    preparedZones: placeZones({ zones: plannedZones(activeScene, campaign.locations) }),
    earlier: sessionLog.encounterLog ?? [],
    lastFight,
  };
}
