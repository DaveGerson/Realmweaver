/**
 * The Combat Tracker as the Session Runner shows it: a drawer from the right over the live session, with End Combat
 * at the left of its header.
 */
import React from 'react';
import type { Campaign, NPC } from '@/types';
import { Button } from '@/components/common/Button';
import { DialogHeader } from '@/components/common/DialogFrame';
import { DialogShell } from '@/components/common/DialogShell';
import { Icons } from '@/components/common/Icons';
import { CombatTracker } from '@/components/tools/CombatTracker';
import type { SessionFight } from './useSessionFight';

interface CombatDrawerProps {
  campaign: Campaign;
  fight: SessionFight;
  /** Everyone present who is not a hero. */
  onStage: NPC[];
}

/** Ends the fight, logs how it stood, and offers Undo. */
export const EndCombatButton: React.FC<{ onEnd: () => void }> = ({ onEnd }) => (
  <Button variant="danger" size="sm" onClick={onEnd} title="End the fight and log how it stood" className="h-10">
    <Icons.Stop className="w-4 h-4 mr-1.5" aria-hidden="true" />
    End Combat
  </Button>
);

/** The drawer. It is there for every GM: the prepared fight opens it too, whatever tools are switched on. */
export const CombatDrawer: React.FC<CombatDrawerProps> = ({ campaign, fight, onStage }) => {
  const encounter = campaign.activeEncounter;
  return (
    <DialogShell
      isOpen={fight.isOpen}
      onClose={fight.close}
      ariaLabel="Combat Tracker"
      className="fixed inset-y-0 right-0 flex w-full max-w-[520px] flex-col border-l border-white/[0.08] bg-slate-900 shadow-float animate-in slide-in-from-right"
    >
      <DialogHeader
        icon="Combat"
        // On the far side from the close button, so a press meant for one never lands on the other.
        leading={encounter && encounter.combatants.length > 0 ? <EndCombatButton onEnd={fight.end} /> : undefined}
        // One line beside End Combat on a phone; the full display size from sm up.
        title={<span className="text-xl sm:text-2xl">Combat Tracker</span>}
        onClose={fight.close}
        closeLabel="Close combat tracker"
        className="px-4 py-3 sm:px-5"
      />
      {/* The drawer body scrolls; the tracker's turn bar sticks to its foot. */}
      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
        {encounter && (
          <CombatTracker
            compact
            encounter={encounter}
            onUpdate={fight.update}
            campaignNpcs={campaign.npcs}
            campaignPcs={campaign.playerCharacters || []}
            prepared={fight.prepared ?? undefined}
            onStage={onStage}
            earlierFights={fight.earlier}
            lastFight={fight.lastFight}
          />
        )}
      </div>
    </DialogShell>
  );
};
