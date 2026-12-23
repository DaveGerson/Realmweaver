// types/Item.ts
import type { Ability } from './MechanicalBuild';
import type { StatBlockEntry5e } from './StatBlock5e';

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'very rare' | 'legendary' | 'artifact';
export type ItemType = 'weapon' | 'armor' | 'potion' | 'scroll' | 'wondrous' | 'tool' | 'other';

/** Which collection `Item.holderId` points into. */
export type ItemHolderKind = 'playerCharacter' | 'npc' | 'location';

export const ITEM_RECHARGES_5E = [
  'dawn',
  'dusk',
  'short_rest',
  'long_rest',
  'none',
] as const;

export type ItemRecharge5e = (typeof ITEM_RECHARGES_5E)[number];

export const ITEM_ACTION_TYPES_5E = [
  'action',
  'bonus_action',
  'reaction',
  'passive',
] as const;

export type ItemActionType5e = (typeof ITEM_ACTION_TYPES_5E)[number];

/** An item's 5.5e mechanics (`rw.item-5e/1`). */
export interface ItemMechanics5e {
  format?: 'rw.item-5e/1';
  acBonus?: number;
  attackBonus?: number;
  damageDice?: string;
  damageType?: string;
  damageBonus?: number;
  saveBonus?: number;
  setsAbility?: Partial<Record<Ability, number>>;
  chargesMax?: number;
  recharge?: ItemRecharge5e;
  rechargeAmount?: string;
  spellDc?: number;
  spellAttack?: number;
  grantedSpells?: string[];
  abilities?: StatBlockEntry5e[];
  actionType?: ItemActionType5e;
  summary?: string;
}

export interface Item {
  id: string;
  name: string;
  /** Other names this record goes by. Matched in prose like `name`. Non-id-bearing; `undefined` when empty. */
  aliases?: string[];
  description: string;
  rarity: ItemRarity;
  properties: string; // e.g., "Requires attunement, +1 to AC"
  // Optional structured fields
  itemType?: ItemType;
  attunement?: boolean;
  /** Who can attune, e.g. "by a spellcaster". */
  attunementBy?: string;
  /**
   * ID-BEARING: who carries the item, or where it rests. `holderKind` names the collection and is
   * set and cleared with it. Swept on delete and remapped by both id-remap passes.
   */
  holderId?: string;
  holderKind?: ItemHolderKind;
  /** What the item hides: a curse, its true identity, a latent power. GM-only. */
  hidden?: string;
  weight?: string;    // e.g. "4 lbs"
  value?: string;     // e.g. "50 gp"
  mechanics?: ItemMechanics5e;
  /** GM organisational tags. Non-id-bearing; `undefined` when empty. */
  tags?: string[];
}
