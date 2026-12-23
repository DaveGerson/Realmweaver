// @vitest-environment jsdom
/**
 * Plan S8: the 5.5e sheet view. A PC whose `mechanicalBuild` reads opens `CharacterSheet5e`:
 * seven tabs (Sheet, Features, Spells, Inventory, Story, Other systems, Decisions), all of them readable.
 * The numbers come from the build through `utils/build5e/derive`, with the PDF's printed total
 * beside any that disagrees. Invented data only (tests/fixtures/build5e/sheetBuild.ts).
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { PlayerCharacter } from '../../../types/index';
import type { MechanicalBuild } from '../../../types/MechanicalBuild';
import { createStoryProfile } from '../../../utils/storyProfile';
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

afterEach(cleanup);

function renderSheet(pc: PlayerCharacter = sheetPc(), build: MechanicalBuild = pc.mechanicalBuild as MechanicalBuild) {
  const onUpdate = vi.fn();
  const onDelete = vi.fn();
  const utils = render(
    <ConfirmDialogProvider>
      <CharacterSheet5e pc={pc} build={build} onUpdate={onUpdate} onDelete={onDelete} />
    </ConfirmDialogProvider>,
  );
  return { ...utils, onUpdate, onDelete };
}

const tab = (name: RegExp | string) => screen.getByRole('tab', { name });
const open = (name: RegExp | string) => fireEvent.click(tab(name));
const panel = (name: string) => screen.getByRole('region', { name });

describe('CharacterSheet5e shell', () => {
  it('names the character, the build\'s class line, species and background, and where it came from', () => {
    renderSheet();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Test Wizard');
    const subtitle = screen.getByTestId('sheet-subtitle').textContent;
    expect(subtitle).toContain('Human');
    expect(subtitle).toContain('Sage');
    expect(subtitle).toContain('Wizard 3 (Evoker) / Warlock 1');
    expect(screen.getByText(/test-wizard\.pdf/)).toBeTruthy();
    // The eyebrow is plain text, not an unprocessed escape.
    expect(screen.getByText(/5\.5e sheet/).textContent).toBe('Player character \u00b7 5.5e sheet');
  });

  it('names an unnamed character rather than leaving the title blank', () => {
    const pc = sheetPc();
    pc.characterSocial.characterName = '';
    renderSheet(pc);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Unnamed character');
  });

  it('has the seven tabs, Sheet first and open, and the Decisions tab counts what is open', () => {
    renderSheet();
    const names = screen.getAllByRole('tab').map((t) => t.textContent);
    // Three open issues (one is settled) and one live check (the Intelligence modifier).
    expect(names).toEqual(['Sheet', 'Features', 'Spells', 'Inventory', 'Story', 'Other systems', 'Decisions (4)']);
    expect(tab('Sheet').getAttribute('aria-selected')).toBe('true');
  });

  it('asks before deleting, then deletes the character it shows', async () => {
    const { onDelete } = renderSheet();
    fireEvent.click(screen.getByRole('button', { name: /Delete Character/ }));
    expect(await screen.findByText('Are you sure you want to delete Test Wizard?')).toBeTruthy();
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Confirm'));
    await vi.waitFor(() => expect(onDelete).toHaveBeenCalledWith('pc-sheet-1'));
  });

  it('renders every tab of a build with nothing in it, without crashing', () => {
    const empty: MechanicalBuild = sheetBuild({
      imported: undefined, xp: undefined, classes: [], species: null, background: null,
      senses: [], defenses: [], features: [], attacks: [], casting: [], slots: [], spells: [], resources: [],
      inventory: [], issues: [], printed: { abilityMods: {}, saves: {}, skills: {}, passives: {}, casting: [] },
      proficiencies: { armor: [], weapons: [], tools: [], languages: [] },
    });
    renderSheet(sheetPc(empty), empty);
    for (const name of ['Sheet', 'Features', 'Spells', 'Inventory', 'Story', 'Other systems', /^Decisions/]) {
      open(name);
      expect(screen.getByRole('tabpanel')).toBeTruthy();
    }
  });
});

describe('CharacterSheet5e: lines the sheet could not read', () => {
  /** A stored build with a feature whose id repeats an earlier one, and a key this page does not know. */
  function damagedPc(extra = 1) {
    const clean = sheetBuild();
    const repeats = Array.from({ length: extra }, (_, i) => ({ ...clean.features[0], name: `Repeat ${i + 1}` }));
    const raw = { ...clean, features: [...clean.features, ...repeats], extraKey: 'kept by nobody' };
    return sheetPc(raw as unknown as MechanicalBuild);
  }
  const notice = () => screen.queryByTestId('unread-lines-notice');

  it('says how many lines could not be read, and that the next edit saves the sheet without them', () => {
    const pc = damagedPc(2);
    renderSheet(pc, readBuild(pc.mechanicalBuild) as MechanicalBuild);
    expect(notice()!.textContent).toBe('2 lines of this sheet could not be read; your next edit saves the sheet without them.');
  });

  it('says it in the singular for one line', () => {
    const pc = damagedPc(1);
    renderSheet(pc, readBuild(pc.mechanicalBuild) as MechanicalBuild);
    expect(notice()!.textContent).toBe('1 line of this sheet could not be read; your next edit saves the sheet without it.');
  });

  it('shows nothing for a clean build', () => {
    renderSheet();
    expect(notice()).toBeNull();
  });

  it('is only a notice: the sheet is still there to read and edit, and no edit is held back', () => {
    const pc = damagedPc();
    renderSheet(pc, readBuild(pc.mechanicalBuild) as MechanicalBuild);
    expect(notice()!.getAttribute('role')).toBe('status');
    expect(screen.getByRole('tab', { name: 'Sheet' }).getAttribute('aria-selected')).toBe('true');
    expect((screen.getByLabelText('Armor class') as HTMLInputElement).disabled).toBe(false);
  });
});

describe('Sheet tab', () => {
  it('shows the six ability scores with their modifiers', () => {
    renderSheet();
    const abilities = panel('Ability scores');
    const card = (abbr: string) => within(abilities).getByText(abbr).closest('[data-ability]') as HTMLElement;
    const score = (abbr: string, name: string) => (within(card(abbr)).getByLabelText(`${name} score`) as HTMLInputElement).value;
    expect(score('INT', 'Intelligence')).toBe('16');
    expect(within(card('INT')).getByText('+3')).toBeTruthy();
    expect(score('STR', 'Strength')).toBe('8');
    expect(within(card('STR')).getByText('-1')).toBeTruthy();
    expect(within(card('DEX')).getByText('+2')).toBeTruthy();
  });

  it('shows each saving throw with its bonus and whether it is proficient', () => {
    renderSheet();
    const abilities = panel('Ability scores');
    const int = within(abilities).getByText('INT').closest('[data-ability]') as HTMLElement;
    const str = within(abilities).getByText('STR').closest('[data-ability]') as HTMLElement;
    // Intelligence save: +3 and proficient (+2) = +5. Strength save: -1, not proficient.
    expect(within(int).getByText('Save +5')).toBeTruthy();
    expect((within(int).getByLabelText('Intelligence saving throw proficiency') as HTMLInputElement).checked).toBe(true);
    expect(within(str).getByText('Save -1')).toBeTruthy();
    expect((within(str).getByLabelText('Strength saving throw proficiency') as HTMLInputElement).checked).toBe(false);
  });

  it('shows all 18 skills with the bonus the formula gives, and how each is held', () => {
    renderSheet();
    const skills = panel('Skills');
    const row = (name: string) => within(skills).getByText(name).closest('li') as HTMLElement;
    expect(within(skills).getAllByRole('listitem')).toHaveLength(18);
    // Arcana: INT +3, proficient +2. History: INT +3, expertise +4. Insight: WIS +1, half +1.
    const level = (name: string) => (within(row(name)).getByLabelText(`${name} proficiency`) as HTMLSelectElement).value;
    expect(within(row('Arcana')).getByText('+5')).toBeTruthy();
    expect(level('Arcana')).toBe('proficient');
    expect(within(row('History')).getByText('+7')).toBeTruthy();
    expect(level('History')).toBe('expertise');
    expect(within(row('Insight')).getByText('+2')).toBeTruthy();
    expect(level('Insight')).toBe('half');
    expect(level('Stealth')).toBe('none');
    expect(within(row('Stealth')).getByText('+2')).toBeTruthy();
    expect(within(row('Sleight of Hand')).getByText('+2')).toBeTruthy();
  });

  it('shows the combat numbers: AC, hit points, speed, initiative, proficiency bonus, hit dice, XP', () => {
    renderSheet();
    const combat = within(panel('Combat'));
    const field = (label: string) => (combat.getByLabelText(label) as HTMLInputElement).value;
    expect(field('Armor class')).toBe('12');
    expect(field('Hit point maximum')).toBe('22');
    expect(field('Speed')).toBe('30 ft.');
    expect(combat.getByText('Initiative').parentElement!.textContent).toContain('+2');
    expect(combat.getByText('Proficiency bonus').parentElement!.textContent).toContain('+2');
    expect(field('Hit dice')).toBe('3d6 + 1d8');
    expect(field('Experience')).toBe('2700 XP');
  });

  it('shows the passive scores, senses and defenses', () => {
    renderSheet();
    const senses = panel('Senses and defenses');
    expect(within(senses).getByText('Passive Perception').parentElement!.textContent).toContain('11');
    expect(within(senses).getByText('Passive Insight').parentElement!.textContent).toContain('12');
    expect(within(senses).getByText('Passive Investigation').parentElement!.textContent).toContain('15');
    expect((within(senses).getByLabelText('Senses') as HTMLTextAreaElement).value).toBe('Passive Perception 11');
    expect((within(senses).getByLabelText('Defenses') as HTMLTextAreaElement).value).toBe('Resistance to fire');
  });

  it('lists the proficiencies and languages', () => {
    renderSheet();
    const profs = within(panel('Proficiencies'));
    const list = (label: string) => (profs.getByLabelText(label) as HTMLTextAreaElement).value;
    expect(list('Armor')).toBe('Light armor');
    expect(list('Weapons')).toBe('Simple weapons');
    expect(list('Tools')).toBe('Calligrapher’s supplies');
    expect(list('Languages')).toBe('Common\nPrimordial');
  });

  it('lists each class with its subclass and level, and the species and background', () => {
    renderSheet();
    const core = panel('Classes, species and background');
    expect(within(core).getByText('Wizard')).toBeTruthy();
    expect(within(core).getByText('Evoker')).toBeTruthy();
    expect(within(core).getByText('Warlock')).toBeTruthy();
    expect(within(core).getByText('Human')).toBeTruthy();
    expect(within(core).getByText('Sage')).toBeTruthy();
  });

  it('marks a printed total that disagrees with its formula, and only that one', () => {
    renderSheet();
    const abilities = panel('Ability scores');
    const int = within(abilities).getByText('INT').closest('[data-ability]') as HTMLElement;
    const dex = within(abilities).getByText('DEX').closest('[data-ability]') as HTMLElement;
    // The PDF printed +4 for Intelligence (16 is +3); Dexterity's printed +2 matches.
    expect(within(int).getByText('PDF +4')).toBeTruthy();
    expect(within(dex).queryByText(/^PDF/)).toBeNull();
  });
});

describe('Features tab', () => {
  const openFeatures = () => {
    const view = renderSheet();
    open('Features');
    return view;
  };

  it('lists the attacks with to-hit, damage and notes', () => {
    openFeatures();
    const attacks = panel('Attacks and actions');
    const row = within(attacks).getByText('Quarterstaff').closest('tr') as HTMLElement;
    expect(within(row).getByText('+1')).toBeTruthy();
    expect(within(row).getByText('1d6 bludgeoning')).toBeTruthy();
    expect(within(row).getByText('Versatile')).toBeTruthy();
  });

  it('lists the resources with their maximum and recharge', () => {
    openFeatures();
    const resources = panel('Resources');
    const row = within(resources).getByText('Arcane Recovery').closest('tr') as HTMLElement;
    expect(within(row).getByText('1')).toBeTruthy();
    expect(within(row).getByText('long rest')).toBeTruthy();
    expect(within(row).getByText('Once per day')).toBeTruthy();
  });

  it('groups features by class, species, feat and other, with their text, and skips an empty group', () => {
    openFeatures();
    expect(within(panel('Class features')).getByText('Regain spell slots on a short rest.')).toBeTruthy();
    expect(within(panel('Species traits')).getByText('Resourceful')).toBeTruthy();
    expect(within(panel('Feats')).getByText('Lucky Charm')).toBeTruthy();
    expect(within(panel('Other features')).getByText('Harbour Pass')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Background features' })).toBeNull();
  });

  it('shows an SRD feature\'s link and book, and a non-SRD feature\'s book without the link', () => {
    openFeatures();
    const recovery = within(panel('Class features')).getByText('Arcane Recovery').closest('li') as HTMLElement;
    expect(within(recovery).getByText('SRD')).toBeTruthy();
    expect(within(recovery).getByText('PHB-2024 173')).toBeTruthy();
    const lucky = within(panel('Feats')).getByText('Lucky Charm').closest('li') as HTMLElement;
    expect(within(lucky).queryByText('SRD')).toBeNull();
    expect(within(lucky).getByText('TCoE 12')).toBeTruthy();
  });

  it('says so when there is nothing to list', () => {
    const bare = sheetBuild({ features: [], attacks: [], resources: [] });
    renderSheet(sheetPc(bare), bare);
    open('Features');
    expect(screen.getByText('No attacks listed.')).toBeTruthy();
    expect(screen.getByText('No resources listed.')).toBeTruthy();
    expect(screen.getByText('No features listed.')).toBeTruthy();
  });
});

describe('Spells tab', () => {
  const openSpells = (build: MechanicalBuild = sheetBuild()) => {
    const view = renderSheet(sheetPc(build), build);
    open('Spells');
    return view;
  };

  it('lists each casting class with its ability, and the DC and attack bonus the formula gives', () => {
    openSpells();
    const casting = panel('Spellcasting');
    const wizard = within(casting).getByText('Wizard').closest('tr') as HTMLElement;
    const warlock = within(casting).getByText('Warlock').closest('tr') as HTMLElement;
    // Proficiency +2: Intelligence +3 gives DC 13 and +5; Charisma +2 gives DC 12 and +4.
    expect(within(wizard).getByText('INT')).toBeTruthy();
    expect(within(wizard).getByText('13')).toBeTruthy();
    expect(within(wizard).getByText('+5')).toBeTruthy();
    expect(within(warlock).getByText('CHA')).toBeTruthy();
    expect(within(warlock).getByText('12')).toBeTruthy();
    expect(within(warlock).getByText('+4')).toBeTruthy();
  });

  it('marks a printed spell DC or attack bonus that disagrees with its formula', () => {
    const build = sheetBuild({
      printed: { abilityMods: {}, saves: {}, skills: {}, passives: {}, casting: [{ className: 'Wizard', saveDc: 14, attackBonus: 6 }] },
    });
    openSpells(build);
    const wizard = within(panel('Spellcasting')).getByText('Wizard').closest('tr') as HTMLElement;
    expect(within(wizard).getByText('PDF 14')).toBeTruthy();
    expect(within(wizard).getByText('PDF +6')).toBeTruthy();
    const warlock = within(panel('Spellcasting')).getByText('Warlock').closest('tr') as HTMLElement;
    expect(within(warlock).queryByText(/^PDF/)).toBeNull();
  });

  it('shows the ordinary slots by level and the pact slots apart', () => {
    openSpells();
    const slots = within(panel('Spell slots')).getAllByRole('listitem').map((li) => li.textContent);
    expect(slots).toEqual(['1st level4', 'Pact slots, 1st level1']);
  });

  it('groups spells by level, cantrips first, and keeps a spell printed twice as two rows', () => {
    openSpells();
    const headings = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label') ?? '');
    expect(screen.getByRole('region', { name: 'Cantrips' })).toBeTruthy();
    expect(within(panel('Cantrips')).getByText('Fire Bolt')).toBeTruthy();
    const first = within(panel('1st level'));
    expect(first.getAllByText('Hex')).toHaveLength(2);
    expect(first.getByText('Shield')).toBeTruthy();
    expect(first.getByText('Magic Missile')).toBeTruthy();
    expect(within(panel('2nd level')).getByText('Moonlit Ward')).toBeTruthy();
    expect(headings.length).toBeGreaterThan(0);
  });

  it('shows every column of a row: state, source class, save or attack, time, range, components, duration, notes', () => {
    openSpells();
    const hex = within(panel('1st level')).getAllByText('Hex')[0].closest('tr') as HTMLElement;
    for (const text of ['listed', 'Warlock', 'WIS', '1BA', '90 ft.', 'V/S/M', 'Conc., 1 hr', 'Concentration', 'PHB-2024 247']) {
      expect(within(hex).getByText(text)).toBeTruthy();
    }
    expect(within(hex).getByText('SRD')).toBeTruthy();
  });

  it('filters by how a spell is held, with the counts on the buttons', () => {
    openSpells();
    expect(screen.getByRole('button', { name: 'All (6)' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Always (2)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Prepared (1)' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Listed (3)' }));
    expect(screen.queryByText('Fire Bolt')).toBeNull();
    expect(screen.queryByText('Shield')).toBeNull();
    expect(screen.getByText('Magic Missile')).toBeTruthy();
    expect(screen.getByText('Moonlit Ward')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'All (6)' }));
    expect(screen.getByText('Fire Bolt')).toBeTruthy();
  });

  it('finds a spell by part of its name, and says when none matches', () => {
    openSpells();
    const box = screen.getByLabelText('Find a spell');
    fireEvent.change(box, { target: { value: 'MISSILE' } });
    expect(screen.getByText('Magic Missile')).toBeTruthy();
    expect(screen.queryByText('Shield')).toBeNull();
    fireEvent.change(box, { target: { value: 'zzz' } });
    expect(screen.getByText('No spell matches.')).toBeTruthy();
  });

  it('says so when the character casts nothing', () => {
    openSpells(sheetBuild({ casting: [], slots: [], spells: [] }));
    expect(screen.getByText('No spellcasting class listed.')).toBeTruthy();
    expect(screen.getByText('No spell slots listed.')).toBeTruthy();
    expect(screen.getByText('No spells listed.')).toBeTruthy();
  });
});

describe('Inventory tab', () => {
  const openInventory = (build: MechanicalBuild = sheetBuild()) => {
    const view = renderSheet(sheetPc(build), build);
    open('Inventory');
    return view;
  };

  it('shows story items apart from what the character carries', () => {
    openInventory();
    expect(within(panel('Story items')).getByText('Lighthouse Key')).toBeTruthy();
    const carried = within(panel('Carried'));
    expect(carried.queryByText('Lighthouse Key')).toBeNull();
    expect(carried.getByText('Backpack')).toBeTruthy();
    expect(carried.getByText('Ring of Tides')).toBeTruthy();
  });

  it('shows quantity, weight, and whether an item is equipped or attuned', () => {
    openInventory();
    const carried = within(panel('Carried'));
    const backpack = carried.getByText('Backpack').closest('tr') as HTMLElement;
    expect(within(backpack).getByText('5 lb.')).toBeTruthy();
    expect(within(backpack).getByText('equipped')).toBeTruthy();
    expect(within(backpack).queryByText('attuned')).toBeNull();
    expect(within(backpack).getByText('SRD')).toBeTruthy();
    const ring = carried.getByText('Ring of Tides').closest('tr') as HTMLElement;
    expect(within(ring).getByText('equipped')).toBeTruthy();
    expect(within(ring).getByText('attuned')).toBeTruthy();
    expect(within(ring).getByText('DMG-2024 300')).toBeTruthy();
    expect(within(ring).queryByText('SRD')).toBeNull();
  });

  it('shows the coin in all five denominations', () => {
    openInventory();
    const coin = within(panel('Coin'));
    // Each coin is a field (review batch B2), named for the coin.
    const amount = (label: string) => (coin.getByLabelText(label) as HTMLInputElement).value;
    expect(amount('Gold (GP)')).toBe('120');
    expect(amount('Silver (SP)')).toBe('5');
    expect(amount('Copper (CP)')).toBe('0');
    expect(amount('Electrum (EP)')).toBe('0');
    expect(amount('Platinum (PP)')).toBe('0');
  });

  it('has no Story items panel when nothing is marked as one', () => {
    openInventory(sheetBuild({ inventory: sheetBuild().inventory.map((item) => ({ ...item, storyItem: false })) }));
    expect(screen.queryByRole('region', { name: 'Story items' })).toBeNull();
    expect(within(panel('Carried')).getByText('Lighthouse Key')).toBeTruthy();
  });

  it('says so when nothing is carried', () => {
    openInventory(sheetBuild({ inventory: [] }));
    expect(screen.getByText('Nothing carried.')).toBeTruthy();
  });
});

describe('Decisions tab', () => {
  const openDecisions = (build: MechanicalBuild = sheetBuild()) => {
    const view = renderSheet(sheetPc(build), build);
    open(/^Decisions/);
    return view;
  };

  it('shows all three lists: what needs a decision, the checks against the printed sheet, and what is outside the SRD', () => {
    openDecisions();
    expect(screen.getByRole('region', { name: 'Needs your decision' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Checks against the printed sheet' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Outside the SRD' })).toBeTruthy();
  });

  describe('needs your decision', () => {
    it('groups the open issues under the engine\'s gap categories', () => {
      openDecisions();
      const needs = within(panel('Needs your decision'));
      expect(needs.getByRole('heading', { name: 'Missing from the source' })).toBeTruthy();
      expect(needs.getByRole('heading', { name: 'A choice is open' })).toBeTruthy();
      expect(needs.getByRole('heading', { name: 'How it works together is not settled' })).toBeTruthy();
      expect(needs.queryByRole('heading', { name: 'The source disagrees with itself' })).toBeNull();
    });

    it('shows each issue\'s text as stored, what kind it is, where it is, and what accepting would do', () => {
      openDecisions();
      const needs = within(panel('Needs your decision'));
      const gap = needs.getByText('The Warlock subclass is not printed.').closest('li') as HTMLElement;
      expect(within(gap).getByText('From the manifest')).toBeTruthy();
      expect(within(gap).getByText('classes[1].subclass')).toBeTruthy();
      const prepared = needs.getByText('Choose the Wizard\u2019s prepared spells.').closest('li') as HTMLElement;
      expect(within(prepared).getByText('Choose prepared spells')).toBeTruthy();
      expect(within(prepared).getByText('Proposed: Pick 5 spells.')).toBeTruthy();
      const unplaced = needs.getByText('Tide-bound: Mirror of Salt').closest('li') as HTMLElement;
      expect(within(unplaced).getByText('Could not place')).toBeTruthy();
      // The path and the source are the same place: it is named once.
      expect(within(unplaced).getAllByText('p3 l40')).toHaveLength(1);
    });

    it('keeps a settled issue out of the open lists, and lists it under "settled"', () => {
      openDecisions();
      const needs = within(panel('Needs your decision'));
      const settled = needs.getByText('1 settled').closest('details') as HTMLElement;
      expect(within(settled).getByText('Two hit point totals are printed.')).toBeTruthy();
      expect(needs.getAllByText('Two hit point totals are printed.')).toHaveLength(1);
    });

    it('says so when nothing needs a decision', () => {
      openDecisions(sheetBuild({ issues: [] }));
      expect(screen.getByText('Nothing needs your decision.')).toBeTruthy();
    });
  });

  describe('checks against the printed sheet', () => {
    it('lists a total the PDF printed that the formula does not give, both numbers shown', () => {
      openDecisions();
      const checks = within(panel('Checks against the printed sheet'));
      const row = checks.getByText('Intelligence modifier').closest('tr') as HTMLElement;
      // The printed number sits in a field the owner can correct (review batch B2); the formula's is text.
      expect((within(row).getByLabelText('Printed Intelligence modifier') as HTMLInputElement).value).toBe('+4');
      expect(within(row).getByText('+3')).toBeTruthy();
      expect(checks.getAllByRole('row')).toHaveLength(2);
    });

    it('prints a passive score or a spell DC without a plus sign', () => {
      const build = sheetBuild({
        printed: {
          abilityMods: {}, saves: {}, skills: {}, passives: { perception: 14 }, proficiencyBonus: 3,
          casting: [{ className: 'Wizard', saveDc: 14, attackBonus: 5 }],
        },
      });
      openDecisions(build);
      const checks = within(panel('Checks against the printed sheet'));
      const printed = (row: HTMLElement, label: string) => (within(row).getByLabelText(`Printed ${label}`) as HTMLInputElement).value;
      const passive = checks.getByText('Passive Perception').closest('tr') as HTMLElement;
      expect(printed(passive, 'Passive Perception')).toBe('14');
      expect(within(passive).getByText('11')).toBeTruthy();
      const dc = checks.getByText('Wizard spell save DC').closest('tr') as HTMLElement;
      expect(printed(dc, 'Wizard spell save DC')).toBe('14');
      expect(within(dc).getByText('13')).toBeTruthy();
      const bonus = checks.getByText('Proficiency bonus').closest('tr') as HTMLElement;
      expect(printed(bonus, 'Proficiency bonus')).toBe('+3');
      expect(within(bonus).getByText('+2')).toBeTruthy();
    });

    it('does not list a check the owner has already dismissed at its current values', () => {
      openDecisions(sheetBuild({ dismissedChecks: [{ check: 'abilityMod:int', printed: 4, computed: 3 }] }));
      // No table of live checks; the dismissed one is only in the "dismissed" list.
      expect(within(panel('Checks against the printed sheet')).queryByRole('table')).toBeNull();
      expect(screen.getByText('Every printed total matches its formula.')).toBeTruthy();
    });
  });

  describe('outside the SRD', () => {
    it('counts the lines with no SRD link', () => {
      openDecisions();
      expect(within(panel('Outside the SRD')).getByText('9 of 19 lines have no SRD link.')).toBeTruthy();
    });

    it('groups them by book, each line with its kind', () => {
      openDecisions();
      const outside = within(panel('Outside the SRD'));
      const tcoe = outside.getByText(/^TCoE/).closest('details') as HTMLElement;
      expect(within(tcoe).getByText('Lucky Charm')).toBeTruthy();
      expect(within(tcoe).getByText('Feat')).toBeTruthy();
      expect(within(tcoe).getByText('Moonlit Ward')).toBeTruthy();
      expect(within(tcoe).getByText('Spell')).toBeTruthy();
      const none = outside.getByText(/^No book printed/).closest('details') as HTMLElement;
      expect(within(none).getByText('Quarterstaff')).toBeTruthy();
      expect(outside.getByText(/^DMG-2024/)).toBeTruthy();
      expect(outside.getByText(/^PHB-2024/)).toBeTruthy();
    });

    it('lists no SRD-linked line', () => {
      openDecisions();
      const outside = within(panel('Outside the SRD'));
      for (const linked of ['Fire Bolt', 'Backpack', 'Sage']) expect(outside.queryByText(linked)).toBeNull();
    });

    it('says so when every line is linked', () => {
      const linked = sheetBuild({
        classes: [{ id: 'c', name: 'Wizard', level: 1, ref: 'srd521.class.wizard' }],
        species: null, background: null, features: [], attacks: [], spells: [], resources: [], inventory: [],
      });
      openDecisions(linked);
      expect(screen.getByText('Every line has an SRD link.')).toBeTruthy();
    });
  });
});

describe('Story tab', () => {
  const openStory = (pc: PlayerCharacter = sheetPc()) => {
    const view = renderSheet(pc);
    open('Story');
    return view;
  };
  const withProfile = (patch: Partial<ReturnType<typeof createStoryProfile>> = {}): PlayerCharacter => ({
    ...sheetPc(),
    storyProfile: { ...createStoryProfile(), sharedWithDm: true, ...patch },
  });

  describe('identity', () => {
    it('shows the character\'s name and the player\'s name', () => {
      openStory();
      expect((screen.getByLabelText('Character name') as HTMLInputElement).value).toBe('Test Wizard');
      expect((screen.getByLabelText('Player') as HTMLInputElement).value).toBe('Sam');
    });

    it('commits a new character name on blur, as the whole characterSocial object', () => {
      const { onUpdate } = openStory();
      const field = screen.getByLabelText('Character name');
      fireEvent.change(field, { target: { value: 'Wren Test' } });
      expect(onUpdate).not.toHaveBeenCalled();
      fireEvent.blur(field);
      expect(onUpdate).toHaveBeenCalledTimes(1);
      const [id, patch] = onUpdate.mock.calls[0];
      expect(id).toBe('pc-sheet-1');
      // The store merges a patch shallowly: the other eight fields must travel with the name.
      expect(patch).toEqual({ characterSocial: { ...sheetPc().characterSocial, characterName: 'Wren Test' } });
    });

    it('commits a new player name on blur, and nothing when the text did not change', () => {
      const { onUpdate } = openStory();
      const field = screen.getByLabelText('Player');
      fireEvent.blur(field);
      expect(onUpdate).not.toHaveBeenCalled();
      fireEvent.change(field, { target: { value: 'Alex' } });
      fireEvent.blur(field);
      expect(onUpdate).toHaveBeenCalledWith('pc-sheet-1', { playerName: 'Alex' });
    });

    it('lets a field the owner has not typed in follow a rename made elsewhere, and a blur then commits nothing', () => {
      const pc = sheetPc();
      const view = renderSheet(pc);
      open('Story');
      const field = screen.getByLabelText('Character name') as HTMLInputElement;
      // The owner focuses the field and does not type; meanwhile the character is renamed elsewhere.
      fireEvent.focus(field);
      const renamed = { ...pc, characterSocial: { ...pc.characterSocial, characterName: 'Renamed Elsewhere' } };
      view.rerender(
        <ConfirmDialogProvider>
          <CharacterSheet5e pc={renamed} build={renamed.mechanicalBuild as MechanicalBuild} onUpdate={view.onUpdate} onDelete={view.onDelete} />
        </ConfirmDialogProvider>,
      );
      expect((screen.getByLabelText('Character name') as HTMLInputElement).value).toBe('Renamed Elsewhere');
      fireEvent.blur(screen.getByLabelText('Character name'));
      expect(view.onUpdate).not.toHaveBeenCalled();
      expect((screen.getByLabelText('Character name') as HTMLInputElement).value).toBe('Renamed Elsewhere');
    });

    it('keeps what the owner typed when the character is renamed elsewhere meanwhile, and commits it on blur', () => {
      const pc = sheetPc();
      const view = renderSheet(pc);
      open('Story');
      const field = screen.getByLabelText('Character name') as HTMLInputElement;
      fireEvent.focus(field);
      fireEvent.change(field, { target: { value: 'Typed Here' } });
      const renamed = { ...pc, characterSocial: { ...pc.characterSocial, characterName: 'Renamed Elsewhere' } };
      view.rerender(
        <ConfirmDialogProvider>
          <CharacterSheet5e pc={renamed} build={renamed.mechanicalBuild as MechanicalBuild} onUpdate={view.onUpdate} onDelete={view.onDelete} />
        </ConfirmDialogProvider>,
      );
      expect((screen.getByLabelText('Character name') as HTMLInputElement).value).toBe('Typed Here');
      fireEvent.blur(screen.getByLabelText('Character name'));
      expect(view.onUpdate).toHaveBeenCalledTimes(1);
      expect(view.onUpdate.mock.calls[0][1].characterSocial.characterName).toBe('Typed Here');
    });

    it('follows the value again once a typed edit has been committed', () => {
      const pc = sheetPc();
      const view = renderSheet(pc);
      open('Story');
      const field = screen.getByLabelText('Player') as HTMLInputElement;
      fireEvent.change(field, { target: { value: 'Alex' } });
      fireEvent.blur(field);
      expect(view.onUpdate).toHaveBeenCalledTimes(1);
      const renamed = { ...pc, playerName: 'Robin' };
      view.rerender(
        <ConfirmDialogProvider>
          <CharacterSheet5e pc={renamed} build={renamed.mechanicalBuild as MechanicalBuild} onUpdate={view.onUpdate} onDelete={view.onDelete} />
        </ConfirmDialogProvider>,
      );
      expect((screen.getByLabelText('Player') as HTMLInputElement).value).toBe('Robin');
    });

    it('keeps what a PC without the full characterSocial had, and fills the rest with defaults', () => {
      const pc = sheetPc();
      (pc as unknown as { characterSocial: unknown }).characterSocial = { characterName: 'Ghost' };
      const { onUpdate } = openStory(pc);
      fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Ghost II' } });
      fireEvent.blur(screen.getByLabelText('Character name'));
      expect(onUpdate.mock.calls[0][1].characterSocial).toMatchObject({ characterName: 'Ghost II', backstory: '', flaws: '' });
    });
  });

  describe('what this player wants more of', () => {
    it('commits the typed lines trimmed and blank-free, on blur', () => {
      const { onUpdate } = openStory();
      const field = screen.getByLabelText('What this player wants more of');
      fireEvent.change(field, { target: { value: '  tactical combat \n\n mystery  ' } });
      fireEvent.blur(field);
      expect(onUpdate).toHaveBeenCalledWith('pc-sheet-1', { playerFlags: ['tactical combat', 'mystery'] });
    });

    it('commits undefined, not an empty list, when it is cleared; nothing when unchanged', () => {
      const pc = { ...sheetPc(), playerFlags: ['mystery'] };
      const { onUpdate } = openStory(pc);
      const field = screen.getByLabelText('What this player wants more of') as HTMLTextAreaElement;
      expect(field.value).toBe('mystery');
      fireEvent.blur(field);
      expect(onUpdate).not.toHaveBeenCalled();
      fireEvent.change(field, { target: { value: '' } });
      fireEvent.blur(field);
      expect(onUpdate).toHaveBeenCalledWith('pc-sheet-1', { playerFlags: undefined });
    });
  });

  describe('story profile', () => {
    it('offers to add one when the character has none', () => {
      openStory();
      expect(screen.getByRole('button', { name: 'Add story profile' })).toBeTruthy();
    });

    it('shows the story page\'s blocks with their text when there is one', () => {
      openStory(withProfile({ personality: 'Quiet.', backstory: 'A long tale.', details: 'Neutral good' }));
      expect((screen.getByLabelText('Personality traits') as HTMLTextAreaElement).value).toBe('Quiet.');
      expect((screen.getByLabelText('Character backstory') as HTMLTextAreaElement).value).toBe('A long tale.');
      expect((screen.getByLabelText('Alignment and faith') as HTMLTextAreaElement).value).toBe('Neutral good');
      for (const label of ['Appearance', 'Allies and organizations', 'Additional notes', 'Ideals', 'Bonds', 'Flaws']) {
        expect(screen.getByLabelText(label)).toBeTruthy();
      }
    });

    it('commits an edited block as the whole profile', () => {
      const pc = withProfile({ personality: 'Quiet.' });
      const { onUpdate } = openStory(pc);
      const field = screen.getByLabelText('Additional notes');
      fireEvent.change(field, { target: { value: 'Owes three books.' } });
      fireEvent.blur(field);
      expect(onUpdate).toHaveBeenLastCalledWith('pc-sheet-1', { storyProfile: { ...pc.storyProfile, notes: 'Owes three books.' } });
    });
  });

  describe('text from before the sheet', () => {
    it('shows the legacy social text a character already had, as it was', () => {
      const pc = sheetPc();
      pc.characterSocial.backstory = 'Raised by the tide-wardens.';
      pc.characterSocial.flaws = 'Cannot let a riddle lie.';
      openStory(pc);
      const legacy = within(panel('From before the sheet'));
      expect(legacy.getByText('Raised by the tide-wardens.')).toBeTruthy();
      expect(legacy.getByText('Cannot let a riddle lie.')).toBeTruthy();
      expect(legacy.queryByText('Personality')).toBeNull();
    });

    it('opens with a legacy field that is null or a number, and shows only the text', () => {
      const pc = sheetPc();
      const social = pc.characterSocial as unknown as Record<string, unknown>;
      social.backstory = null;
      social.personality = 42;
      social.flaws = 'Cannot let a riddle lie.';
      expect(() => openStory(pc)).not.toThrow();
      const legacy = within(panel('From before the sheet'));
      expect(legacy.getByText('Cannot let a riddle lie.')).toBeTruthy();
      expect(legacy.queryByText('Backstory')).toBeNull();
      expect(legacy.queryByText('Personality')).toBeNull();
      expect(legacy.queryByText('42')).toBeNull();
    });

    it('is not shown when every legacy field is null, a number or blank', () => {
      const pc = sheetPc();
      const social = pc.characterSocial as unknown as Record<string, unknown>;
      social.backstory = null;
      social.personality = 42;
      social.ideals = '   ';
      openStory(pc);
      expect(screen.queryByRole('region', { name: 'From before the sheet' })).toBeNull();
    });

    it('is not shown when the legacy fields are all blank', () => {
      openStory();
      expect(screen.queryByRole('region', { name: 'From before the sheet' })).toBeNull();
    });
  });
});
