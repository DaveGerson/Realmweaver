/**
 * tests/fixtures/build5e/sheetBuild.ts — an invented, SRD-flavoured 5.5e build for the sheet's
 * tests. Nothing here comes from a real character: the names are made up and the books are the
 * public ones. `sheetBuild()` is a multiclass caster with one printed total that disagrees with
 * its formula, one open issue of each kind, a story item, and lines both with and without an SRD
 * link, so every tab of the sheet has something to show. `sheetPc()` wraps a build in a PC.
 */
import type { MechanicalBuild, SkillKey } from '../../../types/MechanicalBuild';
import type { PlayerCharacter } from '../../../types/PlayerCharacter';
import { SKILL_KEYS } from '../../../utils/build5e/readBuild';

const allSkills = (patch: Partial<Record<SkillKey, MechanicalBuild['skills'][SkillKey]>>) => {
  const skills = {} as MechanicalBuild['skills'];
  for (const key of SKILL_KEYS) skills[key] = patch[key] ?? 'none';
  return skills;
};

/** Wizard 3 (Evoker) / Warlock 1: total level 4, proficiency bonus +2. */
export function sheetBuild(patch: Partial<MechanicalBuild> = {}): MechanicalBuild {
  return {
    format: 'rw.pc-build-5e/1',
    imported: { manifestId: 'manifest-test', fileName: 'test-wizard.pdf', sha256: 'a'.repeat(64), at: '2026-10-15T09:00:00.000Z' },
    xp: '2700 XP',
    classes: [
      { id: 'bl-class-wizard', source: 'p1 l3', ref: 'srd521.class.wizard', book: 'PHB-2024 172', name: 'Wizard', subclass: 'Evoker', level: 3 },
      { id: 'bl-class-warlock', source: 'p1 l3', name: 'Warlock', level: 1 },
    ],
    species: { id: 'bl-species', source: 'p1 l5', ref: 'srd521.species.human', book: 'PHB-2024 195', name: 'Human' },
    background: { id: 'bl-background', source: 'p1 l4', ref: 'srd521.background.sage', book: 'PHB-2024 183', name: 'Sage' },
    abilities: { str: 8, dex: 14, con: 13, int: 16, wis: 12, cha: 14 },
    saves: { str: false, dex: false, con: false, int: true, wis: true, cha: false },
    skills: allSkills({ arcana: 'proficient', history: 'expertise', insight: 'half', investigation: 'proficient' }),
    hpMax: 22,
    ac: 12,
    speed: '30 ft.',
    hitDice: '3d6 + 1d8',
    senses: ['Passive Perception 11'],
    defenses: ['Resistance to fire'],
    proficiencies: {
      armor: ['Light armor'],
      weapons: ['Simple weapons'],
      tools: ['Calligrapher’s supplies'],
      languages: ['Common', 'Primordial'],
    },
    features: [
      { id: 'bl-feat-1', source: 'p2 l4', group: 'class', name: 'Arcane Recovery', book: 'PHB-2024 173', ref: 'srd521.class.wizard.feature.arcane_recovery', text: 'Regain spell slots on a short rest.' },
      { id: 'bl-feat-2', source: 'p2 l9', group: 'species', name: 'Resourceful', book: 'PHB-2024 195', text: 'Gain Heroic Inspiration after a long rest.' },
      { id: 'bl-feat-3', source: 'p2 l12', group: 'feat', name: 'Lucky Charm', book: 'TCoE 12', text: 'A made-up feat from a non-SRD book.' },
      { id: 'bl-feat-4', source: 'p3 l2', group: 'other', name: 'Harbour Pass', text: 'A note the importer could not place.' },
    ],
    attacks: [{ id: 'bl-attack-1', source: 'p1 l30', name: 'Quarterstaff', toHit: '+1', damage: '1d6 bludgeoning', notes: 'Versatile' }],
    casting: [
      { id: 'bl-cast-wizard', source: 'p3 l1', className: 'Wizard', ability: 'int' },
      { id: 'bl-cast-warlock', source: 'p3 l20', className: 'Warlock', ability: 'cha' },
    ],
    slots: [
      { id: 'bl-slot-1', level: 1, max: 4, pact: false },
      { id: 'bl-slot-2', level: 1, max: 1, pact: true },
    ],
    spells: [
      { id: 'bl-spell-1', source: 'p3 l4', name: 'Fire Bolt', ref: 'srd521.spell.fire_bolt', book: 'PHB-2024 241', level: 0, from: 'Wizard', state: 'always', saveOrAttack: 'Ranged', castingTime: '1A', range: '120 ft.', components: 'V/S', duration: 'Instantaneous', notes: '' },
      { id: 'bl-spell-2', source: 'p3 l8', name: 'Shield', ref: 'srd521.spell.shield', book: 'PHB-2024 306', level: 1, from: 'Wizard', state: 'prepared', saveOrAttack: '', castingTime: '1R', range: 'Self', components: 'V/S', duration: '1 round', notes: '' },
      { id: 'bl-spell-3', source: 'p3 l9', name: 'Magic Missile', ref: 'srd521.spell.magic_missile', book: 'PHB-2024 257', level: 1, from: 'Wizard', state: 'listed', saveOrAttack: 'Auto-hit', castingTime: '1A', range: '120 ft.', components: 'V/S', duration: 'Instantaneous', notes: '' },
      { id: 'bl-spell-4', source: 'p3 l22', name: 'Hex', ref: 'srd521.spell.hex', book: 'PHB-2024 247', level: 1, from: 'Warlock', state: 'listed', saveOrAttack: 'WIS', castingTime: '1BA', range: '90 ft.', components: 'V/S/M', duration: 'Conc., 1 hr', notes: 'Concentration' },
      { id: 'bl-spell-5', source: 'p3 l23', name: 'Hex', ref: 'srd521.spell.hex', book: 'PHB-2024 247', level: 1, from: 'Fey Touched', state: 'always', saveOrAttack: 'WIS', castingTime: '1BA', range: '90 ft.', components: 'V/S/M', duration: 'Conc., 1 hr', notes: '' },
      { id: 'bl-spell-6', source: 'p3 l25', name: 'Moonlit Ward', book: 'TCoE 40', level: 2, from: 'Wizard', state: 'listed', saveOrAttack: '', castingTime: '1A', range: 'Touch', components: 'V/S', duration: '1 hr', notes: 'A made-up spell' },
    ],
    resources: [{ id: 'bl-res-1', source: 'p2 l20', name: 'Arcane Recovery', max: 1, recharge: 'long', note: 'Once per day' }],
    inventory: [
      { id: 'bl-item-1', source: 'p2 l30', name: 'Backpack', ref: 'srd521.equipment.backpack', quantity: 1, weight: '5 lb.', equipped: true, attuned: false, storyItem: false },
      { id: 'bl-item-2', source: 'p2 l31', name: 'Lighthouse Key', quantity: 1, weight: '--', equipped: false, attuned: false, storyItem: true },
      { id: 'bl-item-3', source: 'p2 l32', name: 'Ring of Tides', book: 'DMG-2024 300', quantity: 1, weight: '--', equipped: true, attuned: true, storyItem: false },
    ],
    currency: { cp: 0, sp: 5, ep: 0, gp: 120, pp: 0 },
    // The printed Intelligence modifier (+4) disagrees with its formula (16 is +3): one live check.
    printed: { abilityMods: { int: 4, dex: 2 }, saves: {}, skills: {}, passives: {}, proficiencyBonus: 2, ac: 12, casting: [] },
    issues: [
      { id: 'bl-issue-1', kind: 'manifest-gap', category: 'source_missing', path: 'classes[1].subclass', detail: 'The Warlock subclass is not printed.', status: 'open' },
      { id: 'bl-issue-2', kind: 'prepared', category: 'choice_missing', path: 'spells.Wizard', detail: 'Choose the Wizard’s prepared spells.', proposal: 'Pick 5 spells.', status: 'open' },
      { id: 'bl-issue-3', kind: 'unplaced', category: 'interaction_unresolved', path: 'p3 l40', detail: 'Tide-bound: Mirror of Salt', source: 'p3 l40', proposal: 'Add as a feature.', status: 'open' },
      { id: 'bl-issue-4', kind: 'other', category: 'source_conflict', path: 'hpMax', detail: 'Two hit point totals are printed.', status: 'settled' },
    ],
    dismissedChecks: [],
    ...patch,
  };
}

/** A PC that carries `build` (`null`: a PC without one). Its legacy statistics are the defaults a fresh import leaves. */
export function sheetPc(build: MechanicalBuild | null = sheetBuild(), patch: Partial<PlayerCharacter> = {}): PlayerCharacter {
  const skills = {} as PlayerCharacter['characterStatistics']['skills'];
  for (const key of SKILL_KEYS) skills[key] = 'none';
  return {
    id: 'pc-sheet-1',
    playerName: 'Sam',
    characterSocial: {
      characterName: 'Test Wizard',
      background: '',
      species: '',
      personality: '',
      appearance: '',
      backstory: '',
      ideals: '',
      bonds: '',
      flaws: '',
    },
    characterStatistics: {
      classes: { charClass: '', level: 1 },
      attributes: { strength: 0, dexterity: 0, constitution: 0, intelligence: 0, wisdom: 0, charisma: 0 },
      skills,
      actions: [],
      specialActions: [],
    },
    ...(build ? { mechanicalBuild: build } : {}),
    ...patch,
  };
}
