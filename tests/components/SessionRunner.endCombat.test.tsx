// @vitest-environment jsdom
/**
 * SPEC: End Combat in the Session Runner is one press, and Undo brings the fight back (fight/4).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { campaignService } from '@/services/campaignService';
import type { Encounter } from '@/types/index';
import { combatTrackerButton, liveLog, night, showRunner, startNight } from '@/tests/helpers/fightNight';
import { TEST_TIMEOUT } from '@/tests/helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
vi.mock(import('@/services/campaignService'), async importOriginal => {
  const mod = await importOriginal();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

const fight: Encounter = {
  id: 'quay', round: 3, turnIndex: 1,
  combatants: [
    { id: 'a', name: 'Tamsin Vale', type: 'pc', initiative: 18, hp: 4, maxHp: 13 },
    { id: 'b', name: 'Dock Guard', type: 'monster', npcId: 'guard', initiative: 12, hp: 7, maxHp: 19 },
  ],
};

const tracker = () => screen.queryByRole('dialog', { name: 'Combat Tracker' });
let sessionId = '';

beforeEach(() => {
  ({ sessionId } = startNight({ encounter: null }));
  campaignService.updateEncounter(fight);
  showRunner(sessionId);
  fireEvent.click(combatTrackerButton());
  fireEvent.click(within(tracker()!).getByRole('button', { name: /End Combat/ }));
});
afterEach(cleanup);

describe('End Combat', () => {
  it('ends the fight without a question, says how it stood, and offers Undo', () => {
    expect(tracker()).toBeNull();
    expect(night().activeEncounter?.combatants).toEqual([]);
    expect(screen.getByText(/How the fight stood: Tamsin Vale 4 of 13, Dock Guard 7 of 19\./)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
  });

  it('comes back as it was on Undo, open, with its lines gone from the log', () => {
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(tracker()).toBeTruthy();
    expect(night().activeEncounter).toMatchObject({ id: 'quay', round: 3, turnIndex: 1, combatants: fight.combatants });
    expect(liveLog(sessionId).encounterLog).toEqual([]);
    expect(liveLog(sessionId).structuredNotes?.some(note => note.type === 'combat')).toBe(false);
  });

  it('says so instead when the session has ended meanwhile', () => {
    campaignService.endSession();
    const before = night();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(night()).toBe(before);
    expect(screen.getByText(/session has ended/i)).toBeTruthy();
  });
});
