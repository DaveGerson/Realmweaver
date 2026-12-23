// types/MechanicalBuild.ts

/**
 * A player character's 5.5e build (`rw.pc-build-5e/1`). Identity and story live elsewhere on the
 * PC (`characterSocial`, `storyProfile`). This type is the format's definition; an imported build
 * is carried whole and nothing in this app checks it.
 * The build holds no record ids: a line's `id` names the line, never a campaign record.
 */
import type { ProficiencyLevel, Skills } from './PlayerCharacter';

export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export type SkillKey = keyof Skills;
export type GapCategory =
  | 'source_missing'
  | 'choice_missing'
  | 'edition_ambiguous'
  | 'unsupported_rule'
  | 'interaction_unresolved'
  | 'source_conflict';

/** Every list element. `source` is `p<page> l<line>`; `ref` an SRD 5.2.1 rule id; `book` e.g. `PHB-2024 101`. */
export interface BuildLine {
  id: string;
  source?: string;
  edited?: boolean;
  ref?: string;
  book?: string;
}
export interface NamedLine extends BuildLine {
  name: string;
}
export interface ClassLevelLine extends NamedLine {
  subclass?: string;
  level: number;
}
export interface TextLine extends NamedLine {
  group: 'class' | 'species' | 'background' | 'feat' | 'other';
  text: string;
}
export interface AttackLine extends NamedLine {
  toHit: string;
  damage: string;
  notes: string;
}
export interface CastingLine extends BuildLine {
  className: string;
  ability: Ability;
}
export interface SlotLine extends BuildLine {
  level: number;
  max: number;
  pact: boolean;
}
export interface SpellLine extends NamedLine {
  level: number;
  from: string;
  state: 'always' | 'prepared' | 'listed';
  saveOrAttack: string;
  castingTime: string;
  range: string;
  components: string;
  duration: string;
  notes: string;
}
export interface ResourceLine extends NamedLine {
  max: number;
  recharge: 'short' | 'long' | 'other';
  note: string;
}
export interface InventoryLine extends NamedLine {
  quantity: number;
  weight: string;
  equipped: boolean;
  attuned: boolean;
  storyItem: boolean;
}
/** Only an `unplaced` issue can be accepted: that adds its text as a TextLine (group 'other'), and `proposal` says so. A `proposal` on any other kind is a suggestion that nothing applies; the issue is only settled. */
export interface BuildIssue {
  id: string;
  kind: 'manifest-gap' | 'unplaced' | 'prepared' | 'other';
  category: GapCategory;
  path: string;
  detail: string;
  source?: string;
  proposal?: string;
  status: 'open' | 'settled';
}
export interface PrintedTotals {
  abilityMods: Partial<Record<Ability, number>>;
  saves: Partial<Record<Ability, number>>;
  skills: Partial<Record<SkillKey, number>>;
  passives: { perception?: number; insight?: number; investigation?: number };
  initiative?: number;
  proficiencyBonus?: number;
  ac?: number;
  casting: { className: string; saveDc?: number; attackBonus?: number }[];
}
export interface CheckDismissal {
  check: string;
  printed: number;
  computed: number;
}
export type CounterRecharge = 'short' | 'long' | 'none';
export interface CustomCounter {
  note?: string;
  id: string;
  name: string;
  current: number;
  max?: number | null;
  recharge?: CounterRecharge;
}
export interface MechanicalBuild {
  format: 'rw.pc-build-5e/1';
  /** fileName: the PDF's base name only, never a path. */
  imported?: { manifestId: string; fileName: string; sha256: string; at: string };
  xp?: number | string;
  /** Linked only by an explicit public D&D Beyond refresh. Never store a URL or raw payload. */
  ddbCharacterId?: string;
  counters?: CustomCounter[];
  classes: ClassLevelLine[];
  species: NamedLine | null;
  background: NamedLine | null;
  abilities: Record<Ability, number>;
  saves: Record<Ability, boolean>;
  skills: Record<SkillKey, ProficiencyLevel>;
  hpMax: number;
  ac: number;
  speed: string;
  hitDice: string;
  senses: string[];
  defenses: string[];
  proficiencies: { armor: string[]; weapons: string[]; tools: string[]; languages: string[] };
  /** Feats are features with group 'feat'. */
  features: TextLine[];
  attacks: AttackLine[];
  casting: CastingLine[];
  slots: SlotLine[];
  spells: SpellLine[];
  resources: ResourceLine[];
  inventory: InventoryLine[];
  currency: { cp: number; sp: number; ep: number; gp: number; pp: number };
  printed: PrintedTotals;
  issues: BuildIssue[];
  dismissedChecks: CheckDismissal[];
}
