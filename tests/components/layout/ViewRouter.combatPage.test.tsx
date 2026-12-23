// @vitest-environment jsdom
/**
 * SPEC: the Combat Tracker's own page.
 *
 * 1. During a live session it runs the same fight as the Session Runner's drawer: the scene's prepared fight, whoever
 *    is on stage, the heroes with their wounds, and End Combat with Undo.
 * 2. Opening it writes nothing until the GM does something.
 * 3. Outside a session it is a plain board.
 */
import { useSyncExternalStore } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ViewRouter } from '@/components/layout/ViewRouter';
import { ConfirmDialogProvider } from '@/hooks/useConfirmDialog';
import { ToastProvider } from '@/hooks/useToast';
import { campaignService } from '@/services/campaignService';
import { addHero, addNpc, board, liveLog, night, startNight } from '@/tests/helpers/fightNight';
import { TEST_TIMEOUT } from '@/tests/helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
vi.mock(import('@/services/campaignService'), async importOriginal => {
  const mod = await importOriginal();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

afterEach(() => { cleanup(); vi.useRealTimers(); });

function Page() {
  useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  const props = { campaign: night(), activeView: 'combat', activeGenerator: null } as unknown as React.ComponentProps<typeof ViewRouter>;
  return <ViewRouter {...props} />;
}
const showPage = () => render(<ToastProvider><ConfirmDialogProvider><Page /></ConfirmDialogProvider></ToastProvider>);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const names = () => screen.queryAllByLabelText<HTMLInputElement>('Combatant name').map(box => box.value);

describe('The Combat page during a live session', () => {
  it('has the heroes ready and offers the prepared fight, and writes nothing by being opened', () => {
    startNight();
    addHero('Tamsin Vale');
    const before = night();
    showPage();
    expect(screen.getByRole('heading', { name: 'Combat Tracker' })).toBeTruthy();
    expect(names()).toEqual(['Tamsin Vale']);
    expect(screen.queryByRole('button', { name: /End Combat/ }), 'there is no fight to end yet').toBeNull();
    expect(night()).toBe(before);
    press('Start this fight');
    expect(board().map(row => row.name)).toEqual(['Tamsin Vale', 'Dock Guard', 'Dock Guard 2', 'Dock Guard 3', 'Vesk']);
  });

  it('brings in whoever is on stage, from the scene and from the Stage, and the fight is this scene\'s', () => {
    const { sceneId, sessionId, vesk } = startNight();
    campaignService.updateScene(night().adventures[0].id, sceneId, { npcIds: [vesk] });
    const pell = addNpc('Old Pell');
    campaignService.addNpcToStage(pell);
    showPage();
    press('+ Vesk');
    press('+ Old Pell');
    expect(board().map(row => row.npcId)).toEqual([vesk, pell]);
    expect(night().activeEncounter).toMatchObject({ sceneId, sessionId });
  });

  it('ends the fight into tonight\'s log, seats the hurt heroes again, and can take it back', () => {
    const { sessionId } = startNight();
    addHero('Tamsin Vale');
    showPage();
    press('Start this fight');
    fireEvent.change(screen.getByLabelText('Current HP for Tamsin Vale'), { target: { value: '3' } });
    press(/End Combat/);
    expect(liveLog(sessionId).encounterLog).toHaveLength(1);
    expect(names()).toEqual(['Tamsin Vale']);
    expect(screen.getByText(/Still hurt: Tamsin Vale 3 of/)).toBeTruthy();
    expect(screen.getByText('Fought this session')).toBeTruthy();
    expect(screen.getByText('Combat ended.')).toBeTruthy();
    press('Undo');
    expect(liveLog(sessionId).encounterLog).toEqual([]);
    expect(board()).toHaveLength(5);
    expect(names()[0]).toBe('Tamsin Vale');
  });

  it('offers that Undo in the turn bar, clear of Next Turn, for ten seconds', () => {
    startNight();
    addHero('Tamsin Vale');
    showPage();
    press('Start this fight');
    vi.useFakeTimers();
    press(/End Combat/);
    const undo = () => screen.queryByRole('button', { name: 'Undo' });
    const turnBar = screen.getByRole('button', { name: 'Reset' }).parentElement!;
    expect(turnBar.contains(screen.getByRole('button', { name: /Next Turn/ }))).toBe(true);
    expect(turnBar.contains(undo()), 'a message in the corner lies over Next Turn').toBe(true);
    expect(undo()!.closest('[role="status"]')?.textContent).toContain('Combat ended');
    act(() => void vi.advanceTimersByTime(9_000));
    expect(undo()).toBeTruthy();
    act(() => void vi.advanceTimersByTime(2_000));
    expect(undo()).toBeNull();
  });

  it('offers to put back the one taken off last, before the fight that ended', () => {
    startNight();
    addHero('Tamsin Vale');
    showPage();
    press('Start this fight');
    press(/End Combat/);
    press('Remove Tamsin Vale');
    press('Undo');
    expect(names()).toEqual(['Tamsin Vale']);
    press('Undo');
    expect(board()).toHaveLength(5);
  });

  it('stays empty once the GM takes the last one off, and one Undo brings back that one', () => {
    startNight();
    addHero('Tamsin Vale');
    showPage();
    press('Remove Tamsin Vale');
    expect(names()).toEqual([]);
    expect(screen.getByText('The battlefield is empty.')).toBeTruthy();
    press('Undo');
    expect(names()).toEqual(['Tamsin Vale']);
  });
});

it('is a plain board outside a session', () => {
  startNight();
  addHero('Tamsin Vale');
  act(() => void campaignService.endSession());
  showPage();
  expect(screen.getByText('The battlefield is empty.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Start this fight' })).toBeNull();
});
