// @vitest-environment jsdom
/**
 * CombatTracker — structured combat essentials (roadmap X7 + L5 calculator):
 * AC display/edit, HP delta (damage/heal), condition chips with round
 * durations, and the encounter-difficulty readout. Taking someone out of the
 * fight is one press, away from the row's More and Less, and can be undone.
 */
import React, { useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, render, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Combatant, Encounter, NPC, PlayerCharacter } from '../../types/index';
import { CombatTracker } from '../../components/tools/CombatTracker';
import { ConfirmDialogProvider } from '../../hooks/useConfirmDialog';
import { WAIT } from '../helpers/waits';

const makeCombatant = (id: string, over: Partial<Combatant> = {}): Combatant => ({
    id,
    name: id,
    type: 'monster',
    initiative: 10,
    hp: 20,
    maxHp: 20,
    notes: '',
    ...over,
});

/** Stateful harness so onUpdate round-trips back into the rendered tracker. */
const renderTracker = (initial: Encounter, npcs: NPC[] = []) => {
    const updates: Encounter[] = [];
    const Harness = () => {
        const [enc, setEnc] = useState(initial);
        return (
            <CombatTracker
                encounter={enc}
                onUpdate={next => { updates.push(next); setEnc(next); }}
                campaignNpcs={npcs}
                campaignPcs={[] as PlayerCharacter[]}
            />
        );
    };
    render(<ConfirmDialogProvider><Harness /></ConfirmDialogProvider>);
    return { updates, latest: () => updates[updates.length - 1] };
};

const encounterOf = (combatants: Combatant[], over: Partial<Encounter> = {}): Encounter => ({
    id: 'enc', round: 1, turnIndex: 0, combatants, ...over,
});

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe('AC', () => {
    it('renders the combatant AC and lets the GM edit it', () => {
        const { latest } = renderTracker(encounterOf([makeCombatant('Orc', { ac: 13 })]));
        const ac = screen.getByLabelText('Armor class for Orc') as HTMLInputElement;
        expect(ac.value).toBe('13');

        fireEvent.change(ac, { target: { value: '16' } });
        expect(latest().combatants[0].ac).toBe(16);
        expect((screen.getByLabelText('Armor class for Orc') as HTMLInputElement).value).toBe('16');
    });

    it('renders an empty AC field for legacy combatants without ac, and clears back to undefined', () => {
        const { latest } = renderTracker(encounterOf([makeCombatant('Ghost', { ac: 11 })]));
        const ac = screen.getByLabelText('Armor class for Ghost') as HTMLInputElement;
        fireEvent.change(ac, { target: { value: '' } });
        expect(latest().combatants[0].ac).toBeUndefined();
        expect((screen.getByLabelText('Armor class for Ghost') as HTMLInputElement).value).toBe('');
    });
});

describe('HP delta', () => {
    it('applies typed damage and clears the input', () => {
        const { latest } = renderTracker(encounterOf([makeCombatant('Orc', { hp: 15, maxHp: 15 })]));
        const amount = screen.getByLabelText('HP change amount for Orc') as HTMLInputElement;
        fireEvent.change(amount, { target: { value: '6' } });
        fireEvent.click(screen.getByRole('button', { name: 'Apply damage to Orc' }));
        expect(latest().combatants[0].hp).toBe(9);
        expect(amount.value).toBe('');
    });

    it('clamps damage at 0', () => {
        const { latest } = renderTracker(encounterOf([makeCombatant('Orc', { hp: 4, maxHp: 15 })]));
        fireEvent.change(screen.getByLabelText('HP change amount for Orc'), { target: { value: '30' } });
        fireEvent.click(screen.getByRole('button', { name: 'Apply damage to Orc' }));
        expect(latest().combatants[0].hp).toBe(0);
    });

    it('applies healing capped at max HP', () => {
        const { latest } = renderTracker(encounterOf([makeCombatant('Cleric', { hp: 5, maxHp: 12 })]));
        fireEvent.change(screen.getByLabelText('HP change amount for Cleric'), { target: { value: '10' } });
        fireEvent.click(screen.getByRole('button', { name: 'Apply healing to Cleric' }));
        expect(latest().combatants[0].hp).toBe(12);
    });

    it('Enter applies damage, Shift+Enter heals', () => {
        const { latest } = renderTracker(encounterOf([makeCombatant('Orc', { hp: 10, maxHp: 20 })]));
        const amount = screen.getByLabelText('HP change amount for Orc');
        fireEvent.change(amount, { target: { value: '3' } });
        fireEvent.keyDown(amount, { key: 'Enter' });
        expect(latest().combatants[0].hp).toBe(7);

        fireEvent.change(amount, { target: { value: '5' } });
        fireEvent.keyDown(amount, { key: 'Enter', shiftKey: true });
        expect(latest().combatants[0].hp).toBe(12);
    });

    it('disables the delta buttons until a positive amount is typed', () => {
        const { updates } = renderTracker(encounterOf([makeCombatant('Orc')]));
        const dmg = screen.getByRole('button', { name: 'Apply damage to Orc' }) as HTMLButtonElement;
        expect(dmg.disabled).toBe(true);
        fireEvent.click(dmg);
        expect(updates).toHaveLength(0);
    });

    it('keeps the ±1 steppers', () => {
        const { latest } = renderTracker(encounterOf([makeCombatant('Orc', { hp: 10, maxHp: 20 })]));
        fireEvent.click(screen.getByRole('button', { name: /decrease hp/i }));
        expect(latest().combatants[0].hp).toBe(9);
        fireEvent.click(screen.getByRole('button', { name: /increase hp/i }));
        expect(latest().combatants[0].hp).toBe(10);
    });
});

describe('conditions', () => {
    it('adds a condition chip from the picker and removes it', () => {
        const { latest } = renderTracker(encounterOf([makeCombatant('Orc')]));
        fireEvent.change(screen.getByLabelText('Add condition to Orc'), { target: { value: 'Poisoned' } });

        expect(latest().combatants[0].conditions).toEqual([{ name: 'Poisoned' }]);
        const list = screen.getByRole('list', { name: 'Conditions on Orc' });
        expect(within(list).getByText('Poisoned')).toBeTruthy();
        // Already-applied conditions are not offered again.
        const picker = screen.getByLabelText('Add condition to Orc') as HTMLSelectElement;
        expect(Array.from(picker.options).map(o => o.value)).not.toContain('Poisoned');

        fireEvent.click(screen.getByRole('button', { name: 'Remove Poisoned from Orc' }));
        expect(latest().combatants[0].conditions).toEqual([]);
        expect(within(screen.getByRole('list', { name: 'Conditions on Orc' })).queryByText('Poisoned')).toBeNull();
    });

    it('records a duration and ticks it down when the round advances', () => {
        const { latest } = renderTracker(encounterOf([makeCombatant('Orc'), makeCombatant('Elf')]));
        fireEvent.change(screen.getByLabelText('Condition duration in rounds for Orc'), { target: { value: '2' } });
        fireEvent.change(screen.getByLabelText('Add condition to Orc'), { target: { value: 'Frightened' } });
        expect(latest().combatants[0].conditions).toEqual([{ name: 'Frightened', roundsRemaining: 2 }]);
        expect(screen.getByText(/2 rounds remaining/)).toBeTruthy();

        const next = screen.getByRole('button', { name: /next turn/i });
        fireEvent.click(next); // Orc -> Elf, still round 1
        expect(latest().combatants[0].conditions).toEqual([{ name: 'Frightened', roundsRemaining: 2 }]);
        fireEvent.click(next); // round 2
        expect(latest().round).toBe(2);
        expect(latest().combatants[0].conditions).toEqual([{ name: 'Frightened', roundsRemaining: 1 }]);
        expect(screen.getByText(/1 rounds remaining/)).toBeTruthy();
        fireEvent.click(next);
        fireEvent.click(next); // round 3 — expired
        expect(latest().round).toBe(3);
        expect(latest().combatants[0].conditions).toEqual([]);
        expect(screen.queryByText('Frightened', { selector: 'span' })).toBeNull();
    });

    it('renders conditions already stored on a combatant', () => {
        renderTracker(encounterOf([makeCombatant('Wizard', { conditions: [{ name: 'Concentrating' }, { name: 'Prone', roundsRemaining: 1 }] })]));
        const list = screen.getByRole('list', { name: 'Conditions on Wizard' });
        expect(within(list).getByText('Concentrating')).toBeTruthy();
        expect(within(list).getByText('Prone')).toBeTruthy();
    });
});

describe('encounter difficulty readout', () => {
    it('is hidden when there are no enemies', () => {
        renderTracker(encounterOf([makeCombatant('Hero', { type: 'pc', level: 3 })]));
        expect(screen.queryByRole('region', { name: 'Encounter difficulty' })).toBeNull();
    });

    it('prompts for a CR when enemies lack one', () => {
        renderTracker(encounterOf([makeCombatant('Orc')]));
        expect(screen.getByText(/set a cr on enemies/i)).toBeTruthy();
    });

    it('derives the party from PC levels and rates the fight', () => {
        renderTracker(encounterOf([
            makeCombatant('A', { type: 'pc', level: 3 }),
            makeCombatant('B', { type: 'pc', level: 3 }),
            makeCombatant('C', { type: 'pc', level: 3 }),
            makeCombatant('D', { type: 'pc', level: 3 }),
            makeCombatant('Bugbear', { cr: '1' }),
            makeCombatant('Goblin 1', { cr: '1/4' }),
            makeCombatant('Goblin 2', { cr: '1/4' }),
            makeCombatant('Goblin 3', { cr: '1/4' }),
        ]));
        const readout = screen.getByRole('region', { name: 'Encounter difficulty' });
    expect(within(readout).getByTestId('encounter-difficulty-rating').textContent).toBe('Low');
    expect(readout.textContent).toContain('350');
        expect(readout.textContent).toContain('4 PCs');
        // All PCs have levels → no fallback level input.
        expect(within(readout).queryByLabelText('Party level')).toBeNull();
    });

    it('uses the party size / level inputs when no PCs are in the fight', () => {
        renderTracker(encounterOf([makeCombatant('Ogre', { cr: '2' })]));
        const readout = screen.getByRole('region', { name: 'Encounter difficulty' });
    // Default party: 4 × level 1 → High budget 400, ogre = 450 XP.
    expect(within(readout).getByTestId('encounter-difficulty-rating').textContent).toBe('Beyond High');

        fireEvent.change(within(readout).getByLabelText('Party level'), { target: { value: '5' } });
    expect(within(readout).getByTestId('encounter-difficulty-rating').textContent).toBe('Low');

        fireEvent.change(within(readout).getByLabelText('Party level'), { target: { value: '2' } });
        fireEvent.change(within(readout).getByLabelText('Party size'), { target: { value: '2' } });
    // 2 × level 2: Low 200, Moderate 300, High 400; the ogre alone is 450 XP.
    expect(within(readout).getByTestId('encounter-difficulty-rating').textContent).toBe('Beyond High');
    });

    it('updates when a CR is typed on a combatant', () => {
        const { latest } = renderTracker(encounterOf([makeCombatant('Orc')]));
        fireEvent.change(screen.getByLabelText('Challenge rating for Orc'), { target: { value: '1/2' } });
        expect(latest().combatants[0].cr).toBe('1/2');
        expect(screen.getByRole('region', { name: 'Encounter difficulty' })).toBeTruthy();
    });
});

describe("encounter difficulty readout: the party's side", () => {
  it("counts only foes once the GM marks a helper as on the party's side, and he keeps his turn", () => {
    const { latest } = renderTracker(encounterOf([
      makeCombatant('Sentry', { cr: '1/2', initiative: 14 }),
      makeCombatant('Watchkeeper', { type: 'npc', cr: '2', initiative: 9 }),
    ]));
    const readout = () => screen.getByRole('region', { name: 'Encounter difficulty' });
    const rating = () => within(readout()).getByTestId('encounter-difficulty-rating').textContent;
    const foes = () => within(readout()).getByTestId('encounter-difficulty-foes').textContent;
    const leftOut = () => within(readout()).queryByTestId('encounter-difficulty-left-out')?.textContent ?? null;
    // Default party of 4 at level 1 (High 400): both counted, 550 XP.
    expect(rating()).toBe('Beyond High');
    expect(foes()).toContain('Sentry (CR 1/2), Watchkeeper (CR 2)');
    expect(leftOut()).toBeNull();

    const mark = screen.getByLabelText("Party's side: Watchkeeper") as HTMLInputElement;
    fireEvent.click(mark);
    expect(latest().combatants[1].ally).toBe(true);
    expect(mark.checked).toBe(true);
    // Only the sentry: 100 XP, Low for four level-1 characters.
    expect(rating()).toBe('Low');
    expect(foes()).toContain('Sentry (CR 1/2)');
    expect(foes()).not.toContain('Watchkeeper');
    expect(leftOut()).toContain('Watchkeeper');
    const before = readout().textContent;

    fireEvent.change(screen.getByLabelText('Challenge rating for Watchkeeper'), { target: { value: '' } });
    expect(latest().combatants[1].cr).toBeUndefined();
    expect(readout().textContent).toBe(before);

    // He is still in the order and gets his turn after the sentry.
    fireEvent.click(screen.getByRole('button', { name: /next turn/i }));
    const active = screen.getAllByRole('listitem').find(li => li.getAttribute('aria-current') === 'step');
    expect((within(active as HTMLElement).getByLabelText('Combatant name') as HTMLInputElement).value).toBe('Watchkeeper');

    fireEvent.click(screen.getByLabelText("Party's side: Watchkeeper"));
    expect(latest().combatants[1].ally).toBeUndefined();
    expect(leftOut()).toBeNull();
  });

  it('names the foes it could not count', () => {
    renderTracker(encounterOf([makeCombatant('Vesk', { cr: '2' }), makeCombatant('Thug'), makeCombatant('Mara', { type: 'npc', ally: true })]));
    const uncounted = () => screen.queryByTestId('encounter-difficulty-uncounted')?.textContent ?? null;
    expect(uncounted()).toContain('Thug');
    expect(uncounted()).not.toMatch(/Vesk|Mara/);
    fireEvent.change(screen.getByLabelText('Challenge rating for Thug'), { target: { value: '1/2' } });
    expect(uncounted()).toBeNull();
  });

  it("offers the party's side mark on NPCs and monsters, not on player characters", () => {
    renderTracker(encounterOf([
      makeCombatant('Hero', { type: 'pc', level: 2 }),
      makeCombatant('Courier', { type: 'npc' }),
      makeCombatant('Hound'),
    ]));
    expect(screen.queryByLabelText("Party's side: Hero")).toBeNull();
    expect(screen.getByLabelText("Party's side: Courier")).toBeTruthy();
    expect(screen.getByLabelText("Party's side: Hound")).toBeTruthy();
  });

  it('names a blank combatant "Unnamed" on its mark and on the difficulty line alike', () => {
    renderTracker(encounterOf([
      makeCombatant('Sentry', { cr: '1/2' }),
      makeCombatant('', { id: 'blank', type: 'npc', ally: true }),
    ]));
    expect((screen.getByLabelText("Party's side: Unnamed") as HTMLInputElement).checked).toBe(true);
    const readout = screen.getByRole('region', { name: 'Encounter difficulty' });
    expect(within(readout).getByTestId('encounter-difficulty-left-out').textContent).toContain('Unnamed');
  });
});

describe('roster add', () => {
    it('pulls HP / AC / CR from an NPC stat string', () => {
        const npc = { id: 'n1', name: 'Captain Vex', stats: 'AC 16, HP 58, CR 3' } as NPC;
        const { latest } = renderTracker(encounterOf([]), [npc]);
        fireEvent.click(screen.getByRole('button', { name: /add combatant/i }));
        fireEvent.click(screen.getByRole('button', { name: 'Roster' }));
        fireEvent.click(screen.getByRole('button', { name: /captain vex/i }));
        expect(latest().combatants[0]).toMatchObject({ name: 'Captain Vex', hp: 58, maxHp: 58, ac: 16, cr: '3' });
        expect((screen.getByLabelText('Armor class for Captain Vex') as HTMLInputElement).value).toBe('16');
    });

  it('says when a person has no HP on file, and adds them without inventing any', () => {
    const { latest } = renderTracker(encounterOf([]), [{ id: 'n1', name: 'Old Pell', stats: '' } as NPC]);
    fireEvent.click(screen.getByRole('button', { name: /add combatant/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Roster' }));
    fireEvent.click(screen.getByRole('button', { name: /old pell.*hp not on file/i }));
    expect(latest().combatants[0]).toMatchObject({ npcId: 'n1', hp: 0, maxHp: 0 });
  });
});

describe('taking someone out of the fight', () => {
  const crowd = (...names: string[]) => encounterOf(names.map(name => makeCombatant(name)));
  const row = (name: string) => screen.getByDisplayValue(name).closest('li') as HTMLElement;
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const names = (encounter: Encounter) => encounter.combatants.map(one => one.name);

  it('keeps More and Less at the end of the row, so a second press there never removes anyone', () => {
    const { updates } = renderTracker(crowd('Rat', 'Guard', 'Vesk', 'Pell'));
    const lastOfNameLine = () => {
      const fold = within(row('Vesk')).getByRole('button', { name: /^(More|Less) about Vesk$/ });
      return fold.parentElement?.lastElementChild === fold;
    };
    expect(lastOfNameLine()).toBe(true);
    press('More about Vesk');
    expect(within(row('Vesk')).getByRole('button', { name: 'Remove Vesk' })).toBeTruthy();
    expect(lastOfNameLine()).toBe(true);
    expect(updates).toHaveLength(0);
  });

  it('puts them back where they were, in the fight as it is now', () => {
    const guard = makeCombatant('Guard', { hp: 7, notes: 'limps', conditions: [{ name: 'Prone' }] });
    const { latest } = renderTracker(encounterOf([makeCombatant('Rat'), guard, makeCombatant('Vesk')]));
    press('Remove Guard');
    expect(names(latest())).toEqual(['Rat', 'Vesk']);
    fireEvent.change(screen.getByLabelText('HP change amount for Vesk'), { target: { value: '6' } });
    press('Apply damage to Vesk');
    press('Undo');
    expect(names(latest())).toEqual(['Rat', 'Guard', 'Vesk']);
    expect(latest().combatants[1]).toEqual(guard);
    expect(latest().combatants[2].hp).toBe(14);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('gives several back one at a time, the last one out first', () => {
    const { latest } = renderTracker(crowd('Rat', 'Guard', 'Vesk'));
    press('Remove Guard');
    press('Remove Rat');
    press('Undo');
    expect(names(latest())).toEqual(['Rat', 'Vesk']);
    press('Undo');
    expect(names(latest())).toEqual(['Rat', 'Guard', 'Vesk']);
  });

  it('gives the turn back to whoever was up, unless the fight has moved on', () => {
    const up = (encounter: Encounter) => encounter.combatants[encounter.turnIndex].name;
    const { latest } = renderTracker(encounterOf([makeCombatant('Rat'), makeCombatant('Guard'), makeCombatant('Vesk')], { turnIndex: 1 }));
    press('Remove Guard');
    expect(up(latest())).toBe('Vesk');
    press('Undo');
    expect(up(latest())).toBe('Guard');
    press('Remove Guard');
    press('Next Turn');
    expect(up(latest())).toBe('Rat');
    press('Undo');
    expect([up(latest()), latest().round]).toEqual(['Rat', 2]);
  });

  it('offers it for ten seconds, and never for a board that was reset', async () => {
    vi.useFakeTimers();
    try {
      renderTracker(crowd('Rat', 'Guard'));
      press('Remove Guard');
      act(() => void vi.advanceTimersByTime(9_000));
      expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
      act(() => void vi.advanceTimersByTime(2_000));
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
    press('Remove Rat');
    press('Reset');
    fireEvent.click(await screen.findByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull(), WAIT);
  });
});

describe('zones and tactics brief panel', () => {
    it('renders safely when zones and encounterPlan are omitted, and supports adding, assigning, and removing zones', () => {
        const { latest } = renderTracker(
            encounterOf([
                makeCombatant('Rowan', { type: 'pc', level: 3 }),
                makeCombatant('sniper-1', { name: '', hidden: true }),
            ]),
        );

        const panel = screen.getByRole('region', { name: 'Encounter zones and tactics brief' });
        expect(within(panel).getByText(/no zones set/i)).toBeTruthy();

        const zoneInput = within(panel).getByLabelText('New encounter zone') as HTMLInputElement;
        fireEvent.change(zoneInput, { target: { value: 'Rafters' } });
        fireEvent.keyDown(zoneInput, { key: 'Enter' });
        expect(latest().zones?.map(z => z.id)).toEqual(['rafters']);
        expect(zoneInput.value).toBe('');

        // Hidden / unnamed combatant gets accessible fallback label and (hidden) GM tag
        const rowanSelect = within(panel).getByLabelText('Zone for Rowan') as HTMLSelectElement;
        const hiddenSelect = within(panel).getByLabelText('Zone for Unnamed combatant') as HTMLSelectElement;
        expect(panel.textContent).toContain('Unnamed combatant (hidden)');

        fireEvent.change(rowanSelect, { target: { value: 'rafters' } });
        expect(latest().combatants[0].zoneId).toBe('rafters');
        expect(hiddenSelect.value).toBe('');

        // Tactics brief updates cleanly
        const briefInput = within(panel).getByLabelText('Encounter tactics brief') as HTMLInputElement;
        fireEvent.change(briefInput, { target: { value: 'Hold the pier until round 3' } });
        expect(latest().tacticsBrief).toBe('Hold the pier until round 3');

        // Removing the zone clears combatant assignment
        fireEvent.click(within(panel).getByRole('button', { name: 'Remove zone Rafters' }));
        expect(latest().zones).toEqual([]);
        expect(latest().combatants[0].zoneId).toBeUndefined();
    });
});
