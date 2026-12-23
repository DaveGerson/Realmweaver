// @vitest-environment jsdom
/** A fight being planned is rated for the campaign's heroes exactly as the Combat Tracker rates it once it starts. */
import React, { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { EncounterPlan, NPC, PlannedGroup, PlayerCharacter } from '../../types/index';
import { EncounterPlanPanel } from '../../components/editors/EncounterPlanPanel';
import { CombatTracker } from '../../components/tools/CombatTracker';
import { ConfirmDialogProvider } from '../../hooks/useConfirmDialog';
import { createDefaultNpc, createDefaultPlayerCharacter } from '../../utils/entityUtils';
import { buildCombatant, combatantDataFromPc, startPlannedFight } from '../../utils/plannedFight';

const person = (id: string, name: string, over: Partial<NPC>): NPC => ({ ...createDefaultNpc(), id, name, ...over });
const NPCS = [
  person('guard', 'Dock Guard', { kind: 'creature', stats: 'AC 13, HP 11, CR 1/4' }),
  person('thug', 'Thug', { stats: 'AC 11, HP 32' }),
];

function hero(name: string, level: number): PlayerCharacter {
  const blank = createDefaultPlayerCharacter();
  return {
    ...blank,
    id: name,
    characterSocial: { ...blank.characterSocial, characterName: name },
    characterStatistics: { ...blank.characterStatistics, classes: { charClass: 'Fighter', level } },
  };
}

const planOf = (...groups: Partial<PlannedGroup>[]): EncounterPlan => ({
  format: 'rw.encounter-plan/1', title: 'On the quay', groups: groups.map(group => ({ side: 'enemies', ...group })),
});

function Planner({ start, heroes }: { start: EncounterPlan; heroes: PlayerCharacter[] }) {
  const [plan, setPlan] = useState<EncounterPlan | undefined>(start);
  return (
    <ConfirmDialogProvider>
      <EncounterPlanPanel plan={plan} sceneTitle="On the quay" npcs={NPCS} heroes={heroes} onChange={setPlan} />
    </ConfirmDialogProvider>
  );
}

const plannedLine = () => screen.queryByTestId('planned-difficulty')?.textContent ?? '';

/** The rating the Combat Tracker shows for the same fight once it has started. */
function trackerRating(plan: EncounterPlan, heroes: PlayerCharacter[]): string {
  const board = { id: 'e', round: 1, turnIndex: 0, combatants: heroes.map(one => buildCombatant(combatantDataFromPc(one))) };
  const { unmount } = render(
    <ConfirmDialogProvider>
      <CombatTracker
        encounter={startPlannedFight(board, plan, { npcs: NPCS, sceneId: 's', sessionId: 'l' })}
        onUpdate={() => {}} campaignNpcs={NPCS} campaignPcs={heroes}
      />
    </ConfirmDialogProvider>,
  );
  const rating = screen.getByTestId('encounter-difficulty-rating').textContent ?? '';
  unmount();
  return rating;
}

afterEach(cleanup);

describe('the size of a fight where it is written', () => {
  it('says what the tracker will say, and follows the count', () => {
    const heroes = [hero('Aldric', 3), hero('Mei', 2)];
    render(<Planner start={planOf({ template: 'Dock Guard', count: 3 })} heroes={heroes} />);
    const three = trackerRating(planOf({ template: 'Dock Guard', count: 3 }), heroes);
    const eight = trackerRating(planOf({ template: 'Dock Guard', count: 8 }), heroes);
    expect(three).not.toBe(eight);
    expect(plannedLine()).toContain(`: ${three}.`);
    fireEvent.change(screen.getByLabelText('How many'), { target: { value: '8' } });
    expect(plannedLine()).toContain(`: ${eight}.`);
  });

  it('names a foe it cannot count, and says nothing when it can count none', () => {
    render(<Planner start={planOf({ template: 'Dock Guard' }, { template: 'Thug' })} heroes={[hero('Aldric', 3)]} />);
    expect(plannedLine()).toMatch(/Not counted.*Thug/);
    expect(plannedLine()).not.toMatch(/Not counted.*Dock Guard/);
    cleanup();
    render(<Planner start={planOf({ template: 'Thug' })} heroes={[hero('Aldric', 3)]} />);
    expect(plannedLine()).toBe('');
  });

  it('asks for a party when the campaign has no heroes yet', () => {
    const plan = planOf({ template: 'Dock Guard', count: 8 });
    render(<Planner start={plan} heroes={[]} />);
    fireEvent.change(screen.getByLabelText('Party size'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Party level'), { target: { value: '3' } });
    expect(plannedLine()).toContain(`: ${trackerRating(plan, [hero('A', 3), hero('B', 3)])}.`);
  });
});
