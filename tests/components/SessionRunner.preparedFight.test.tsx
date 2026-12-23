// @vitest-environment jsdom
/**
 * SPEC: the fight a GM prepared is on the live scene, one tap from the Combat Tracker (fight/1).
 *
 * 1. The scene shows what is at stake, the foes, the phases with their cues and the place's zones, each with the GM's
 *    words for its ground and its ways. The tracker shows the same words, as they were when the fight started.
 * 2. One press puts the foes on the board with their numbers, the place's zones, the plan and its brief.
 * 3. A fight already running keeps everyone and every zone; the prepared foes join it.
 * 4. Opening the tracker brings no foe by itself; it offers the prepared fight.
 * 5. A fight already fought this session is said to be so, and can be run again.
 * 6. The next scene's fight starts as itself, whether the last one was cleared by hand or left on the board. One that
 *    joins the last fight is kept with it, through a foe taken off, End Combat, Undo and the end of the session.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { campaignService } from '@/services/campaignService';
import {
  addHero, addNpc, board, combatTrackerButton, liveLog, night, quayFight, showRunner, startNight,
} from '@/tests/helpers/fightNight';
import { TEST_TIMEOUT } from '@/tests/helpers/waits';
import { createDefaultScene } from '@/utils/entityUtils';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
vi.mock(import('@/services/campaignService'), async importOriginal => {
  const mod = await importOriginal();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

afterEach(cleanup);

const panel = () => screen.getByRole('region', { name: 'Prepared fight' });
const press = (name: string, within_: HTMLElement = panel()) => fireEvent.click(within(within_).getByRole('button', { name }));
const tracker = () => screen.getByRole('dialog', { name: 'Combat Tracker' });

describe('A prepared fight on the live scene', () => {
  it('reads what the GM wrote: stakes, foes, phases with their cues, twists and zones', () => {
    const { sessionId } = startNight();
    showRunner(sessionId);
    const text = panel().textContent ?? '';
    for (const words of [
      'The lamp goes out', 'The ledger burns if the guards reach the stove.', '3 x Dock Guard, Vesk', 'when the lamp breaks',
      'two more guards come up the ladder', 'A bell rings under the floor.', 'Vesk wants to be caught.', 'Records room', 'Loading dock',
    ]) expect(text).toContain(words);
  });

  it('goes on the board in one press, with every number, the zones and the plan, beside the heroes', () => {
    const { sessionId, sceneId, guard } = startNight();
    addHero('Tamsin Vale');
    showRunner(sessionId);
    press('Start this fight');

    expect(tracker()).toBeTruthy();
    expect(board().filter(row => row.npcId === guard)).toEqual([1, 2, 3].map(() => (
      expect.objectContaining({ type: 'monster', hp: 19, maxHp: 19, ac: 15, cr: '1/2' })
    )));
    expect(board().map(row => row.name)).toEqual(['Tamsin Vale', 'Dock Guard', 'Dock Guard 2', 'Dock Guard 3', 'Vesk']);
    const fight = night().activeEncounter!;
    expect(fight.zones?.map(zone => zone.label)).toEqual(['Records room', 'Loading dock', 'The water']);
    expect(fight).toMatchObject({ sceneId, sessionId, encounterPlan: { title: 'The lamp goes out' } });
    expect(fight.tacticsBrief).toContain('The ledger burns');
  });

  it('names two zones of one name as their place does, on the scene and on the board', () => {
    const { dock, sessionId } = startNight();
    const zones = night().locations.find(place => place.id === dock)!.zones!;
    campaignService.updateLocation(dock, { zones: zones.map((zone, at) => (at < 2 ? { ...zone, label: 'Ledge' } : zone)) });
    showRunner(sessionId);
    expect(panel().textContent).toContain('Ledge (2)');
    press('Start this fight');
    const standsAt = within(tracker()).getByLabelText('Zone for Vesk');
    expect(within(standsAt).getAllByRole('option').map(option => option.textContent)).toEqual([
      'Unassigned', 'Ledge', 'Ledge (2)', 'The water',
    ]);
  });

  describe('the GM\'s words for the zones', () => {
    /** The fight's place, with words for a rope between two of its zones and for a drop into the third. */
    function worded() {
      const night4 = startNight();
      const [records, dock, water] = night().locations.find(place => place.id === night4.dock)!.zones!;
      const zones = [
        {
          ...records, tags: ['high-cover'], ground: 'Up 15 ft, slick', adjacent: [dock.id, water.id],
          ways: [{ to: dock.id, words: 'a 15 ft drop' }, { to: water.id, words: 'a 20 ft dive' }],
        },
        { ...dock, adjacent: [records.id] },
        water,
      ];
      campaignService.updateLocation(night4.dock, { zones });
      return { ...night4, zones };
    }
    /** What is read of each zone, a line for each. */
    const notes = (within_: HTMLElement) => within(within(within_).getByRole('list', { name: 'What the zones are like' }))
      .getAllByRole('listitem').map(zone => [...zone.querySelectorAll('p')].map(line => line.textContent));
    const asTyped = [
      ['Records room (high-cover)', 'Up 15 ft, slick', 'To Loading dock: a 15 ft drop', 'To The water (one way): a 20 ft dive'],
      ['Loading dock', 'From Records room: a 15 ft drop'],
      ['The water', 'From Records room (one way): a 20 ft dive'],
    ];

    it('are read at both ends of a way, for the GM only, on the scene and at the tracker', () => {
      const { sessionId } = worded();
      showRunner(sessionId);
      expect(notes(panel())).toEqual(asTyped);
      expect(panel().textContent).toContain('GM only');
      press('Start this fight');
      const zones = within(tracker()).getByRole('region', { name: 'Encounter zones and tactics brief' });
      expect(notes(zones)).toEqual(asTyped);
      expect(zones.textContent).toContain('GM only');
      expect(within(zones).queryByDisplayValue('Up 15 ft, slick')).toBeNull();
    });

    it('stay as the fight started with them when the place is changed', () => {
      const { sessionId, dock, zones } = worded();
      showRunner(sessionId);
      press('Start this fight');
      act(() => campaignService.updateLocation(dock, { zones: [{ ...zones[0], ground: 'Burnt through', ways: [], adjacent: [] }] }));
      expect(notes(tracker())).toEqual(asTyped);
      expect(night().activeEncounter!.zones).toEqual(zones);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(notes(panel())).toEqual([['Records room (high-cover)', 'Burnt through']]);
    });

    it('go with a zone taken off the fight, and so does every way to it, while the place keeps them', () => {
      const { sessionId, dock, zones } = worded();
      showRunner(sessionId);
      press('Start this fight');
      fireEvent.click(within(tracker()).getByRole('button', { name: 'Remove zone The water' }));
      expect(notes(tracker())).toEqual([asTyped[0].slice(0, 3), asTyped[1]]);
      expect(JSON.stringify(night().activeEncounter!.zones)).not.toContain('water');
      fireEvent.click(within(tracker()).getByRole('button', { name: 'Remove zone Records room' }));
      expect(night().activeEncounter!.zones).toEqual([{ ...zones[1], adjacent: [] }]);
      expect(within(tracker()).queryByRole('list', { name: 'What the zones are like' })).toBeNull();
      expect(night().locations.find(place => place.id === dock)!.zones).toEqual(zones);
    });
  });

  it('is then one press away as the fight that is running, and is never added twice', () => {
    const { sessionId } = startNight();
    showRunner(sessionId);
    press('Start this fight');
    fireEvent.keyDown(document, { key: 'Escape' });
    const before = board();
    press('Open the fight');
    expect(tracker()).toBeTruthy();
    expect(board()).toEqual(before);
  });

  it('joins a fight that is already running without losing anyone, a zone or a wound', () => {
    const { sessionId } = startNight();
    campaignService.updateEncounter({
      id: 'brawl', round: 3, turnIndex: 1, zones: [{ id: 'roof', label: 'Roof', tags: [], adjacent: [], seen: true }],
      combatants: [
        { id: 'a', name: 'Tamsin Vale', type: 'pc', initiative: 12, hp: 4, maxHp: 24 },
        { id: 'b', name: 'Dock Guard', type: 'monster', initiative: 9, hp: 2, maxHp: 19, zoneId: 'roof' },
      ],
    });
    showRunner(sessionId);
    press('Add these foes to the fight');
    expect(board().map(row => [row.name, row.hp])).toEqual([
      ['Tamsin Vale', 4], ['Dock Guard', 2], ['Dock Guard 2', 19], ['Dock Guard 3', 19], ['Dock Guard 4', 19], ['Vesk', 65],
    ]);
    const fight = night().activeEncounter!;
    expect(fight).toMatchObject({ id: 'brawl', round: 3, turnIndex: 1 });
    expect(fight.zones?.map(zone => zone.id)).toEqual(['roof', 'records-room', 'loading-dock', 'water']);
    expect(fight.combatants[1].zoneId).toBe('roof');
  });

  it('comes in only when asked: opening the tracker offers it and adds no foe', () => {
    const { sessionId } = startNight();
    addHero('Tamsin Vale');
    showRunner(sessionId);
    fireEvent.click(combatTrackerButton());
    expect(board().map(row => row.name)).toEqual(['Tamsin Vale']);
    expect(tracker().textContent).toContain('The lamp goes out (3 x Dock Guard, Vesk)');
    press('Start this fight', tracker());
    expect(board()).toHaveLength(5);
    expect(within(tracker()).queryByRole('button', { name: 'Start this fight' })).toBeNull();
  });

  it('says it was fought tonight, and can be run again', () => {
    const { sessionId, sceneId } = startNight();
    showRunner(sessionId);
    press('Start this fight');
    fireEvent.click(within(tracker()).getByRole('button', { name: /End Combat/ }));
    expect(liveLog(sessionId).encounterLog?.[0]).toMatchObject({ sceneId });
    expect(panel().textContent).toContain('Fought this session');
    expect(within(panel()).queryByRole('button', { name: 'Start this fight' })).toBeNull();
    press('Run it again');
    expect(board().filter(row => row.type !== 'pc')).toHaveLength(4);
  });

  it('keeps a fight with the scene it happens in, not the one the tracker was first opened in', () => {
    const { sessionId, sceneId } = startNight();
    addHero('Tamsin Vale');
    showRunner(sessionId);
    fireEvent.click(combatTrackerButton());
    expect(night().activeEncounter?.sceneId).toBe(sceneId);
    fireEvent.keyDown(document, { key: 'Escape' });
    act(() => campaignService.leaveScene({ complete: false }));
    fireEvent.click(combatTrackerButton());
    expect(night().activeEncounter?.sceneId).toBeUndefined();
    expect(board().map(row => row.name)).toEqual(['Tamsin Vale']);
  });

  it('still knows its scene and session after the board is reset', async () => {
    const { sessionId, sceneId } = startNight({ encounter: null });
    addHero('Tamsin Vale');
    showRunner(sessionId);
    fireEvent.click(combatTrackerButton());
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(board()).toEqual([]));
    expect(night().activeEncounter).toMatchObject({ sessionId, sceneId, round: 1 });
  });

  it('reads at the table: the attached plan\'s stakes and cues stay in the tracker', () => {
    const { sessionId } = startNight();
    showRunner(sessionId);
    press('Start this fight');
    const zones = within(tracker()).getByRole('region', { name: 'Encounter zones and tactics brief' });
    expect(zones.textContent).toContain('A bell rings under the floor.');
    expect(zones.textContent).toContain('when the lamp breaks');
  });

  it('still opens for a GM who switched the tracker off by hand', () => {
    const { sessionId } = startNight();
    campaignService.setFeatureOverride('combat-tracker', false);
    showRunner(sessionId);
    press('Start this fight');
    expect(tracker()).toBeTruthy();
  });

  it('is not there when the scene has no fight prepared', () => {
    const { sessionId } = startNight({ encounter: null });
    showRunner(sessionId);
    expect(screen.queryByRole('region', { name: 'Prepared fight' })).toBeNull();
  });
});

describe('The next scene\'s prepared fight', () => {
  const ambush = quayFight({ title: 'Warehouse ambush', stakes: 'The crates.', groups: [{ template: 'Dock Guard', count: 2, side: 'enemies' }], phases: [] });

  /** The quay fight on the board, with the tracker closed; `goOn` enters a second scene with its own fight. */
  const fightAtTheQuay = () => {
    const { sessionId } = startNight();
    addHero('Tamsin Vale');
    const adventureId = campaignService.createFullAdventure({
      title: 'Warehouse', hook: '', theme: '', level: 3, scenes: [{ ...createDefaultScene(), title: 'The warehouse', encounter: ambush }],
    })!;
    const nextId = night().adventures.find(one => one.id === adventureId)!.scenes[0].id;
    showRunner(sessionId);
    press('Start this fight');
    const goOn = () => {
      fireEvent.keyDown(document, { key: 'Escape' });
      act(() => campaignService.enterScene(nextId));
    };
    return { goOn, nextId, sessionId };
  };
  const brief = () => within(tracker()).getByRole('region', { name: 'Encounter zones and tactics brief' }).textContent;

  it('is its own fight once the last one\'s foes were taken off by hand', () => {
    const { goOn, nextId } = fightAtTheQuay();
    act(() => campaignService.updateEncounter({ ...night().activeEncounter!, round: 3 }));
    for (const name of ['Dock Guard', 'Dock Guard 2', 'Dock Guard 3', 'Vesk']) {
      const more = within(tracker()).queryByRole('button', { name: `More about ${name}` });
      if (more) fireEvent.click(more);
      press(`Remove ${name}`, tracker());
    }
    goOn();
    press('Start this fight');
    expect(board().map(row => row.name)).toEqual(['Tamsin Vale', 'Dock Guard', 'Dock Guard 2']);
    expect(night().activeEncounter).toMatchObject({ round: 1, turnIndex: 0, sceneId: nextId });
    expect(brief()).toContain('The crates.');
    expect(brief()).not.toContain('The ledger burns');
    press('End Combat', tracker());
    expect(panel().textContent).toContain('Fought this session');
  });

  it('can join the last one, though the same guards are in both', () => {
    const { goOn } = fightAtTheQuay();
    goOn();
    press('Add these foes to the fight');
    expect(board()).toHaveLength(7);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(within(panel()).getByRole('button', { name: 'Open the fight' })).toBeTruthy();
  });

  describe('once it joined the last one', () => {
    /** Both fights on the board, in the second scene, with one of its guards already dead and taken off. */
    const joined = () => {
      const { goOn, nextId, sessionId } = fightAtTheQuay();
      goOn();
      press('Add these foes to the fight');
      press('More about Dock Guard 5', tracker());
      press('Remove Dock Guard 5', tracker());
      expect(board()).toHaveLength(6);
      return { nextId, sessionId };
    };

    it('is not offered again for a foe taken off, and was fought when the fight ends', () => {
      const { nextId, sessionId } = joined();
      expect(within(tracker()).queryByRole('button', { name: 'Add these foes to the fight' })).toBeNull();
      press('End Combat', tracker());
      expect(liveLog(sessionId).encounterLog[0].joinedSceneIds).toEqual([nextId]);
      expect(panel().textContent).toContain('Fought this session');
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      expect(night().activeEncounter?.joinedSceneIds).toEqual([nextId]);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(within(panel()).getByRole('button', { name: 'Open the fight' })).toBeTruthy();
    });

    it('is kept by a session that ends with the fight running', () => {
      const { nextId, sessionId } = joined();
      act(() => void campaignService.endSession());
      expect(liveLog(sessionId).encounterLog.map(one => one.joinedSceneIds)).toEqual([[nextId]]);
    });

    it('is forgotten with the board', async () => {
      joined();
      press('Reset', tracker());
      fireEvent.click(await screen.findByRole('button', { name: 'Clear' }));
      await waitFor(() => expect(board()).toEqual([]));
      expect(night().activeEncounter).not.toHaveProperty('joinedSceneIds');
      expect(within(tracker()).getByRole('button', { name: 'Start this fight' })).toBeTruthy();
    });
  });
});

describe('The people in a prepared fight', () => {
  it('seats a person once, and keeps a disguise in the GM\'s notes only', () => {
    const encounter = quayFight({ groups: [{ template: 'Vesk', side: 'enemies', disguised: true }, { template: 'Old Pell', side: 'party' }] });
    const { sessionId, vesk } = startNight({ encounter });
    addNpc('Old Pell');
    campaignService.updateEncounter({
      id: 'talk', round: 1, turnIndex: 0,
      combatants: [{ id: 'v', npcId: vesk, name: 'Vesk', type: 'npc', initiative: 0, hp: 30, maxHp: 65 }],
    });
    showRunner(sessionId);
    press('Add these foes to the fight');
    expect(board().map(row => row.name)).toEqual(['Vesk', 'Old Pell']);
    expect(board()[1]).toMatchObject({ ally: true });
    expect(board().some(row => row.hidden)).toBe(false);
  });
});
