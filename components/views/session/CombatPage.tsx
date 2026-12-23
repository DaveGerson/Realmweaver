/**
 * The Combat Tracker's own page during a live session: the same fight as the Session Runner's drawer, with the scene's
 * prepared fight, whoever is on stage, the wounds from earlier tonight, and End Combat.
 */
import React, { useMemo, useState } from 'react';
import type { Campaign, Encounter, SessionLog } from '@/types';
import { CombatTracker } from '@/components/tools/CombatTracker';
import { peopleHere } from '@/utils/sessionRoster';
import { resolveSceneById } from '@/utils/storyDerivations';
import { EndCombatButton } from './CombatDrawer';
import { boardWithHeroes, useSessionFight } from './useSessionFight';

/** The page. Until the GM changes something it only shows the heroes ready, and saves nothing. */
export const CombatPage: React.FC<{ campaign: Campaign; sessionLog: SessionLog }> = ({ campaign, sessionLog }) => {
  const activeScene = resolveSceneById(campaign, campaign.activeSceneId)?.scene ?? null;
  const fight = useSessionFight({ campaign, sessionLog, activeScene }, { staysOpen: true });
  const stored = campaign.activeEncounter;
  // A board the GM cleared here stays empty, as in the drawer. The heroes are ready again on the next one.
  const [clearedId, setClearedId] = useState<string>();
  const isCleared = stored?.combatants.length === 0 && stored.id === clearedId;
  const heroesReady = useMemo(() => boardWithHeroes({ campaign, sessionLog, activeScene }), [campaign, sessionLog, activeScene]);
  const update = (encounter: Encounter) => {
    if (encounter.combatants.length === 0) setClearedId(encounter.id);
    fight.update(encounter);
  };
  return (
    <CombatTracker
      encounter={isCleared ? stored : heroesReady}
      onUpdate={update}
      campaignNpcs={campaign.npcs}
      campaignPcs={campaign.playerCharacters || []}
      prepared={fight.prepared ?? undefined}
      onStage={peopleHere(campaign, sessionLog, activeScene)}
      earlierFights={fight.earlier}
      actions={!!stored?.combatants.length && <EndCombatButton onEnd={fight.end} />}
      lastFight={fight.lastFight}
    />
  );
};
