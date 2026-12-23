// @vitest-environment jsdom
/**
 * SPEC: the next scene's prepared fight, when nobody ended the last one (the Session Runner and the Combat page).
 *
 * 1. With every foe down the last fight is over. Starting the next one logs it as End Combat does, then opens a new
 *    board: round 1, no bodies, the new plan, the heroes as hurt as they were left.
 *    A foe at 0 HP may yet get up, so the next foes can join the last fight instead. The GM decides.
 * 2. Undo stands in the tracker's turn bar, not in a message over Next Turn, and brings the last fight back whole.
 * 3. While any foe is up, or nobody has written its HP down, the next scene's foes are offered to the fight instead.
 */
import { useSyncExternalStore } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { CombatPage } from '@/components/views/session/CombatPage';
import { ConfirmDialogProvider } from '@/hooks/useConfirmDialog';
import { ToastProvider } from '@/hooks/useToast';
import { campaignService } from '@/services/campaignService';
import { addHero, addNpc, board, liveLog, night, quayFight, showRunner, startNight } from '@/tests/helpers/fightNight';
import { TEST_TIMEOUT } from '@/tests/helpers/waits';
import type { Combatant } from '@/types/index';
import { createDefaultScene } from '@/utils/entityUtils';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
vi.mock(import('@/services/campaignService'), async importOriginal => {
  const mod = await importOriginal();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

afterEach(cleanup);

const ambush = quayFight({ title: 'Warehouse ambush', stakes: 'The crates.', groups: [{ template: 'Dock Guard', count: 2, side: 'enemies' }], phases: [] });
const row = (id: string, over: Partial<Combatant>): Combatant => ({ id, name: id, type: 'monster', initiative: 5, hp: 0, maxHp: 19, ...over });
const down = [row('Dock Guard', {}), row('Vesk', { type: 'npc', maxHp: 65 })];

/** The second scene is on stage, with the first one's fight still on the board: a hero with 4 HP left, and `others`. */
function atTheWarehouse(others: Combatant[]) {
  const { sessionId, sceneId: quay } = startNight();
  addHero('Tamsin Vale');
  const adventureId = campaignService.createFullAdventure({
    title: 'Warehouse', hook: '', theme: '', level: 3, scenes: [{ ...createDefaultScene(), title: 'The warehouse', encounter: ambush }],
  })!;
  const warehouse = night().adventures.find(one => one.id === adventureId)!.scenes[0].id;
  campaignService.updateEncounter({
    id: 'last', round: 5, turnIndex: 1, sceneId: quay, sessionId, encounterPlan: quayFight(),
    combatants: [row('Tamsin Vale', { type: 'pc', hp: 4, maxHp: 24 }), ...others],
  });
  campaignService.enterScene(warehouse);
  return { sessionId, warehouse };
}

const panel = () => within(screen.getByRole('region', { name: 'Prepared fight' }));
const tracker = () => within(screen.getByRole('dialog', { name: 'Combat Tracker' }));
const combatLines = (sessionId: string) => liveLog(sessionId).structuredNotes?.filter(note => note.type === 'combat').map(note => note.content);

function Page({ sessionId }: { sessionId: string }) {
  useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  return <CombatPage campaign={night()} sessionLog={liveLog(sessionId)} />;
}
const showPage = (sessionId: string) => render(
  <ToastProvider><ConfirmDialogProvider><Page sessionId={sessionId} /></ConfirmDialogProvider></ToastProvider>,
);

describe('The next scene\'s fight, with every foe of the last one down', () => {
  it('starts as its own, once the last one is logged as End Combat logs it', () => {
    const { sessionId, warehouse } = atTheWarehouse(down);
    showRunner(sessionId);
    fireEvent.click(panel().getByRole('button', { name: 'Start this fight' }));

    expect(board().map(one => [one.name, one.hp])).toEqual([['Tamsin Vale', 4], ['Dock Guard', 19], ['Dock Guard 2', 19]]);
    expect(night().activeEncounter).toMatchObject({ round: 1, turnIndex: 0, sceneId: warehouse, encounterPlan: { title: 'Warehouse ambush' } });
    expect(night().activeEncounter?.id).not.toBe('last');
    expect(liveLog(sessionId).encounterLog).toEqual([expect.objectContaining({ id: 'last', round: 5 })]);
    expect(combatLines(sessionId)).toEqual([
      'Combat ended. 3 combatants, 5 rounds.', expect.stringContaining('How the fight stood: Tamsin Vale 4 of 24'),
    ]);
  });

  it('can join the last one instead, for a foe who may get up again', () => {
    const { sessionId, warehouse } = atTheWarehouse(down);
    showRunner(sessionId);
    expect(panel().getByText('Starting it logs and closes the last fight.')).toBeTruthy();
    fireEvent.click(panel().getByRole('button', { name: 'Add these foes to the fight' }));
    expect(night().activeEncounter).toMatchObject({ id: 'last', round: 5, joinedSceneIds: [warehouse] });
    expect(board().map(one => [one.name, one.hp])).toEqual([['Tamsin Vale', 4], ['Dock Guard', 0], ['Vesk', 0], ['Dock Guard 2', 19], ['Dock Guard 3', 19]]);
    expect(liveLog(sessionId).encounterLog ?? []).toEqual([]);
    expect(tracker().queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('brings the last one back from the turn bar, with nothing of the new one kept', () => {
    const { sessionId } = atTheWarehouse(down);
    showRunner(sessionId);
    fireEvent.click(panel().getByRole('button', { name: 'Start this fight' }));
    expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
    expect(tracker().getByText('The last fight was logged.')).toBeTruthy();
    expect(tracker().queryByText('Combat ended.')).toBeNull();
    fireEvent.click(tracker().getByRole('button', { name: 'Undo' }));
    expect(night().activeEncounter).toMatchObject({ id: 'last', round: 5, turnIndex: 1 });
    expect(board()).toHaveLength(3);
    expect(liveLog(sessionId).encounterLog).toEqual([]);
    expect(combatLines(sessionId)).toEqual([]);
    expect(tracker().queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('keeps the new one in the log on Undo when the GM had already begun it', () => {
    const { sessionId } = atTheWarehouse(down);
    showRunner(sessionId);
    fireEvent.click(panel().getByRole('button', { name: 'Start this fight' }));
    fireEvent.click(tracker().getByRole('button', { name: /Next Turn/ }));
    fireEvent.click(tracker().getByRole('button', { name: 'Undo' }));
    expect(night().activeEncounter?.id).toBe('last');
    expect(liveLog(sessionId).encounterLog.map(one => one.encounterPlan?.title)).toEqual(['Warehouse ambush']);
  });

  it('does the same on the Combat page', () => {
    const { sessionId } = atTheWarehouse(down);
    showPage(sessionId);
    fireEvent.click(screen.getByRole('button', { name: 'Start this fight' }));
    expect(board().map(one => one.name)).toEqual(['Tamsin Vale', 'Dock Guard', 'Dock Guard 2']);
    expect(liveLog(sessionId).encounterLog).toHaveLength(1);
    act(() => screen.getByRole('button', { name: 'Undo' }).click());
    expect(night().activeEncounter?.id).toBe('last');
  });
});

describe('The next scene\'s fight, with a foe still up', () => {
  it.each([
    ['who is standing', { hp: 1 }],
    ['with no HP on file', { hp: 0, maxHp: 0 }],
  ])('joins the fight that is running: one %s', (_words, hp) => {
    const { sessionId } = atTheWarehouse([...down, row('Bosun', hp)]);
    addNpc('Bosun');
    showRunner(sessionId);
    fireEvent.click(panel().getByRole('button', { name: 'Add these foes to the fight' }));
    expect(night().activeEncounter).toMatchObject({ id: 'last', round: 5, encounterPlan: { title: 'The lamp goes out' } });
    expect(board()).toHaveLength(6);
    expect(liveLog(sessionId).encounterLog ?? []).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});
