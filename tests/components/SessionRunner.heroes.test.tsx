// @vitest-environment jsdom
/**
 * SPEC: who is on the board when a fight opens in the Session Runner (fight/3).
 *
 * 1. The heroes, with the level, AC and HP on their sheets; nobody else until the GM taps them in. A hero added to the
 *    campaign since joins before the fight begins, or with a prepared one; nobody the GM took off comes back.
 * 2. People on stage are one tap away, together or one by one, with their numbers and their traits as a note.
 * 3. A hero hurt in the last fight they were in this session is still hurt, the tracker says so, and one press heals
 *    everyone. A maximum the GM raised at the table comes along. The wounds are the hero's, whatever they are called;
 *    a fight saved before a row kept its hero's id goes by the name, when only one hero has it.
 * 4. HP nobody has written down reads as not known: no down colour, no damage until it is set.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { campaignService } from '@/services/campaignService';
import type { Combatant, PlayerCharacter } from '@/types/index';
import { sheetBuild } from '@/tests/fixtures/build5e/sheetBuild';
import { addHero, addNpc, board, combatTrackerButton, night, showRunner, startNight } from '@/tests/helpers/fightNight';
import { TEST_TIMEOUT } from '@/tests/helpers/waits';
import { createDefaultPlayerCharacter, createDefaultSession } from '@/utils/entityUtils';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
vi.mock(import('@/services/campaignService'), async importOriginal => {
  const mod = await importOriginal();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

afterEach(cleanup);

const tracker = () => screen.getByRole('dialog', { name: 'Combat Tracker' });
const press = (name: string | RegExp) => fireEvent.click(within(tracker()).getByRole('button', { name }));
const field = (label: string) => within(tracker()).getByLabelText<HTMLInputElement>(label);
const names = () => board().map(row => row.name);
const row = (name: string): Combatant => board().find(one => one.name === name)!;

/** A Rogue 3 with a 5.5e sheet: AC 14, 13 HP. */
const rogue = () => addHero('Tamsin Vale', {
  mechanicalBuild: sheetBuild({ classes: [{ id: 'rogue', source: '', name: 'Rogue', level: 3 }], ac: 14, hpMax: 13 }),
});
/** A Fighter 5 whose sheet is only the old statistics page: no AC on it. */
function fighter() {
  const { characterStatistics: stats } = createDefaultPlayerCharacter();
  return addHero('Brannik', { characterStatistics: { ...stats, classes: { charClass: 'Fighter', level: 5 } } });
}

function openNight() {
  const ids = startNight({ encounter: null });
  rogue();
  fighter();
  showRunner(ids.sessionId);
  return ids;
}
const openTracker = () => fireEvent.click(combatTrackerButton());
const closeTracker = () => press('Close combat tracker');

describe('Opening the tracker with nobody fighting', () => {
  it('seats the heroes with the level and AC on their sheets, and rates the fight for them', () => {
    openNight();
    openTracker();
    expect(names()).toEqual(['Tamsin Vale', 'Brannik']);
    expect(row('Tamsin Vale')).toMatchObject({ type: 'pc', level: 3, ac: 14, hp: 13, maxHp: 13 });
    expect(row('Brannik').level).toBe(5);
    expect(row('Brannik').ac).toBeUndefined();
    expect(within(tracker()).queryByLabelText('Party level')).toBeNull();
  });

  it('gives a hero added from the Roster the same numbers', () => {
    openNight();
    openTracker();
    press('Remove Tamsin Vale');
    press('Add Combatant');
    press('Roster');
    press(/^Tamsin Vale/);
    expect(row('Tamsin Vale')).toMatchObject({ level: 3, ac: 14, hp: 13, maxHp: 13 });
  });
});

describe('A hero added after the tracker was first opened', () => {
  const quay = () => {
    const { sessionId } = startNight();
    rogue();
    fighter();
    showRunner(sessionId);
    openTracker();
  };
  const addNadia = () => act(() => void addHero('Nadia'));
  const foes = ['Dock Guard', 'Dock Guard 2', 'Dock Guard 3', 'Vesk'];

  it('joins the heroes who stand ready, once, and nobody the GM took off comes back', () => {
    openNight();
    openTracker();
    press('Remove Brannik');
    closeTracker();
    addNadia();
    openTracker();
    expect(names()).toEqual(['Tamsin Vale', 'Nadia']);
    press('Remove Nadia');
    closeTracker();
    openTracker();
    expect(names()).toEqual(['Tamsin Vale']);
  });

  it('joins the prepared fight as it starts', () => {
    quay();
    press('Remove Brannik');
    addNadia();
    press('Start this fight');
    expect(names()).toEqual(['Tamsin Vale', 'Nadia', ...foes]);
  });

  it('joins with a prepared fight that comes into a running one, whose turn it is staying the same', () => {
    quay();
    act(() => campaignService.updateEncounter({
      ...night().activeEncounter!, round: 2, turnIndex: 1, combatants: [...board(), { ...board()[0], id: 'rat', pcId: undefined, name: 'Rat', type: 'monster' }],
    }));
    addNadia();
    press('Add these foes to the fight');
    expect(names()).toEqual(['Tamsin Vale', 'Brannik', 'Rat', 'Nadia', ...foes]);
    expect(night().activeEncounter).toMatchObject({ round: 2, turnIndex: 1 });
  });

  it('stays out of a fight that is under way when the tracker is only opened', () => {
    openNight();
    openTracker();
    press(/Next Turn/);
    closeTracker();
    const before = night().activeEncounter;
    addNadia();
    openTracker();
    expect(night().activeEncounter).toBe(before);
  });

  it('is not seated twice when the GM already brought them in, from the Roster or by hand', () => {
    openNight();
    openTracker();
    addNadia();
    press('Add Combatant');
    press('Roster');
    press(/^Nadia/);
    press('Manual');
    fireEvent.change(field('New combatant name'), { target: { value: 'Odo' } });
    press('PC');
    press('Add');
    closeTracker();
    act(() => void addHero('Odo'));
    openTracker();
    expect(names()).toEqual(['Tamsin Vale', 'Brannik', 'Nadia', 'Odo']);
    press('More about Nadia');
    press('Remove Nadia');
    closeTracker();
    openTracker();
    expect(names()).not.toContain('Nadia');
  });

  it('is left to the GM on a board saved before it kept who had been seated', () => {
    openNight();
    openTracker();
    closeTracker();
    act(() => campaignService.updateEncounter({ ...night().activeEncounter!, seatedPcIds: undefined }));
    addNadia();
    openTracker();
    expect(names()).toEqual(['Tamsin Vale', 'Brannik']);
  });
});

describe('People on stage', () => {
  const inTheRoom = () => {
    const { guard, sessionId } = startNight({ encounter: null });
    const pell = addNpc('Old Pell', { traits: 'half asleep' });
    addHero('Tamsin Vale');
    campaignService.addNpcToStage(guard);
    campaignService.addNpcToStage(pell);
    showRunner(sessionId);
    openTracker();
    return { guard, pell };
  };

  it('are offered, not seated, and join with their stat block numbers and record', () => {
    const { guard } = inTheRoom();
    expect(names()).toEqual(['Tamsin Vale']);
    press('+ Dock Guard');
    expect(row('Dock Guard')).toMatchObject({ npcId: guard, type: 'monster', ac: 15, hp: 19, maxHp: 19, cr: '1/2' });
    expect(within(tracker()).queryByRole('button', { name: '+ Dock Guard' })).toBeNull();
    expect(within(tracker()).getByRole('button', { name: '+ Old Pell' })).toBeTruthy();
    expect(within(tracker()).queryByRole('button', { name: 'Everyone' })).toBeNull();
  });

  it('all join in one press, keeping their traits as a note', () => {
    const { pell } = inTheRoom();
    press('Everyone');
    expect(names()).toEqual(['Tamsin Vale', 'Dock Guard', 'Old Pell']);
    expect(row('Old Pell')).toMatchObject({ npcId: pell, notes: 'half asleep' });
  });
});

describe('Wounds between fights', () => {
  const fightAndEnd = () => {
    openNight();
    openTracker();
    fireEvent.change(field('HP change amount for Tamsin Vale'), { target: { value: '9' } });
    press('Apply damage to Tamsin Vale');
    press(/End Combat/);
    openTracker();
  };

  it('stay for the rest of the session, are said, and go in one press', () => {
    fightAndEnd();
    expect(row('Tamsin Vale')).toMatchObject({ hp: 4, maxHp: 13 });
    expect(row('Brannik').hp).toBe(row('Brannik').maxHp);
    expect(tracker().textContent).toContain('Still hurt: Tamsin Vale 4 of 13.');
    press('Full HP');
    expect(row('Tamsin Vale').hp).toBe(13);
    expect(tracker().textContent).not.toContain('Still hurt');
  });

  it('are not mentioned again once the fight is under way', () => {
    fightAndEnd();
    press(/Next Turn/);
    expect(tracker().textContent).not.toContain('Still hurt');
    closeTracker();
  });

  it('are gone in a new session', () => {
    fightAndEnd();
    campaignService.endSession();
    const next = campaignService.createSessionLog({ ...createDefaultSession(), title: 'Session 5' })!;
    campaignService.goLive(next);
    cleanup();
    showRunner(next);
    openTracker();
    expect(row('Tamsin Vale')).toMatchObject({ hp: 13, maxHp: 13 });
  });

  it('stay with a hero who sat the next fight out', () => {
    fightAndEnd();
    press('Remove Tamsin Vale');
    press(/End Combat/);
    openTracker();
    expect(row('Tamsin Vale')).toMatchObject({ hp: 4, maxHp: 13 });
    expect(tracker().textContent).toContain('Tamsin Vale 4 of 13');
  });

  it('come with the maximum the GM typed, so the hero can be healed up to it', () => {
    openNight();
    openTracker();
    fireEvent.change(field('Max HP for Tamsin Vale'), { target: { value: '45' } });
    fireEvent.blur(field('Max HP for Tamsin Vale'));
    fireEvent.change(field('HP change amount for Tamsin Vale'), { target: { value: '15' } });
    press('Apply damage to Tamsin Vale');
    press(/End Combat/);
    openTracker();
    expect(row('Tamsin Vale')).toMatchObject({ hp: 30, maxHp: 45 });
    expect(tracker().textContent).toContain('Tamsin Vale 30 of 45');
    fireEvent.change(field('HP change amount for Tamsin Vale'), { target: { value: '10' } });
    press('Apply healing to Tamsin Vale');
    expect(row('Tamsin Vale').hp).toBe(40);
    press(/End Combat/);
    openTracker();
    press('Full HP');
    expect(row('Tamsin Vale')).toMatchObject({ hp: 45, maxHp: 45 });
  });

  const [tamsin, brannik] = [() => night().playerCharacters![0], () => night().playerCharacters![1]];
  const rename = (hero: PlayerCharacter, characterName: string) => act(() => {
    campaignService.updatePlayerCharacter(hero.id, { characterSocial: { ...hero.characterSocial, characterName } });
  });
  /** The fights this session logged, as they were saved before a row kept its hero's id. */
  const forgetIds = () => act(() => {
    const log = night().sessionLogs[0];
    const encounterLog = log.encounterLog.map(fight => ({
      ...fight, combatants: fight.combatants.map(row => ({ ...row, pcId: undefined })),
    }));
    campaignService.updateSessionLog(log.id, { encounterLog });
  });
  /** Ends the first fight, with Tamsin at 4 of 13, and closes the tracker with nobody on the board. */
  const hurtOnce = () => {
    openNight();
    openTracker();
    fireEvent.change(field('HP change amount for Tamsin Vale'), { target: { value: '9' } });
    press('Apply damage to Tamsin Vale');
    press(/End Combat/);
  };
  const hpOf = (hero: PlayerCharacter) => board().filter(one => one.pcId === hero.id).map(one => one.hp);

  it('stay with a hero who is renamed between fights', () => {
    hurtOnce();
    rename(tamsin(), 'Tamsin the Grey');
    openTracker();
    expect(row('Tamsin the Grey')).toMatchObject({ hp: 4, maxHp: 13 });
    expect(tracker().textContent).toContain('Still hurt: Tamsin the Grey 4 of 13.');
  });

  it('stay with the right one of two heroes who share a name', () => {
    hurtOnce();
    rename(brannik(), 'Tamsin Vale');
    openTracker();
    expect(hpOf(tamsin())).toEqual([4]);
    expect(row('Tamsin Vale').pcId).toBe(tamsin().id);
    expect(board().filter(one => one.pcId === brannik().id).every(one => one.hp === one.maxHp)).toBe(true);
  });

  it('come from the Roster\'s row too', () => {
    openNight();
    openTracker();
    press('Remove Tamsin Vale');
    press('Add Combatant');
    press('Roster');
    press(/^Tamsin Vale/);
    expect(row('Tamsin Vale').pcId).toBe(tamsin().id);
  });

  it('go by the name in a fight saved without ids, and are never guessed for two people of one name', () => {
    hurtOnce();
    forgetIds();
    openTracker();
    expect(row('Tamsin Vale').hp).toBe(4);
    press(/End Combat/);
    forgetIds();
    rename(brannik(), 'Tamsin Vale');
    openTracker();
    expect(board().filter(one => one.name === 'Tamsin Vale').every(one => one.hp === one.maxHp)).toBe(true);
  });
});

describe('Someone with no HP on file', () => {
  const pellIsIn = () => {
    const { sessionId } = startNight({ encounter: null });
    campaignService.addNpcToStage(addNpc('Old Pell'));
    showRunner(sessionId);
    openTracker();
    press('+ Old Pell');
  };
  const damage = () => within(tracker()).getByRole<HTMLButtonElement>('button', { name: 'Apply damage to Old Pell' });

  it('has an empty box, takes no damage and says what to do first', () => {
    pellIsIn();
    expect(field('Current HP for Old Pell').value).toBe('');
    expect(field('Current HP for Old Pell').placeholder).toBe('?');
    expect(tracker().textContent).toContain('Set HP first');
    fireEvent.change(field('HP change amount for Old Pell'), { target: { value: '5' } });
    fireEvent.keyDown(field('HP change amount for Old Pell'), { key: 'Enter' });
    expect(damage().disabled).toBe(true);
    expect(row('Old Pell')).toMatchObject({ hp: 0, maxHp: 0 });
  });

  it.each(['Max HP for Old Pell', 'Current HP for Old Pell'])('takes the number typed into %s as full HP', label => {
    pellIsIn();
    for (const value of ['1', '18']) fireEvent.change(field(label), { target: { value } });
    fireEvent.blur(field(label));
    expect(row('Old Pell')).toMatchObject({ hp: 18, maxHp: 18 });
    expect(tracker().textContent).not.toContain('Set HP first');

    fireEvent.change(field('HP change amount for Old Pell'), { target: { value: '30' } });
    fireEvent.click(damage());
    expect(row('Old Pell')).toMatchObject({ hp: 0, maxHp: 18 });
    expect(tracker().textContent).not.toContain('Set HP first');
  });

  it('comes in that way from the hand-typed form too when the HP box is empty', () => {
    pellIsIn();
    press('Add Combatant');
    fireEvent.change(field('New combatant name'), { target: { value: 'Shade' } });
    fireEvent.change(field('HP'), { target: { value: '' } });
    press('Add');
    expect(row('Shade')).toMatchObject({ hp: 0, maxHp: 0 });
    expect(field('Current HP for Shade').value).toBe('');
  });
});

it('keeps an old fight as it was saved', () => {
  const { sessionId } = startNight({ encounter: null });
  const old: Combatant = { id: 'x', name: 'Harbour rat', type: 'monster', initiative: 3, hp: -2, maxHp: 7 };
  campaignService.updateEncounter({ id: 'old', round: 2, turnIndex: 0, combatants: [old] });
  showRunner(sessionId);
  openTracker();
  expect(night().activeEncounter?.combatants).toEqual([old]);
  expect(field('Current HP for Harbour rat').value).toBe('-2');
});
