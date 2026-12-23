// @vitest-environment jsdom
/**
 * Plan S9a: editing the Sheet tab. Abilities, saves, skills, the combat numbers and the
 * proficiency lists are editable; a live check can be dismissed (and shown again). Every edit
 * applies to a local draft and the whole draft commits, debounced, as
 * `onUpdate(pc.id, { mechanicalBuild })`. Invented data only (tests/fixtures/build5e/sheetBuild.ts).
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

function renderSheet(pc: PlayerCharacter = sheetPc()) {
  const onUpdate = vi.fn<Update>();
  const view = render(<Host initial={pc} onUpdate={onUpdate} />);
  return { onUpdate, ...view };
}

/** A sheet whose commits go nowhere: the prop never changes, as in a store that has not answered yet. */
function renderStaticSheet(pc: PlayerCharacter = sheetPc()) {
  const onUpdate = vi.fn<Update>();
  const build = readBuild(pc.mechanicalBuild) as MechanicalBuild;
  const ui = (p: PlayerCharacter, b: MechanicalBuild) => (
    <ConfirmDialogProvider>
      <CharacterSheet5e pc={p} build={b} onUpdate={onUpdate} onDelete={() => {}} />
    </ConfirmDialogProvider>
  );
  const view = render(ui(pc, build));
  return { onUpdate, rerenderWith: (p: PlayerCharacter) => view.rerender(ui(p, readBuild(p.mechanicalBuild) as MechanicalBuild)) };
}

const settle = () => act(() => { vi.advanceTimersByTime(400); });
const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const open = (name: RegExp | string) => fireEvent.click(screen.getByRole('tab', { name }));
const panel = (name: string) => screen.getByRole('region', { name });
const committed = (onUpdate: ReturnType<typeof vi.fn<Update>>, call = -1): MechanicalBuild => {
  const calls = onUpdate.mock.calls;
  const [, patch] = calls.at(call)!;
  return patch.mechanicalBuild as MechanicalBuild;
};
const abilityCard = (abbr: string) => within(panel('Ability scores')).getByText(abbr).closest('[data-ability]') as HTMLElement;

describe('ability scores', () => {
  it('shows each score in a field and edits it, with the modifier and save following at once', () => {
    renderSheet();
    expect(input('Strength score').value).toBe('8');
    type('Strength score', '18');
    const str = abilityCard('STR');
    // 18 is +4; the Strength save is not proficient, so it is +4 too.
    expect(within(str).getByText('+4')).toBeTruthy();
    expect(within(str).getByText('Save +4')).toBeTruthy();
  });

  it('commits the new score in the whole build, once, after the debounce', () => {
    const { onUpdate } = renderSheet();
    type('Strength score', '18');
    expect(onUpdate).not.toHaveBeenCalled();
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0]).toBe('pc-sheet-1');
    expect(Object.keys(onUpdate.mock.calls[0][1])).toEqual(['mechanicalBuild']);
    expect(committed(onUpdate)).toEqual({ ...sheetBuild(), abilities: { ...sheetBuild().abilities, str: 18 } });
  });

  it('lets the field be cleared and retyped, committing only the numbers it accepts', () => {
    const { onUpdate } = renderSheet();
    const field = input('Strength score');
    type('Strength score', '');
    expect(field.value).toBe('');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    type('Strength score', '1');
    type('Strength score', '14');
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(committed(onUpdate).abilities.str).toBe(14);
    expect(field.getAttribute('aria-invalid')).toBeNull();
  });

  it('does not take a score outside 1 to 30, or text, and puts the last good score back on leaving the field', () => {
    const { onUpdate } = renderSheet();
    const field = input('Strength score');
    for (const bad of ['0', '31', 'abc', '1.5']) {
      type('Strength score', bad);
      expect(field.value).toBe(bad);
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(within(abilityCard('STR')).getByText('-1')).toBeTruthy();
    }
    fireEvent.blur(field);
    expect(field.value).toBe('8');
    expect(field.getAttribute('aria-invalid')).toBeNull();
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  // The owner types key by key, and each valid prefix commits as it goes. An entry that ends out of range
  // must leave the number the field had before the owner began, never the last prefix that fit.
  it.each([
    ['Strength score', '3', '35', 8, (b: MechanicalBuild) => b.abilities.str],
    ['Armor class', '10', '100', 12, (b: MechanicalBuild) => b.ac],
    ['Hit point maximum', '1000', '10000', 22, (b: MechanicalBuild) => b.hpMax],
  ] as const)('puts the number from before back when %s is typed out of range key by key (%s then %s)', (label, prefix, whole, before, read) => {
    const { onUpdate } = renderSheet();
    const field = input(label);
    fireEvent.focus(field);
    type(label, prefix);
    expect(field.getAttribute('aria-invalid')).toBeNull();
    type(label, whole);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    fireEvent.blur(field);
    expect(field.value).toBe(String(before));
    expect(field.getAttribute('aria-invalid')).toBeNull();
    settle();
    expect(onUpdate).toHaveBeenCalled();
    expect(read(committed(onUpdate))).toBe(before);
  });

  it('puts the number from before back even when the prefix was committed before the entry went out of range', () => {
    const { onUpdate } = renderSheet();
    const field = input('Strength score');
    fireEvent.focus(field);
    type('Strength score', '3');
    settle();
    expect(committed(onUpdate).abilities.str).toBe(3);
    type('Strength score', '35');
    fireEvent.blur(field);
    settle();
    expect(field.value).toBe('8');
    expect(committed(onUpdate).abilities.str).toBe(8);
  });

  it('puts the number from before back when the field is cleared after a prefix was committed', () => {
    const { onUpdate } = renderSheet();
    const field = input('Armor class');
    fireEvent.focus(field);
    type('Armor class', '1');
    type('Armor class', '');
    fireEvent.blur(field);
    settle();
    expect(field.value).toBe('12');
    expect(committed(onUpdate).ac).toBe(12);
  });

  it('keeps an entry that ends in range, and commits nothing when an invalid entry never committed a prefix', () => {
    const { onUpdate } = renderSheet();
    const strength = input('Strength score');
    fireEvent.focus(strength);
    type('Strength score', '1');
    type('Strength score', '14');
    fireEvent.blur(strength);
    expect(strength.value).toBe('14');
    settle();
    expect(committed(onUpdate).abilities.str).toBe(14);

    onUpdate.mockClear();
    const ac = input('Armor class');
    fireEvent.focus(ac);
    type('Armor class', '100');
    fireEvent.blur(ac);
    expect(ac.value).toBe('12');
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('does not carry a committed prefix over to the next time the owner enters the field', () => {
    const { onUpdate } = renderSheet();
    const field = input('Strength score');
    fireEvent.focus(field);
    type('Strength score', '18');
    fireEvent.blur(field);
    settle();
    onUpdate.mockClear();
    // Second visit: the field starts from 18; an invalid entry that commits nothing leaves it there.
    fireEvent.focus(field);
    type('Strength score', '99');
    fireEvent.blur(field);
    settle();
    expect(field.value).toBe('18');
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('says what a field takes, in words, while what is typed is not accepted', () => {
    renderSheet();
    const field = input('Strength score');
    expect(screen.queryByText('Use 1 to 30')).toBeNull();
    expect(field.getAttribute('aria-describedby')).toBeNull();
    type('Strength score', '31');
    const hint = screen.getByText('Use 1 to 30');
    expect(field.getAttribute('aria-describedby')).toBe(hint.id);
    type('Strength score', '20');
    expect(screen.queryByText('Use 1 to 30')).toBeNull();
    type('Armor class', '100');
    expect(screen.getByText('Use 0 to 99')).toBeTruthy();
  });

  it('selects the whole score on entering the field, so a new number replaces it', () => {
    renderSheet();
    const field = input('Strength score');
    fireEvent.focus(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 1]);
  });

  it('turns the PDF mark on and off with the score it compares', () => {
    renderSheet();
    const int = abilityCard('INT');
    expect(within(int).getByText('PDF +4')).toBeTruthy();
    type('Intelligence score', '18');
    expect(within(abilityCard('INT')).queryByText(/^PDF/)).toBeNull();
    expect(within(abilityCard('INT')).getByText('+4')).toBeTruthy();
  });
});

describe('saving throws', () => {
  it('toggles save proficiency, and the save follows', () => {
    const { onUpdate } = renderSheet();
    const box = screen.getByLabelText('Strength saving throw proficiency') as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(screen.getByLabelText('Intelligence saving throw proficiency')).toHaveProperty('checked', true);
    fireEvent.click(box);
    // -1 + proficiency bonus +2.
    expect(within(abilityCard('STR')).getByText('Save +1')).toBeTruthy();
    settle();
    expect(committed(onUpdate).saves).toEqual({ ...sheetBuild().saves, str: true });
    fireEvent.click(screen.getByLabelText('Intelligence saving throw proficiency'));
    settle();
    expect(committed(onUpdate).saves).toEqual({ ...sheetBuild().saves, str: true, int: false });
  });
});

describe('skills', () => {
  it('shows how each skill is held, and sets it to any of the four levels', () => {
    const { onUpdate } = renderSheet();
    const stealth = screen.getByLabelText('Stealth proficiency') as HTMLSelectElement;
    expect(stealth.value).toBe('none');
    expect((screen.getByLabelText('History proficiency') as HTMLSelectElement).value).toBe('expertise');
    expect(within(stealth.closest('li') as HTMLElement).getByText('+2')).toBeTruthy();
    const levels = Array.from(stealth.options).map((o) => o.value);
    expect(levels).toEqual(['none', 'half', 'proficient', 'expertise']);

    fireEvent.change(stealth, { target: { value: 'expertise' } });
    // Dexterity +2 and double the +2 proficiency bonus.
    expect(within(stealth.closest('li') as HTMLElement).getByText('+6')).toBeTruthy();
    settle();
    expect(committed(onUpdate).skills.stealth).toBe('expertise');
    expect(committed(onUpdate).skills.arcana).toBe('proficient');
  });
});

describe('combat numbers', () => {
  it('edits armor class and the hit point maximum as numbers', () => {
    const { onUpdate } = renderSheet();
    expect(input('Armor class').value).toBe('12');
    expect(input('Hit point maximum').value).toBe('22');
    type('Armor class', '17');
    type('Hit point maximum', '41');
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(committed(onUpdate)).toMatchObject({ ac: 17, hpMax: 41 });
  });

  it('refuses a negative or non-numeric armor class and hit point maximum', () => {
    const { onUpdate } = renderSheet();
    for (const label of ['Armor class', 'Hit point maximum']) {
      for (const bad of ['-1', 'x', '']) type(label, bad);
    }
    settle();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('edits speed and hit dice as text', () => {
    const { onUpdate } = renderSheet();
    expect(input('Speed').value).toBe('30 ft.');
    expect(input('Hit dice').value).toBe('3d6 + 1d8');
    type('Speed', '35 ft., fly 30 ft.');
    type('Hit dice', '4d8');
    settle();
    expect(committed(onUpdate)).toMatchObject({ speed: '35 ft., fly 30 ft.', hitDice: '4d8' });
  });

  it('edits experience, and removes it when it is cleared', () => {
    const { onUpdate } = renderSheet();
    expect(input('Experience').value).toBe('2700 XP');
    type('Experience', '6500 XP');
    settle();
    expect(committed(onUpdate).xp).toBe('6500 XP');
    type('Experience', '');
    settle();
    expect('xp' in committed(onUpdate)).toBe(false);
  });

  it('offers an experience field to a build that has none', () => {
    const { onUpdate } = renderSheet(sheetPc(sheetBuild({ xp: undefined })));
    expect(input('Experience').value).toBe('');
    type('Experience', '300 XP');
    settle();
    expect(committed(onUpdate).xp).toBe('300 XP');
  });

  it('shows initiative and the proficiency bonus as results, not fields', () => {
    renderSheet();
    const combat = within(panel('Combat'));
    expect(combat.queryByLabelText('Initiative')).toBeNull();
    expect(combat.queryByLabelText('Proficiency bonus')).toBeNull();
    expect(combat.getByText('Initiative').parentElement!.textContent).toContain('+2');
    type('Dexterity score', '18');
    expect(combat.getByText('Initiative').parentElement!.textContent).toContain('+4');
  });
});

describe('senses, defenses and proficiencies', () => {
  const lists: [label: string, read: (b: MechanicalBuild) => string[]][] = [
    ['Senses', (b) => b.senses],
    ['Defenses', (b) => b.defenses],
    ['Armor', (b) => b.proficiencies.armor],
    ['Weapons', (b) => b.proficiencies.weapons],
    ['Tools', (b) => b.proficiencies.tools],
    ['Languages', (b) => b.proficiencies.languages],
  ];

  it('shows each list one item to a line', () => {
    renderSheet();
    expect(input('Languages').value).toBe('Common\nPrimordial');
    expect(input('Senses').value).toBe('Passive Perception 11');
    expect(input('Armor').value).toBe('Light armor');
  });

  it.each(lists)('commits an edited %s list: trimmed, one item per line, blank lines dropped', (label, read) => {
    const { onUpdate } = renderSheet();
    type(label, '  First thing \n\n Second thing\n');
    settle();
    expect(read(committed(onUpdate))).toEqual(['First thing', 'Second thing']);
  });

  it('leaves the other lists as they were', () => {
    const { onUpdate } = renderSheet();
    type('Tools', 'Thieves’ tools');
    settle();
    const sent = committed(onUpdate);
    expect(sent.proficiencies).toEqual({ ...sheetBuild().proficiencies, tools: ['Thieves’ tools'] });
    expect(sent.senses).toEqual(sheetBuild().senses);
  });

  it('keeps what is typed, blank lines included, while the owner is still writing', () => {
    renderSheet();
    const field = input('Languages');
    type('Languages', 'Common\nPrimordial\n');
    settle();
    expect(field.value).toBe('Common\nPrimordial\n');
    type('Languages', 'Common\nPrimordial\n\nSylvan');
    settle();
    expect(field.value).toBe('Common\nPrimordial\n\nSylvan');
  });

  it('can empty a list', () => {
    const { onUpdate } = renderSheet();
    type('Languages', '');
    settle();
    expect(committed(onUpdate).proficiencies.languages).toEqual([]);
  });

  it('shows the cleaned list again on leaving the field', () => {
    renderSheet();
    const field = input('Languages');
    type('Languages', ' Common \n\n Sylvan ');
    fireEvent.blur(field);
    expect(field.value).toBe('Common\nSylvan');
  });
});

describe('quick edits and the character they were typed for', () => {
  it('keeps both of two edits made inside the debounce, whatever the prop still says', () => {
    const { onUpdate } = renderStaticSheet();
    type('Armor class', '17');
    act(() => { vi.advanceTimersByTime(200); });
    type('Strength score', '18');
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(committed(onUpdate)).toMatchObject({ ac: 17, abilities: { ...sheetBuild().abilities, str: 18 } });
  });

  it('keeps an edit made after a commit on top of the commit, as the store hands it back', () => {
    const { onUpdate } = renderSheet();
    type('Armor class', '17');
    settle();
    type('Hit point maximum', '30');
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(2);
    expect(committed(onUpdate)).toMatchObject({ ac: 17, hpMax: 30 });
  });

  it('commits an edit against the character it was typed for, though the sheet moves to another before it is sent', () => {
    const first = sheetPc();
    const second = sheetPc(sheetBuild({ ac: 15, hpMax: 60 }), { id: 'pc-sheet-2' });
    const { onUpdate, rerenderWith } = renderStaticSheet(first);
    type('Armor class', '19');
    rerenderWith(second);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0]).toBe('pc-sheet-1');
    expect(committed(onUpdate)).toEqual({ ...sheetBuild(), ac: 19, printed: { ...sheetBuild().printed, ac: 19 } });
    // The sheet shows the second character as stored.
    expect(input('Armor class').value).toBe('15');
    expect(input('Hit point maximum').value).toBe('60');
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    type('Hit point maximum', '61');
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(2);
    expect(onUpdate.mock.calls[1][0]).toBe('pc-sheet-2');
    expect(committed(onUpdate)).toEqual({ ...sheetBuild({ ac: 15, hpMax: 60 }), hpMax: 61 });
  });

  it('does not show a half-typed field from the last character on the next', () => {
    const { rerenderWith } = renderStaticSheet();
    type('Strength score', '');
    rerenderWith(sheetPc(sheetBuild(), { id: 'pc-sheet-2' }));
    expect(input('Strength score').value).toBe('8');
    expect(input('Strength score').getAttribute('aria-invalid')).toBeNull();
  });

  it('commits a pending edit when the sheet closes', () => {
    const { onUpdate, unmount } = renderSheet();
    type('Armor class', '17');
    unmount();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(committed(onUpdate).ac).toBe(17);
  });

  it('leaves the Story tab\'s own commits to it, and sends no build with them', () => {
    const { onUpdate } = renderSheet();
    open('Story');
    const name = screen.getByLabelText('Character name');
    fireEvent.change(name, { target: { value: 'Wren Test' } });
    fireEvent.blur(name);
    settle();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(Object.keys(onUpdate.mock.calls[0][1])).toEqual(['characterSocial']);
  });
});

describe('a stored build with lines the page could not read', () => {
  it('shows the notice until the first edit saves the normalized copy, then commits that copy without them', () => {
    const clean = sheetBuild();
    const raw = { ...clean, features: [...clean.features, { ...clean.features[0], name: 'A repeat of the first id' }], extraKey: 'unknown' };
    const { onUpdate } = renderSheet(sheetPc(raw as unknown as MechanicalBuild));
    expect(screen.getByTestId('unread-lines-notice').textContent).toContain('1 line of this sheet could not be read');
    type('Armor class', '17');
    settle();
    const sent = committed(onUpdate);
    expect(sent.features).toHaveLength(4);
    expect(sent).not.toHaveProperty('extraKey');
    expect(sent.ac).toBe(17);
    // The store handed back the normalized copy: nothing is unread any more.
    expect(screen.queryByTestId('unread-lines-notice')).toBeNull();
  });
});

describe('dismissing a live check', () => {
  const openDecisions = () => open(/^Decisions/);
  const checks = () => within(panel('Checks against the printed sheet'));

  it('dismisses a check from the Decisions tab, and commits the two values it accepted', () => {
    const { onUpdate } = renderSheet();
    openDecisions();
    fireEvent.click(checks().getByRole('button', { name: 'Dismiss Intelligence modifier' }));
    // No table of live checks is left; the dismissed one is listed apart.
    expect(checks().queryByRole('table')).toBeNull();
    expect(screen.getByText('Every printed total matches its formula.')).toBeTruthy();
    settle();
    expect(committed(onUpdate).dismissedChecks).toEqual([{ check: 'abilityMod:int', printed: 4, computed: 3 }]);
  });

  it('counts the dismissal off the Decisions tab, and the Sheet tab keeps the printed total, marked accepted', () => {
    renderSheet();
    expect(screen.getByRole('tab', { name: 'Decisions (4)' })).toBeTruthy();
    openDecisions();
    fireEvent.click(checks().getByRole('button', { name: 'Dismiss Intelligence modifier' }));
    expect(screen.getByRole('tab', { name: 'Decisions (3)' })).toBeTruthy();
    open('Sheet');
    // The owner accepted the PDF's +4; the sheet still shows it, quieter, so it agrees with the PDF they check against.
    expect(screen.queryByText('PDF +4')).toBeNull();
    expect(within(abilityCard('INT')).getByText('PDF +4 (accepted)')).toBeTruthy();
  });

  it('shows a dismissed initiative check as the printed +5, accepted, and keeps it out of the Decisions count', () => {
    const base = sheetBuild();
    const build = sheetBuild({
      printed: { ...base.printed, initiative: 5 },
      dismissedChecks: [{ check: 'initiative', printed: 5, computed: 2 }],
    });
    renderSheet(sheetPc(build));
    // Three open issues and the Intelligence modifier; the dismissed initiative is not counted.
    expect(screen.getByRole('tab', { name: 'Decisions (4)' })).toBeTruthy();
    const combat = within(panel('Combat'));
    expect(combat.getByText('Initiative').parentElement!.textContent).toContain('+2');
    expect(combat.getByText('PDF +5 (accepted)')).toBeTruthy();
    // The same check, not dismissed, is the ordinary mark.
    cleanup();
    renderSheet(sheetPc(sheetBuild({ printed: { ...base.printed, initiative: 5 } })));
    expect(screen.getByRole('tab', { name: 'Decisions (5)' })).toBeTruthy();
    expect(within(panel('Combat')).getByText('PDF +5')).toBeTruthy();
    expect(within(panel('Combat')).queryByText(/accepted/)).toBeNull();
  });

  it('turns an accepted mark back into the ordinary one when the check is shown again', () => {
    renderSheet(sheetPc(sheetBuild({ dismissedChecks: [{ check: 'abilityMod:int', printed: 4, computed: 3 }] })));
    expect(within(abilityCard('INT')).getByText('PDF +4 (accepted)')).toBeTruthy();
    openDecisions();
    const dismissed = checks().getByText('1 dismissed').closest('details') as HTMLElement;
    fireEvent.click(within(dismissed).getByRole('button', { name: 'Show Intelligence modifier again' }));
    open('Sheet');
    expect(within(abilityCard('INT')).getByText('PDF +4')).toBeTruthy();
    expect(within(abilityCard('INT')).queryByText(/accepted/)).toBeNull();
  });

  it('shows a dismissed casting save DC and attack bonus on the Spells tab, marked accepted', () => {
    const base = sheetBuild();
    // Wizard: 8 + proficiency +2 + Intelligence +3 = DC 13, attack +5. The PDF printed 15 and +7.
    const build = sheetBuild({
      printed: { ...base.printed, casting: [{ className: 'Wizard', saveDc: 15, attackBonus: 7 }] },
      dismissedChecks: [
        { check: 'casting:bl-cast-wizard:saveDc', printed: 15, computed: 13 },
        { check: 'casting:bl-cast-wizard:attackBonus', printed: 7, computed: 5 },
      ],
    });
    renderSheet(sheetPc(build));
    // Two casting mismatches are dismissed, so only the three open issues and the Intelligence modifier count.
    expect(screen.getByRole('tab', { name: 'Decisions (4)' })).toBeTruthy();
    open('Spells');
    const casting = within(panel('Spellcasting'));
    expect(casting.getByText('PDF 15 (accepted)')).toBeTruthy();
    expect(casting.getByText('PDF +7 (accepted)')).toBeTruthy();
  });

  it('brings the check back when the score it compares is edited', () => {
    renderSheet();
    openDecisions();
    fireEvent.click(checks().getByRole('button', { name: 'Dismiss Intelligence modifier' }));
    open('Sheet');
    type('Intelligence score', '14');
    type('Intelligence score', '16');
    // Back at the dismissed pair (printed +4, formula +3): it stays dismissed.
    openDecisions();
    expect(checks().queryByRole('table')).toBeNull();
    open('Sheet');
    type('Intelligence score', '18');
    // Formula now +4 = printed: no mismatch at all.
    expect(screen.queryByText('PDF +4')).toBeNull();
    type('Intelligence score', '12');
    // Formula +1 against printed +4: a different pair, so the check is listed again.
    expect(within(abilityCard('INT')).getByText('PDF +4')).toBeTruthy();
    openDecisions();
    expect(within(checks().getByRole('table')).getByText('Intelligence modifier')).toBeTruthy();
    expect(checks().queryByText(/dismissed/)).toBeNull();
  });

  it('lists what has been dismissed, and shows a check again on request', () => {
    const { onUpdate } = renderSheet(sheetPc(sheetBuild({ dismissedChecks: [{ check: 'abilityMod:int', printed: 4, computed: 3 }] })));
    openDecisions();
    const dismissed = checks().getByText('1 dismissed').closest('details') as HTMLElement;
    expect(within(dismissed).getByText('Intelligence modifier')).toBeTruthy();
    fireEvent.click(within(dismissed).getByRole('button', { name: 'Show Intelligence modifier again' }));
    expect(checks().getByRole('button', { name: 'Dismiss Intelligence modifier' })).toBeTruthy();
    expect(checks().queryByText('1 dismissed')).toBeNull();
    settle();
    expect(committed(onUpdate).dismissedChecks).toEqual([]);
  });

  it('lists no dismissed section when nothing has been dismissed', () => {
    renderSheet();
    openDecisions();
    expect(checks().queryByText(/dismissed/)).toBeNull();
  });
});
