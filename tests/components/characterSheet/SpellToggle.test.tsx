// @vitest-environment jsdom
/**
 * The Spells tab's toggle (owner, 2026-10-22: "can we just make spells toggleable in the character
 * sheet?"): every spell from 1st level that is not always prepared has a switch on its row; one tick
 * prepares it (or lists it again), counts it in its class's line, and settles the class's open
 * prepared-spell decision, so a prepared caster can lead without a visit to the Decisions tab.
 * The edit lands on the sheet's draft and the whole draft commits, as every sheet edit does.
 * Invented data only (tests/fixtures/build5e/sheetBuild.ts).
 */
import React, { useMemo, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { PlayerCharacter } from '../../../types/index';
import type { MechanicalBuild } from '../../../types/MechanicalBuild';
import { readBuild } from '../../../utils/build5e/readBuild';
import { sheetBuild, sheetPc } from '../../fixtures/build5e/sheetBuild';

const storeState = { campaigns: [], activeCampaignId: null, saveStatus: 'idle', lastSavedAt: null, appStatus: 'editing' };
vi.mock('@/services/campaignService', () => ({
  campaignService: {
    subscribe: () => () => {},
    getState: () => storeState,
    getActiveCampaign: () => undefined,
  },
}));

const { CharacterSheet5e } = await import('../../../components/editors/characterSheet/CharacterSheet5e');
const { ConfirmDialogProvider } = await import('../../../hooks/useConfirmDialog');

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

type Update = (id: string, patch: Partial<PlayerCharacter>) => void;

/** The sheet as the editor hosts it: the PC lives in state and a commit comes back as a new prop. */
function Host({ initial, onUpdate }: { initial: PlayerCharacter; onUpdate: Update }) {
  const [pc, setPc] = useState(initial);
  const build = useMemo(() => readBuild(pc.mechanicalBuild) as MechanicalBuild, [pc.mechanicalBuild]);
  return (
    <ConfirmDialogProvider>
      <CharacterSheet5e
        pc={pc}
        build={build}
        onUpdate={(id, patch) => {
          onUpdate(id, patch);
          setPc((was) => ({ ...was, ...patch }));
        }}
        onDelete={() => {}}
      />
    </ConfirmDialogProvider>
  );
}

function renderSpells(pc: PlayerCharacter = sheetPc()) {
  const onUpdate = vi.fn<Update>();
  render(<Host initial={pc} onUpdate={onUpdate} />);
  fireEvent.click(screen.getByRole('tab', { name: /spells/i }));
  return { onUpdate };
}

const settle = () => act(() => { vi.advanceTimersByTime(400); });
const toggle = (name: string) => screen.getByRole('switch', { name });
const committed = (onUpdate: ReturnType<typeof vi.fn<Update>>): MechanicalBuild => {
  const [, patch] = onUpdate.mock.calls.at(-1)!;
  return patch.mechanicalBuild as MechanicalBuild;
};

describe('the spell toggle on the Spells tab', () => {
  it('has a switch on every spell from 1st level that is not always prepared, and none on a cantrip or an always spell', () => {
    renderSpells();
    expect(toggle('Prepare Shield').getAttribute('aria-checked')).toBe('true');
    expect(toggle('Prepare Magic Missile').getAttribute('aria-checked')).toBe('false');
    expect(toggle('Prepare Moonlit Ward').getAttribute('aria-checked')).toBe('false');
    // Hex is printed twice; only the Warlock's can be toggled, and the class tells the switch from its twin.
    expect(toggle('Prepare Hex (Warlock)').getAttribute('aria-checked')).toBe('false');
    expect(screen.getAllByRole('switch')).toHaveLength(4); // not Fire Bolt (a cantrip), not Hex from Fey Touched (always)
  });

  it('prepares a spell with one tick: the draft commits with the spell prepared and edited', () => {
    const { onUpdate } = renderSpells();
    fireEvent.click(toggle('Prepare Magic Missile'));
    settle();
    const build = committed(onUpdate);
    expect(build.spells.find((s) => s.id === 'bl-spell-3')).toMatchObject({ state: 'prepared', edited: true });
    expect(toggle('Prepare Magic Missile').getAttribute('aria-checked')).toBe('true');
  });

  it('lists a prepared spell again with the next tick', () => {
    const { onUpdate } = renderSpells();
    fireEvent.click(toggle('Prepare Shield'));
    settle();
    expect(committed(onUpdate).spells.find((s) => s.id === 'bl-spell-2')?.state).toBe('listed');
    expect(toggle('Prepare Shield').getAttribute('aria-checked')).toBe('false');
  });

  it('settles the class\'s prepared decision with the first tick, so the caster can lead', () => {
    const { onUpdate } = renderSpells();
    expect(screen.getByText(/choose your prepared spells below/i)).toBeTruthy();
    fireEvent.click(toggle('Prepare Magic Missile'));
    settle();
    const issues = committed(onUpdate).issues;
    expect(issues.find((i) => i.id === 'bl-issue-2')?.status).toBe('settled');
    expect(issues.find((i) => i.id === 'bl-issue-1')?.status).toBe('open'); // nothing else is decided for the owner
    expect(screen.queryByText(/choose your prepared spells below/i)).toBeNull();
  });

  it('says how many of the class\'s spells are prepared, and keeps the count as the ticks change', () => {
    renderSpells();
    const casting = screen.getByRole('region', { name: 'Spellcasting' });
    expect(within(casting).getByText('1 prepared')).toBeTruthy(); // Wizard: Shield
    expect(within(casting).getByText('0 prepared')).toBeTruthy(); // Warlock: Hex is only listed
    fireEvent.click(toggle('Prepare Magic Missile'));
    fireEvent.click(toggle('Prepare Hex (Warlock)'));
    expect(within(casting).getByText('2 prepared')).toBeTruthy();
    expect(within(casting).getByText('1 prepared')).toBeTruthy();
  });

  it('puts no ceiling on the number prepared: the DM and the owner decide, the sheet only counts', () => {
    renderSpells();
    for (const name of ['Prepare Magic Missile', 'Prepare Moonlit Ward']) fireEvent.click(toggle(name));
    const casting = screen.getByRole('region', { name: 'Spellcasting' });
    expect(within(casting).getByText('3 prepared')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the spell filter\'s counts in step', () => {
    renderSpells();
    expect(screen.getByRole('button', { name: /^Listed \(/ }).textContent).toContain('(3)');
    fireEvent.click(toggle('Prepare Magic Missile'));
    expect(screen.getByRole('button', { name: /^Listed \(/ }).textContent).toContain('(2)');
  });

  it('is reachable by keyboard: a switch is a button', () => {
    renderSpells();
    const magicMissile = toggle('Prepare Magic Missile');
    expect(magicMissile.tagName).toBe('BUTTON');
    magicMissile.focus();
    expect(document.activeElement).toBe(magicMissile);
  });

  it('shows no switch on a sheet with no spells', () => {
    renderSpells(sheetPc(sheetBuild({ spells: [] })));
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
  });
});
