// @vitest-environment jsdom
/**
 * SPEC: whoever and wherever a scene was written with and tonight's list leaves out, on the real store.
 *
 * 1. Each is offered on the Stage. One tap brings them on, and they are no longer offered.
 * 2. The keyboard is left on a control that is still there.
 * 3. Taken off stage again, they are offered again.
 * 4. A double tap brings on one person, not also the next, who slides under the finger. Two taps on two people in a row
 *    bring on both, and so does the keyboard.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { campaignService } from '@/services/campaignService';
import { addNpc, liveLog, night, showRunner, startNight } from '@/tests/helpers/fightNight';
import { TEST_TIMEOUT } from '@/tests/helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
vi.mock(import('@/services/campaignService'), async importOriginal => {
  const mod = await importOriginal();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

afterEach(cleanup);

const stage = () => within(screen.getByRole('region', { name: 'On stage' }));
const offered = () => stage().queryAllByRole('button', { name: /^\+ / }).map(button => button.textContent);

/** A live scene with two people and a place, none of them on tonight's list. */
function openNight() {
  const { sessionId, sceneId, dock } = startNight({ encounter: null });
  const people = [addNpc('Old Pell'), addNpc('Oona Fell')];
  campaignService.updateScene(night().adventures[0].id, sceneId, { npcIds: people });
  campaignService.updateSessionLog(sessionId, { plannedSceneIds: [sceneId], plannedNpcIds: [], plannedLocationIds: [] });
  act(() => campaignService.enterScene(sceneId));
  showRunner(sessionId);
  return { sessionId, dock };
}

it('stops offering someone once they are on stage, and offers them again when they leave it', () => {
  openNight();
  expect(offered()).toEqual(expect.arrayContaining(['+ Old Pell', '+ Oona Fell']));
  const pell = stage().getByRole('button', { name: '+ Old Pell' });
  pell.focus();
  fireEvent.click(pell);
  expect(offered()).not.toContain('+ Old Pell');
  expect(offered()).toContain('+ Oona Fell');
  expect(document.activeElement).toBe(stage().getByRole('button', { name: 'Add someone' }));
  fireEvent.click(stage().getByRole('button', { name: 'Take Old Pell off stage' }));
  expect(offered()).toContain('+ Old Pell');
});

it('offers the place the scene was written at, until the party is somewhere', () => {
  const { sessionId, dock } = openNight();
  const place = stage().getByRole('button', { name: '+ The Customs House' });
  place.focus();
  fireEvent.click(place);
  expect(liveLog(sessionId).stage?.locationId).toBe(dock);
  expect(offered()).not.toContain('+ The Customs House');
  expect(document.activeElement).toBe(stage().getByRole('button', { name: 'Change place' }));
});

const entrances = (sessionId: string) => liveLog(sessionId).structuredNotes
  .map(line => line.content).filter(line => line.endsWith('enters the scene'));

it('brings on one person for a double tap', () => {
  const { sessionId } = openNight();
  fireEvent.click(stage().getByRole('button', { name: '+ Old Pell' }), { detail: 1 });
  fireEvent.click(stage().getByRole('button', { name: '+ Oona Fell' }), { detail: 2 });
  expect(entrances(sessionId)).toEqual(['Old Pell enters the scene']);
  expect(offered()).toContain('+ Oona Fell');
});

it.each([['taps', 1], ['the keyboard', 0]])('brings on two people in a row with %s', (_way, detail) => {
  const { sessionId } = openNight();
  fireEvent.click(stage().getByRole('button', { name: '+ Old Pell' }), { detail });
  fireEvent.click(stage().getByRole('button', { name: '+ Oona Fell' }), { detail });
  expect(entrances(sessionId)).toEqual(['Old Pell enters the scene', 'Oona Fell enters the scene']);
});
