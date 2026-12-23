/**
 * tests/build5e/import/generic.test.ts — non-D&D Beyond 5.5e character PDF text import.
 *
 * Covers standard non-DDB 5.5e character sheet layouts as `pdftotext -raw` outputs them:
 * - Official WotC 2024 5.5e character sheet layout (separate CLASS/LEVEL/SUBCLASS, per-ability
 *   save & skill blocks, armor training checkboxes, page 2 spells/equipment/coins/story)
 * - Generic key-value / pipe-delimited / Roll20-like 5.5e stat-sheet PDFs
 * - Horizontal ability score tables with inferred save/skill proficiencies
 * - Rejection of non-character PDFs (shopping lists, prose documents)
 */
import { describe, expect, it } from 'vitest';
import { importPages, type ManifestDraft } from '../../../utils/build5e/import';
import { liveChecks } from '../../../utils/build5e/checks';
import { readBuild } from '../../../utils/build5e/readBuild';
import { srdRef } from '../../../utils/build5e/srd';

const SHA = 'c'.repeat(64);
const SOURCE = { fileName: 'generic-55e-sheet.pdf', sha256: SHA };

function requireDraft(result: ManifestDraft | { error: string }): ManifestDraft {
  if ('error' in result) throw new Error(result.error);
  return result;
}

const WOTC_2024_PAGE1 = [
  'CHARACTER NAME',
  'Kaelen Thorn',
  'BACKGROUND',
  'Soldier',
  'CLASS',
  'Fighter',
  'SPECIES',
  'Human',
  'SUBCLASS',
  'Champion',
  'LEVEL',
  '5',
  'XP',
  '6,500',
  'ARMOR CLASS',
  '18',
  'SHIELD',
  'HIT POINTS',
  'MAX',
  '44',
  'CURRENT',
  'TEMP',
  'HIT DICE',
  'MAX',
  '5d10',
  'SPENT',
  'DEATH SAVES',
  'SUCCESSES',
  'FAILURES',
  'PROFICIENCY BONUS',
  '+3',
  'HEROIC INSPIRATION',
  'INITIATIVE',
  '+2',
  'SPEED',
  '30 ft.',
  'SIZE',
  'Medium',
  'PASSIVE PERCEPTION',
  '14',
  'STRENGTH',
  'MODIFIER',
  '+3',
  'SCORE',
  '17',
  'SAVING THROW',
  '• +6',
  'ATHLETICS',
  '• +6',
  'DEXTERITY',
  'MODIFIER',
  '+2',
  'SCORE',
  '14',
  'SAVING THROW',
  '+2',
  'ACROBATICS',
  '+2',
  'SLEIGHT OF HAND',
  '+2',
  'STEALTH',
  '+2',
  'CONSTITUTION',
  'MODIFIER',
  '+2',
  'SCORE',
  '15',
  'SAVING THROW',
  '• +5',
  'INTELLIGENCE',
  'MODIFIER',
  '+0',
  'SCORE',
  '10',
  'SAVING THROW',
  '+0',
  'ARCANA',
  '+0',
  'HISTORY',
  '+0',
  'INVESTIGATION',
  '+0',
  'NATURE',
  '+0',
  'RELIGION',
  '+0',
  'WISDOM',
  'MODIFIER',
  '+1',
  'SCORE',
  '13',
  'SAVING THROW',
  '+1',
  'ANIMAL HANDLING',
  '+1',
  'INSIGHT',
  '+1',
  'MEDICINE',
  '+1',
  'PERCEPTION',
  '• +4',
  'SURVIVAL',
  '+1',
  'CHARISMA',
  'MODIFIER',
  '-1',
  'SCORE',
  '8',
  'SAVING THROW',
  '-1',
  'DECEPTION',
  '-1',
  'INTIMIDATION',
  '• +2',
  'PERFORMANCE',
  '-1',
  'PERSUASION',
  '-1',
  'WEAPONS & DAMAGE CANTRIPS',
  'NAME ATK BONUS / DC DAMAGE & TYPE NOTES',
  'Longsword +6 1d8+3 Slashing Versatile (1d10), Sap',
  'Javelin +6 1d6+3 Piercing Thrown (30/120), Slow',
  'EQUIPMENT TRAINING & PROFICIENCIES',
  'ARMOR TRAINING',
  '• LIGHT',
  '• MEDIUM',
  '• HEAVY',
  '• SHIELDS',
  'WEAPONS',
  'Simple Weapons, Martial Weapons',
  'TOOLS',
  'Dice Set',
  'CLASS FEATURES',
  'Second Wind (3 / Short Rest): Regain 1d10+5 HP as a Bonus Action.',
  'Action Surge (1 / Short Rest): Take one additional action on your turn.',
  'Extra Attack: Attack twice whenever you take the Attack action.',
  'SPECIES TRAITS',
  'Resourceful: Gain Heroic Inspiration after a Long Rest.',
  'FEATS',
  'Savage Attacker: Once per turn reroll weapon damage dice.',
].join('\n');

const WOTC_2024_PAGE2 = [
  'APPEARANCE',
  'Scarred veteran in weathered plate.',
  'BACKSTORY & PERSONALITY',
  'Fought in the border wars before turning sellsword.',
  'ALIGNMENT',
  'Neutral Good',
  'LANGUAGES',
  'Common, Dwarvish',
  'EQUIPMENT',
  'Chain Mail 1 55 lb.',
  'Longsword 1 3 lb.',
  'Javelin 4 8 lb.',
  'CP',
  '0',
  'SP',
  '15',
  'EP',
  '0',
  'GP',
  '42',
  'PP',
  '0',
].join('\n');

describe('importPages: non-D&D Beyond 5.5e PDFs', () => {
  it('parses an official 2024 WotC 5.5e fillable PDF into a structured MechanicalBuild', () => {
    const draft = requireDraft(importPages([WOTC_2024_PAGE1, WOTC_2024_PAGE2], SOURCE));
    expect(draft.identity).toEqual({ characterName: 'Kaelen Thorn', playerName: '' });

    const build = readBuild(draft.build);
    expect(build).not.toBeNull();
    expect(build?.classes.map((c) => [c.name, c.level, c.subclass, c.ref])).toEqual([
      ['Fighter', 5, 'Champion', srdRef('class', 'Fighter')],
    ]);
    expect(build?.species?.name).toBe('Human');
    expect(build?.species?.ref).toBe(srdRef('species', 'Human'));
    expect(build?.background?.name).toBe('Soldier');
    expect(build?.background?.ref).toBe(srdRef('background', 'Soldier'));
    expect(build?.xp).toBe('6,500');
    expect(build?.abilities).toEqual({ str: 17, dex: 14, con: 15, int: 10, wis: 13, cha: 8 });
    expect(build?.saves).toEqual({ str: true, dex: false, con: true, int: false, wis: false, cha: false });
    expect(build?.skills.athletics).toBe('proficient');
    expect(build?.skills.perception).toBe('proficient');
    expect(build?.skills.intimidation).toBe('proficient');
    expect(build?.skills.stealth).toBe('none');
    expect(build?.ac).toBe(18);
    expect(build?.hpMax).toBe(44);
    expect(build?.hitDice).toBe('5d10');
    expect(build?.speed).toBe('30 ft.');
    expect(build?.printed.proficiencyBonus).toBe(3);
    expect(build?.printed.initiative).toBe(2);
    expect(build?.printed.passives.perception).toBe(14);
    expect(build?.proficiencies.armor).toEqual(['Light Armor', 'Medium Armor', 'Heavy Armor', 'Shields']);
    expect(build?.proficiencies.weapons).toEqual(['Simple Weapons', 'Martial Weapons']);
    expect(build?.proficiencies.tools).toEqual(['Dice Set']);
    expect(build?.proficiencies.languages).toEqual(['Common', 'Dwarvish']);
    expect(build?.attacks.map((a) => [a.name, a.toHit, a.damage])).toEqual([
      ['Longsword', '+6', '1d8+3 Slashing'],
      ['Javelin', '+6', '1d6+3 Piercing'],
    ]);
    expect(build?.features.map((f) => [f.name, f.group])).toEqual([
      ['Second Wind', 'class'],
      ['Action Surge', 'class'],
      ['Extra Attack', 'class'],
      ['Resourceful', 'species'],
      ['Savage Attacker', 'feat'],
    ]);
    expect(build?.resources.map((r) => [r.name, r.max, r.recharge])).toEqual([
      ['Second Wind', 3, 'short'],
      ['Action Surge', 1, 'short'],
    ]);
    expect(build?.inventory.map((i) => [i.name, i.quantity, i.weight])).toEqual([
      ['Chain Mail', 1, '55 lb.'],
      ['Longsword', 1, '3 lb.'],
      ['Javelin', 4, '8 lb.'],
    ]);
    expect(build?.currency).toEqual({ cp: 0, sp: 15, ep: 0, gp: 42, pp: 0 });
    expect(draft.story.appearance).toContain('Scarred veteran');
    expect(draft.story.backstory).toContain('border wars');
    expect(draft.story.details).toBe('Neutral Good');
    expect(draft.report.unplaced).toBe(0);
    expect(liveChecks(draft.build)).toEqual([]);
  });

  it('parses a generic key-value / pipe-delimited 5.5e caster sheet with spells and slots', () => {
    const page1 = [
      'Lyra Moonwhisper',
      'Level 5 High Elf Wizard (Evoker) | Sage',
      'Player: Alex | XP: 6,500',
      'AC: 15 (Mage Armor) | HP: 32 | Hit Dice: 5d6 | Speed: 30 ft. | Initiative: +2 | Proficiency Bonus: +3',
      'STR 8 (-1)  DEX 14 (+2)  CON 14 (+2)  INT 18 (+4)  WIS 12 (+1)  CHA 10 (+0)',
      'Saving Throws: INT +7, WIS +4',
      'Skills: Arcana +7, History +7, Investigation +10 (E), Perception +4',
      'Senses: Darkvision 60 ft., Passive Perception 14',
      'Defenses: Advantage on saves against Charmed',
      'Weapons: Daggers, Quarterstaffs',
      'Languages: Common, Elvish, Draconic',
      'Attacks',
      'Dagger: +5 to hit, 1d4+2 Piercing (Finesse, Light, Thrown 20/60)',
      'Fire Bolt: +7 to hit, 2d10 Fire',
      'Class Features',
      '* Arcane Recovery (1 / Long Rest): Regain spell slots after a short rest.',
      '* Sculpt Spells: Protect allies from Evocation spells.',
    ].join('\n');

    const page2 = [
      'Spellcasting (Wizard, INT, Save DC 15, Attack +7)',
      'Spell Slots: 1st Level (4), 2nd Level (3), 3rd Level (2)',
      'Cantrips: Fire Bolt, Mage Hand, Prestidigitation',
      '1st Level: Detect Magic, Mage Armor, Magic Missile, Shield',
      '2nd Level: Misty Step, Scorching Ray',
      '3rd Level: Counterspell, Fireball',
      'Equipment',
      'Quarterstaff 1 4 lb.',
      'Potion of Healing x2',
      'GP: 120, SP: 35',
      'Backstory',
      'Apprenticed at the Silver Spire.',
    ].join('\n');

    const draft = requireDraft(importPages([page1, page2], SOURCE));
    expect(draft.identity).toEqual({ characterName: 'Lyra Moonwhisper', playerName: 'Alex' });

    const build = readBuild(draft.build);
    expect(build?.classes.map((c) => [c.name, c.level, c.subclass])).toEqual([['Wizard', 5, 'Evoker']]);
    expect(build?.species?.name).toBe('High Elf');
    expect(build?.background?.name).toBe('Sage');
    expect(build?.abilities).toEqual({ str: 8, dex: 14, con: 14, int: 18, wis: 12, cha: 10 });
    expect(build?.saves).toEqual({ str: false, dex: false, con: false, int: true, wis: true, cha: false });
    expect(build?.skills.arcana).toBe('proficient');
    expect(build?.skills.investigation).toBe('expertise');
    expect(build?.skills.perception).toBe('proficient');
    expect(build?.senses).toEqual(['Darkvision 60 ft.']);
    expect(build?.defenses).toEqual(['Advantage on saves against Charmed']);
    expect(build?.attacks.map((a) => [a.name, a.toHit, a.damage, a.notes])).toEqual([
      ['Dagger', '+5', '1d4+2 Piercing', 'Finesse, Light, Thrown 20/60'],
      ['Fire Bolt', '+7', '2d10 Fire', ''],
    ]);
    expect(build?.casting.map((c) => [c.className, c.ability])).toEqual([['Wizard', 'int']]);
    expect(build?.printed.casting).toEqual([{ className: 'Wizard', saveDc: 15, attackBonus: 7 }]);
    expect(build?.slots.map((s) => [s.level, s.max, s.pact])).toEqual([
      [1, 4, false],
      [2, 3, false],
      [3, 2, false],
    ]);
    expect(build?.spells.find((s) => s.name === 'Fireball')?.ref).toBe(srdRef('spell', 'Fireball'));
    expect(build?.spells.find((s) => s.name === 'Shield')?.state).toBe('prepared');
    expect(build?.inventory.map((i) => [i.name, i.quantity])).toEqual([
      ['Quarterstaff', 1],
      ['Potion of Healing', 2],
    ]);
    expect(build?.currency).toEqual({ cp: 0, sp: 35, ep: 0, gp: 120, pp: 0 });
    expect(draft.story.backstory).toBe('Apprenticed at the Silver Spire.');
    expect(draft.report.srdLinked).toBeGreaterThan(5);
    expect(liveChecks(draft.build)).toEqual([]);
  });

  it('parses horizontal ability tables and infers save/skill proficiencies from printed totals', () => {
    const page1 = [
      'Name: Brom Ironjaw',
      'Class: Barbarian 4',
      'Species: Dwarf',
      'Background: Sailor',
      'AC: 16 | HP: 45 | Hit Dice: 4d12 | Speed: 30 ft. | Proficiency Bonus: +2',
      'STR DEX CON INT WIS CHA',
      '18 14 16 8 12 10',
      '+4 +2 +3 -1 +1 +0',
      'Saving Throws: STR +6, DEX +2, CON +5, INT -1, WIS +1, CHA +0',
      'Skills: Acrobatics +2, Animal Handling +1, Arcana -1, Athletics +6, Deception +0, History -1, Insight +1, Intimidation +2, Investigation -1, Medicine +1, Nature -1, Perception +3, Performance +0, Persuasion +0, Religion -1, Sleight of Hand +2, Stealth +2, Survival +1',
    ].join('\n');

    const draft = requireDraft(importPages([page1], SOURCE));
    const build = readBuild(draft.build);
    expect(build?.abilities).toEqual({ str: 18, dex: 14, con: 16, int: 8, wis: 12, cha: 10 });
    expect(build?.saves).toEqual({ str: true, dex: false, con: true, int: false, wis: false, cha: false });
    expect(build?.skills.athletics).toBe('proficient');
    expect(build?.skills.intimidation).toBe('proficient');
    expect(build?.skills.perception).toBe('proficient');
    expect(build?.skills.acrobatics).toBe('none');
    expect(build?.skills.survival).toBe('none');
  });

  it('parses WotC 2024 page 2 spellcasting, slots, and cantrips/prepared spells table', () => {
    const page1 = [
      'CHARACTER NAME',
      'Sera Dawn',
      'BACKGROUND',
      'Acolyte',
      'CLASS',
      'Cleric',
      'SPECIES',
      'Dwarf',
      'LEVEL',
      '3',
      'ARMOR CLASS',
      '18',
      'HIT POINTS',
      'MAX',
      '24',
      'HIT DICE',
      'MAX',
      '3d8',
      'PROFICIENCY BONUS',
      '+2',
      'INITIATIVE',
      '+0',
      'SPEED',
      '30 ft.',
      'PASSIVE PERCEPTION',
      '15',
      'STRENGTH',
      'MODIFIER',
      '+2',
      'SCORE',
      '14',
      'DEXTERITY',
      'MODIFIER',
      '+0',
      'SCORE',
      '10',
      'CONSTITUTION',
      'MODIFIER',
      '+2',
      'SCORE',
      '14',
      'INTELLIGENCE',
      'MODIFIER',
      '+0',
      'SCORE',
      '10',
      'WISDOM',
      'MODIFIER',
      '+3',
      'SCORE',
      '16',
      'SAVING THROW',
      '• +5',
      'CHARISMA',
      'MODIFIER',
      '+1',
      'SCORE',
      '12',
      'SAVING THROW',
      '• +3',
    ].join('\n');

    const page2 = [
      'SPELLCASTING ABILITY',
      'WIS',
      'SPELLCASTING MODIFIER',
      '+3',
      'SPELL SAVE DC',
      '13',
      'SPELL ATTACK BONUS',
      '+5',
      'SPELL SLOTS',
      'LEVEL 1',
      'TOTAL 4',
      'LEVEL 2',
      'TOTAL 2',
      'CANTRIPS & PREPARED SPELLS',
      'LEVEL NAME CASTING TIME RANGE C, R, M NOTES',
      '0 Sacred Flame 1 Action 60 ft. — 1d8 Radiant',
      '1 Bless 1 Action 30 ft. C Concentration',
      '1 Cure Wounds 1 Action Touch — 2d8+3 healing',
      '2 Hold Person 1 Action 60 ft. C Paralyzes humanoid',
    ].join('\n');

    const draft = requireDraft(importPages([page1, page2], SOURCE));
    const build = readBuild(draft.build);
    expect(build?.casting.map((c) => [c.className, c.ability])).toEqual([['Cleric', 'wis']]);
    expect(build?.printed.casting).toEqual([{ className: 'Cleric', saveDc: 13, attackBonus: 5 }]);
    expect(build?.slots.map((s) => [s.level, s.max])).toEqual([
      [1, 4],
      [2, 2],
    ]);
    expect(build?.spells.map((s) => [s.level, s.name, s.castingTime, s.range])).toEqual([
      [0, 'Sacred Flame', '1 Action', '60 ft.'],
      [1, 'Bless', '1 Action', '30 ft.'],
      [1, 'Cure Wounds', '1 Action', 'Touch'],
      [2, 'Hold Person', '1 Action', '60 ft.'],
    ]);
    expect(build?.spells.find((s) => s.name === 'Bless')?.ref).toBe(srdRef('spell', 'Bless'));
    expect(build?.spells.find((s) => s.name === 'Hold Person')?.ref).toBe(srdRef('spell', 'Hold Person'));
    expect(draft.report.unplaced).toBe(0);
  });

  it('still rejects non-character documents and prose mentioning a class name', () => {
    expect(importPages(['Shopping list\nEggs\nFlour'], SOURCE)).toEqual({
      error: 'This PDF is not a D&D Beyond character sheet the importer can read.',
    });
    expect(importPages(['The Legend of the Wizard\nLong ago in Neverwinter, a wizard studied the stars.'], SOURCE)).toEqual({
      error: 'This PDF is not a D&D Beyond character sheet the importer can read.',
    });
  });
});
