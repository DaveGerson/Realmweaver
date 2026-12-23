// @vitest-environment jsdom
import React, { useSyncExternalStore } from 'react';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Beat, Campaign, SessionLog } from '@/types/index';
import type * as CampaignServiceModule from '@/services/campaignService';
import { SessionPrepWizard } from '@/components/dialogs/SessionPrepWizard';
import { campaignService } from '@/services/campaignService';
import { TEST_TIMEOUT } from '../../helpers/waits';
import { renderWithConfirm } from '../../helpers/renderWithConfirm';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
vi.mock('@/services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof CampaignServiceModule>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

const scene = (id: string, title: string, npcId: string) => ({
  id, title, type: 'social', status: 'planned', readAloudText: '', gmNotes: '', skillChecks: [], rewards: '', npcIds: [npcId],
});
const person = (id: string, name: string) => ({ id, name, description: '' });
const CAMPAIGN = {
  id: 'camp-prep', title: 'Saltmarsh Bells', setting: 'A flooded coast', settingType: 'custom',
  npcs: [person('npc-orrin', 'Sexton Orrin'), person('npc-mirel', 'Sister Mirel')],
  locations: [], factions: [], items: [], articles: [], playerCharacters: [], notes: [], secrets: [],
  plots: [{ id: 'plot-1', title: 'The Forged Charter', description: '', status: 'active', relatedEntityIds: [], mentionedEntityIds: [] }],
  adventures: [{
    id: 'adv-1', title: 'The Silent Bell', hook: '', theme: '',
    scenes: [scene('sc-1', 'The Drowned Chapel', 'npc-orrin'), scene('sc-2', 'The Rope Loft', 'npc-mirel')],
  }, {
    id: 'adv-2', title: 'The Salt Road', hook: '', theme: '', scenes: [scene('sc-3', 'The Toll House', 'npc-orrin')],
  }],
  sessionLogs: [{
    id: 'log-planned', title: 'The tide turns', status: 'planned', sessionDate: '2026-05-01T00:00:00.000Z', plannedSceneIds: [],
    prepNotes: 'Bring the map.', relatedPlotIds: [], runningNotes: '', structuredNotes: [], encounterLog: [], recap: '',
    notableEvents: '', looseEnds: '', sessionStyle: { pacingTempo: 'brisk_cut' },
  }, {
    id: 'log-done', title: 'The first bell', status: 'completed', sessionDate: '2026-04-01T00:00:00.000Z', plannedSceneIds: [],
    prepNotes: '', relatedPlotIds: [], runningNotes: '', structuredNotes: [], encounterLog: [], recap: 'They heard it.',
    notableEvents: '', looseEnds: 'Who cut the rope?',
  }],
} as unknown as Campaign;

type Extra = { draftSessionId?: string; onPlayWithAi?: () => void };

function Wizard({ onClose, ...extra }: Extra & { onClose: () => void }) {
  const state = useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  return <SessionPrepWizard campaign={state.campaigns[0]} {...extra} onComplete={vi.fn()} onClose={onClose} />;
}

function open(extra: Extra = {}) {
  const onClose = vi.fn();
  renderWithConfirm(<Wizard onClose={onClose} {...extra} />);
  return onClose;
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const step = (name: RegExp) =>
  fireEvent.click(within(screen.getByRole('navigation', { name: /wizard steps/i })).getByRole('button', { name }));
const type = (name: string | RegExp, value: string) => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
const settle = () => act(async () => { await Promise.resolve(); });
const question = () => screen.queryByText('Discard this prep?');
const press = async (name: string) => { click(name); await settle(); };
const escape = async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); await settle(); };
const lazy = () => { step(/^Adventure/); click(/^Lazy prep/); };
const choose = (name: RegExp, value: string) => fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });
const editPlanned = (change: (log: SessionLog) => void) =>
  campaignService._updateState((draft) => { change(draft.campaigns[0].sessionLogs[0]); });
const writeNotes = (words = 'The bell is a lure.') => { step(/^Go Live/); type(/prep notes/i, words); };

beforeEach(() => {
  campaignService._updateState((draft) => {
    draft.campaigns = [structuredClone(CAMPAIGN)];
    draft.activeCampaignId = CAMPAIGN.id;
    draft.appStatus = 'editing';
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear(); // the wizard remembers Lazy prep here
});

describe('closing SessionPrepWizard', () => {
  it.each([
    ['nothing was done', () => {}],
    ['only an adventure was picked', () => click(/The Silent Bell/)],
    ['only lazy prep was turned on', () => click(/lazy prep/i)],
    ['a planned session was resumed and left alone', () => click(/keep prepping/i)],
    ['the picked adventure was picked again', () => { click(/The Silent Bell/); click(/The Silent Bell/); }],
    ['a resumed beat has no title', () => {
      act(() => editPlanned((log) => { log.beats = [{ id: 'beat-1', isCompleted: false } as unknown as Beat]; }));
      click(/keep prepping/i);
    }],
    ['the words typed were cleared again', () => { writeNotes(); type(/prep notes/i, ' '); }],
  ])('closes at once when %s', async (_, prepare) => {
    const onClose = open();
    prepare();
    await press('Close');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each<[string, () => void]>([
    ['prep notes', () => writeNotes()],
    ['a session title', () => { step(/^Go Live/); type(/title/i, 'The long night'); }],
    ['a strong start', () => { click(/lazy prep/i); step(/^Strong Start/); type(/first thing you/i, 'The bell rings.'); }],
    ['a beat', () => { click(/lazy prep/i); step(/^Beats/); type(/add a beat/i, 'The key'); click(/^Add beat$/); }],
    ['a beat not added yet', () => { click(/lazy prep/i); step(/^Beats/); type(/add a beat/i, 'The key'); }],
    ['a clue not added yet', () => { click(/lazy prep/i); step(/^Leads for tonight/); type(/add a clue/i, 'Blue dye'); }],
    ['a plot thread', () => { step(/^Plot Threads/); click(/The Forged Charter/); }],
    ['a loose end picked back up', () => fireEvent.click(screen.getByRole('checkbox', { name: /Who cut the rope/ }))],
    ['a person taken out', () => { click(/The Silent Bell/); step(/^NPCs/); click(/Remove from session: Sexton Orrin/); }],
    ['hand-picked scenes', () => { click(/The Silent Bell/); step(/^Scenes/); click(/The Rope Loft/); }],
  ])('asks first about %s', async (_, prepare) => {
    const onClose = open();
    prepare();
    await press('Close');
    expect(question()).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    await press('Discard');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('asks on Escape and on the first step\'s Cancel, and keeps the words when the GM stays', async () => {
    const onClose = open();
    writeNotes();
    await escape();
    expect(question()).toBeTruthy();
    await press('Keep working');
    expect((screen.getByRole('textbox', { name: /prep notes/i }) as HTMLTextAreaElement).value).toBe('The bell is a lure.');
    step(/^Adventure/);
    await press('Cancel');
    expect(question()).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes at once after Save draft, and asks again about words typed since', async () => {
    const onClose = open();
    writeNotes();
    await press('Save draft');
    await press('Close');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
    type(/prep notes/i, 'The bell is a lure. So is the key.');
    await press('Close');
    expect(question()).toBeTruthy();
  });

  it('keeps hand-picked scenes when the picked adventure is picked again', async () => {
    const onClose = open();
    click(/The Silent Bell/);
    step(/^Scenes/);
    click(/The Rope Loft/);
    step(/^Adventure/);
    click(/The Silent Bell/);
    await press('Close');
    expect(question()).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks on a click outside', async () => {
    open();
    writeNotes();
    const overlay = screen.getByRole('dialog', { name: 'Session Prep Wizard' }).parentElement!;
    fireEvent.mouseDown(overlay);
    fireEvent.mouseUp(overlay);
    fireEvent.click(overlay);
    await settle();
    expect(question()).toBeTruthy();
  });

  it('asks about a beat and a strong start that Save draft left out with lazy prep off', async () => {
    const onClose = open();
    lazy();
    step(/^Strong Start/);
    type(/first thing you/i, 'The bell rings.');
    step(/^Beats/);
    type(/add a beat/i, 'The key');
    click(/^Add beat$/);
    lazy();
    await press('Save draft');
    await press('Close');
    expect(question()).toBeTruthy();
    expect(screen.getByText(/left out the strong start and beats, because lazy prep was off/)).toBeTruthy();
    await press('Keep working');
    lazy();
    await press('Save draft');
    await press('Close');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('asks when a second save took the strong start out of a resumed session again', async () => {
    const onClose = open({ draftSessionId: 'log-planned' });
    lazy();
    step(/^Strong Start/);
    type(/first thing you/i, 'The bell rings.');
    await press('Save draft');
    lazy();
    await press('Save draft');
    await press('Close');
    expect(question()).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('names only what is still missing from the last save, whatever lazy prep is now', async () => {
    open();
    lazy();
    step(/^Strong Start/);
    type(/first thing you/i, 'The bell rings.');
    lazy();
    await press('Save draft');
    lazy();
    await press('Close');
    expect(screen.getByText(/left out the strong start, because lazy prep was off/)).toBeTruthy();
    await press('Keep working');
    step(/^Strong Start/);
    type(/first thing you/i, '');
    writeNotes();
    await press('Close');
    expect(question()).toBeTruthy();
    expect(screen.queryByText(/left out/)).toBeNull();
  });

  it('does not blame the last save for a strong start put back and then written anew', async () => {
    open();
    lazy();
    step(/^Strong Start/);
    type(/first thing you/i, 'The bell rings.');
    lazy();
    await press('Save draft');
    lazy();
    step(/^Strong Start/);
    type(/first thing you/i, '');
    type(/first thing you/i, 'The tide is out.');
    await press('Close');
    expect(question()).toBeTruthy();
    expect(screen.queryByText(/left out/)).toBeNull();
  });

  it('does not blame the last save for a beat added after the ones it left out were removed', async () => {
    const addBeat = (title: string) => { step(/^Beats/); type(/add a beat/i, title); click(/^Add beat$/); };
    open();
    lazy();
    addBeat('The key');
    lazy();
    await press('Save draft');
    lazy();
    addBeat('The rope');
    await press('Close');
    expect(screen.getByText(/left out beats, because lazy prep was off/)).toBeTruthy();
    await press('Keep working');
    fireEvent.click(screen.getAllByRole('button', { name: /remove beat/i })[0]);
    await press('Close');
    expect(question()).toBeTruthy();
    expect(screen.queryByText(/left out/)).toBeNull();
  });

  it('still names the strong start a save left out when the GM has only reworded it since', async () => {
    open();
    lazy();
    step(/^Strong Start/);
    type(/first thing you/i, 'The bell rings.');
    lazy();
    await press('Save draft');
    lazy();
    step(/^Strong Start/);
    type(/first thing you/i, 'The bell rings twice.');
    await press('Close');
    expect(screen.getByText(/left out the strong start, because lazy prep was off/)).toBeTruthy();
  });

  it('asks when the saved session is removed afterwards', async () => {
    const onClose = open();
    writeNotes();
    await press('Save draft');
    act(() => campaignService.deleteSessionLog(campaignService.getActiveCampaign()!.sessionLogs.at(-1)!.id));
    await press('Close');
    expect(question()).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does not blame the last save when the session it wrote is gone', async () => {
    open();
    lazy();
    step(/^Strong Start/);
    type(/first thing you/i, 'The bell rings.');
    lazy();
    await press('Save draft');
    act(() => campaignService.deleteSessionLog(campaignService.getActiveCampaign()!.sessionLogs.at(-1)!.id));
    await press('Close');
    expect(question()).toBeTruthy();
    expect(screen.queryByText(/left out/)).toBeNull();
  });

  it('asks when a save is refused because the session is gone', async () => {
    const onClose = open();
    writeNotes();
    await press('Save draft');
    act(() => campaignService.deleteSessionLog(campaignService.getActiveCampaign()!.sessionLogs.at(-1)!.id));
    await press('Save draft');
    expect(screen.getByRole('alert').textContent).toContain('Your prep is still here');
    await press('Close');
    expect(question()).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('keeps a resumed beat that has no title, and its notes, through a save', async () => {
    editPlanned((log) => { log.beats = [{ id: 'beat-1', isCompleted: false, notes: 'At the quay.' } as unknown as Beat]; });
    open({ draftSessionId: 'log-planned' });
    await press('Save draft');
    expect(campaignService.getActiveCampaign()!.sessionLogs[0].beats).toMatchObject([{ id: 'beat-1', notes: 'At the quay.' }]);
  });

  it('opens a session set free of its adventure on steps that have something in them', () => {
    editPlanned((log) => { log.adventureId = ''; });
    open({ draftSessionId: 'log-planned' });
    const steps = within(screen.getByRole('navigation', { name: /wizard steps/i })).getAllByRole('button').map((step) => step.textContent);
    expect(steps.join()).not.toContain('Scenes');
  });

  it('asks about a change to a resumed session', async () => {
    const onClose = open({ draftSessionId: 'log-planned' });
    writeNotes('Bring the map and the key.');
    await press('Close');
    expect(question()).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks before another session’s prep replaces unsaved prep', async () => {
    open();
    writeNotes();
    step(/^Adventure/);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /keep prepping/i }));
    await settle();
    expect(question()).toBeTruthy();
    await press('Keep working');
    step(/^Go Live/);
    expect((screen.getByRole('textbox', { name: /prep notes/i }) as HTMLTextAreaElement).value).toBe('The bell is a lure.');
    step(/^Adventure/);
    fireEvent.click(screen.getByRole('button', { name: /keep prepping/i }));
    await settle();
    await press('Discard');
    step(/^Go Live/);
    expect((screen.getByRole('textbox', { name: /prep notes/i }) as HTMLTextAreaElement).value).toBe('Bring the map.');
  });
});

describe('scenes picked by hand, when the GM looks at another adventure', () => {
  const pick = (adventure: RegExp) => { step(/^Adventure/); click(adventure); };
  const picked = () => {
    step(/^Scenes/);
    return within(screen.getByRole('dialog', { name: 'Session Prep Wizard' }))
      .getAllByRole('button', { pressed: true }).map((button) => button.textContent);
  };
  const dropLoft = () => { pick(/The Silent Bell/); step(/^Scenes/); click(/The Rope Loft/); };
  const savedScenes = (id: string) =>
    campaignService.getActiveCampaign()!.sessionLogs.find((log) => log.id === id)!.plannedSceneIds;

  it('are there again on the way back, each adventure with its own', () => {
    open();
    dropLoft();
    pick(/The Salt Road/);
    expect(picked()).toEqual([expect.stringContaining('The Toll House')]);
    click(/The Toll House/);
    pick(/The Silent Bell/);
    expect(picked()).toEqual([expect.stringContaining('The Drowned Chapel')]);
    pick(/The Salt Road/);
    step(/^Scenes/);
    expect(screen.queryAllByRole('button', { name: /The Toll House/, pressed: true })).toEqual([]);
  });

  it('are what Save draft keeps after the way back', async () => {
    open({ draftSessionId: 'log-planned' });
    dropLoft();
    pick(/The Salt Road/);
    pick(/The Silent Bell/);
    await press('Save draft');
    expect(savedScenes('log-planned')).toEqual(['sc-1']);
  });

  it('are asked about on Close from the other adventure, until a save settles on it', async () => {
    const onClose = open();
    dropLoft();
    pick(/The Salt Road/);
    await press('Close');
    expect(question()).toBeTruthy();
    await press('Keep working');
    await press('Save draft');
    await press('Close');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('count as unsaved again when the session was saved with the other adventure', async () => {
    const onClose = open();
    dropLoft();
    await press('Save draft');
    pick(/The Salt Road/);
    await press('Save draft');
    pick(/The Silent Bell/);
    expect(picked()).toEqual([expect.stringContaining('The Drowned Chapel')]);
    await press('Close');
    expect(question()).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('come back as the resumed session has them, with nothing to ask', async () => {
    editPlanned((log) => { log.adventureId = 'adv-1'; log.plannedSceneIds = ['sc-2']; });
    const onClose = open({ draftSessionId: 'log-planned' });
    pick(/The Salt Road/);
    pick(/The Silent Bell/);
    expect(picked()).toEqual([expect.stringContaining('The Rope Loft')]);
    await press('Close');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('do not follow the GM into another planned session', async () => {
    open();
    dropLoft();
    pick(/The Salt Road/);
    click(/keep prepping/i);
    await settle();
    await press('Discard');
    pick(/The Silent Bell/);
    expect(picked()).toHaveLength(2);
  });

  it('have nothing to ask about once they are put back as they were', async () => {
    const onClose = open();
    dropLoft();
    pick(/The Salt Road/);
    pick(/The Silent Bell/);
    step(/^Scenes/);
    click(/The Rope Loft/);
    pick(/The Salt Road/);
    await press('Close');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('have nothing to ask about once they are put back with their adventure still shown', async () => {
    const onClose = open();
    dropLoft();
    pick(/The Salt Road/);
    pick(/The Silent Bell/);
    step(/^Scenes/);
    click(/The Rope Loft/);
    await press('Close');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('are asked about when a save replaced them and the GM picks them again', async () => {
    open();
    const swap = () => { step(/^Scenes/); click(/The Drowned Chapel/); click(/The Rope Loft/); };
    dropLoft();
    pick(/The Salt Road/);
    pick(/The Silent Bell/);
    swap();
    await press('Save draft');
    swap();
    pick(/The Salt Road/);
    await press('Close');
    expect(question()).toBeTruthy();
  });

  it('come back as this sitting saved them, with nothing to ask', async () => {
    const onClose = open();
    dropLoft();
    await press('Save draft');
    pick(/The Salt Road/);
    pick(/The Silent Bell/);
    expect(picked()).toEqual([expect.stringContaining('The Drowned Chapel')]);
    await press('Close');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('come back as a session resumed from the list has them, with nothing to ask', async () => {
    editPlanned((log) => { log.adventureId = 'adv-1'; log.plannedSceneIds = ['sc-2']; });
    const onClose = open();
    click(/keep prepping/i);
    pick(/The Salt Road/);
    pick(/The Silent Bell/);
    expect(picked()).toEqual([expect.stringContaining('The Rope Loft')]);
    await press('Close');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('stay settled when the GM only looks at them again after a save', async () => {
    const onClose = open();
    dropLoft();
    pick(/The Salt Road/);
    await press('Save draft');
    pick(/The Silent Bell/);
    pick(/The Salt Road/);
    await press('Close');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('are asked about when they were saved, then changed after a look at the other adventure', async () => {
    open();
    dropLoft();
    pick(/The Salt Road/);
    await press('Save draft');
    pick(/The Silent Bell/);
    step(/^Scenes/);
    click(/The Drowned Chapel/);
    pick(/The Salt Road/);
    await press('Close');
    expect(question()).toBeTruthy();
  });

  it('are asked about when the session that kept them was deleted elsewhere', async () => {
    const onClose = open();
    dropLoft();
    await press('Save draft');
    pick(/no adventure|freeform/i);
    act(() => campaignService.deleteSessionLog(campaignService.getActiveCampaign()!.sessionLogs.at(-1)!.id));
    await press('Close');
    expect(question()).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('are not asked about when their adventure was deleted', async () => {
    const onClose = open();
    dropLoft();
    pick(/The Salt Road/);
    act(() => campaignService.deleteAdventure('adv-1'));
    await press('Close');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('leave out a scene deleted since, and keep one borrowed from another adventure', async () => {
    editPlanned((log) => { log.adventureId = 'adv-1'; log.plannedSceneIds = ['sc-1', 'sc-2', 'sc-3']; });
    const onClose = open({ draftSessionId: 'log-planned' });
    pick(/The Salt Road/);
    act(() => campaignService._updateState((draft) => { draft.campaigns[0].adventures[0].scenes.splice(1, 1); }));
    pick(/The Silent Bell/);
    await press('Close');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
    await press('Save draft');
    expect(savedScenes('log-planned')).toEqual(['sc-1', 'sc-3']);
  });

  it.each([
    ['finished', 'completed', ['The Drowned Chapel']],
    ['still planned', 'planned', ['The Drowned Chapel', 'The Rope Loft']],
  ])('follow the adventure when none were picked by hand and a scene is %s', async (_, status, titles) => {
    act(() => campaignService._updateState((draft) => { draft.campaigns[0].adventures[0].scenes[1].status = 'in-progress'; }));
    const onClose = open();
    pick(/The Silent Bell/);
    pick(/The Salt Road/);
    act(() => campaignService._updateState((draft) => {
      draft.campaigns[0].adventures[0].scenes[1].status = status as 'planned' | 'completed';
    }));
    pick(/The Silent Bell/);
    expect(picked()).toEqual(titles.map((title) => expect.stringContaining(title)));
    await press('Close');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
