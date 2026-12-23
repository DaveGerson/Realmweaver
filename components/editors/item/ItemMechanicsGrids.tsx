import React from 'react';
import {
  ITEM_ACTION_TYPES_5E,
  ITEM_RECHARGES_5E,
  type Ability,
  type ItemActionType5e,
  type ItemMechanics5e,
  type ItemRecharge5e,
} from '../../../types/index';
import { inputBaseClasses } from '../../common/Textarea';
import { fieldLabelClasses } from '../../common/fieldStyles';

export const ABILITY_ORDER: readonly Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export const ABILITY_LABELS: Record<Ability, string> = {
  str: 'STR',
  dex: 'DEX',
  con: 'CON',
  int: 'INT',
  wis: 'WIS',
  cha: 'CHA',
};

export interface MechanicsTextDrafts {
  damageDice: string;
  damageType: string;
  rechargeAmount: string;
  summary: string;
}

const formatWord = (value: string): string => value.replace(/_/g, ' ');

const parseOptionalInt = (raw: string): number | undefined => {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : undefined;
};

type NumericMechanicField =
  | 'acBonus'
  | 'attackBonus'
  | 'damageBonus'
  | 'saveBonus'
  | 'chargesMax'
  | 'spellDc'
  | 'spellAttack';

const NUMBER_FIELDS: ReadonlyArray<{
  key: 'acBonus' | 'attackBonus' | 'damageBonus' | 'saveBonus';
  id: string;
  label: string;
}> = [
  { key: 'acBonus', id: 'mechanics-ac-bonus', label: 'AC Bonus' },
  { key: 'attackBonus', id: 'mechanics-attack-bonus', label: 'Attack Bonus' },
  { key: 'damageBonus', id: 'mechanics-damage-bonus', label: 'Damage Bonus' },
  { key: 'saveBonus', id: 'mechanics-save-bonus', label: 'Save Bonus' },
];

interface ItemMechanicsGridsProps {
  fieldId: (suffix: string) => string;
  parsedMechanics: ItemMechanics5e | undefined;
  textDrafts: MechanicsTextDrafts;
  onTextChange: (field: keyof MechanicsTextDrafts) => (e: React.ChangeEvent<HTMLInputElement>) => void;
  onTextBlur: (field: keyof MechanicsTextDrafts) => () => void;
  onPatchMechanics: (patch: Partial<ItemMechanics5e>, immediate?: boolean) => void;
  onFlushMechanics: () => void;
}

interface ActionChargesRowProps {
  fieldId: (suffix: string) => string;
  parsedMechanics: ItemMechanics5e | undefined;
  rechargeAmount: string;
  onRechargeAmountChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRechargeAmountBlur: () => void;
  onPatchMechanics: (patch: Partial<ItemMechanics5e>, immediate?: boolean) => void;
  onNumberChange: (field: NumericMechanicField) => (e: React.ChangeEvent<HTMLInputElement>) => void;
  onFlushMechanics: () => void;
}

const ActionAndChargesRow: React.FC<ActionChargesRowProps> = ({
  fieldId,
  parsedMechanics,
  rechargeAmount,
  onRechargeAmountChange,
  onRechargeAmountBlur,
  onPatchMechanics,
  onNumberChange,
  onFlushMechanics,
}) => (
  <div className="grid grid-cols-1 @sm:grid-cols-2 @3xl:grid-cols-4 gap-3">
    <div>
      <label htmlFor={fieldId('mechanics-action-type')} className={`${fieldLabelClasses} mb-1`}>
        Action Type
      </label>
      <select
        id={fieldId('mechanics-action-type')}
        value={parsedMechanics?.actionType ?? ''}
        onChange={e =>
          onPatchMechanics(
            { actionType: (e.target.value || undefined) as ItemActionType5e | undefined },
            true,
          )
        }
        className={`${inputBaseClasses} w-full px-2.5 py-1.5 text-sm capitalize`}
      >
        <option value="">-- Unset --</option>
        {ITEM_ACTION_TYPES_5E.map(opt => (
          <option key={opt} value={opt} className="capitalize">
            {formatWord(opt)}
          </option>
        ))}
      </select>
    </div>
    <div>
      <label htmlFor={fieldId('mechanics-charges-max')} className={`${fieldLabelClasses} mb-1`}>
        Max Charges
      </label>
      <input
        id={fieldId('mechanics-charges-max')}
        type="number"
        min={0}
        value={parsedMechanics?.chargesMax ?? ''}
        onChange={onNumberChange('chargesMax')}
        onBlur={onFlushMechanics}
        placeholder="e.g. 7"
        className={`${inputBaseClasses} w-full px-2.5 py-1.5 text-sm`}
      />
    </div>
    <div>
      <label htmlFor={fieldId('mechanics-recharge')} className={`${fieldLabelClasses} mb-1`}>
        Recharge Timing
      </label>
      <select
        id={fieldId('mechanics-recharge')}
        value={parsedMechanics?.recharge ?? ''}
        onChange={e =>
          onPatchMechanics(
            { recharge: (e.target.value || undefined) as ItemRecharge5e | undefined },
            true,
          )
        }
        className={`${inputBaseClasses} w-full px-2.5 py-1.5 text-sm capitalize`}
      >
        <option value="">-- None --</option>
        {ITEM_RECHARGES_5E.map(opt => (
          <option key={opt} value={opt} className="capitalize">
            {formatWord(opt)}
          </option>
        ))}
      </select>
    </div>
    <div>
      <label htmlFor={fieldId('mechanics-recharge-amount')} className={`${fieldLabelClasses} mb-1`}>
        Recharge Amount
      </label>
      <input
        id={fieldId('mechanics-recharge-amount')}
        type="text"
        value={rechargeAmount}
        onChange={onRechargeAmountChange}
        onBlur={onRechargeAmountBlur}
        placeholder="e.g. 1d6+1"
        className={`${inputBaseClasses} w-full px-2.5 py-1.5 text-sm`}
      />
    </div>
  </div>
);

interface CombatAndSpellRowProps {
  fieldId: (suffix: string) => string;
  parsedMechanics: ItemMechanics5e | undefined;
  damageDice: string;
  damageType: string;
  onDiceChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onDiceBlur: () => void;
  onTypeChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onTypeBlur: () => void;
  onNumberChange: (field: NumericMechanicField) => (e: React.ChangeEvent<HTMLInputElement>) => void;
  onAbilityChange: (ability: Ability) => (e: React.ChangeEvent<HTMLInputElement>) => void;
  onFlushMechanics: () => void;
}

const CombatAndSpellRows: React.FC<CombatAndSpellRowProps> = ({
  fieldId,
  parsedMechanics,
  damageDice,
  damageType,
  onDiceChange,
  onDiceBlur,
  onTypeChange,
  onTypeBlur,
  onNumberChange,
  onAbilityChange,
  onFlushMechanics,
}) => (
  <>
    <div className="grid grid-cols-2 @xl:grid-cols-6 gap-3">
      {NUMBER_FIELDS.map(f => (
        <div key={f.key}>
          <label htmlFor={fieldId(f.id)} className={`${fieldLabelClasses} mb-1`}>
            {f.label}
          </label>
          <input
            id={fieldId(f.id)}
            type="number"
            value={parsedMechanics?.[f.key] ?? ''}
            onChange={onNumberChange(f.key)}
            onBlur={onFlushMechanics}
            placeholder="+0"
            className={`${inputBaseClasses} w-full px-2.5 py-1.5 text-sm`}
          />
        </div>
      ))}
      <div>
        <label htmlFor={fieldId('mechanics-damage-dice')} className={`${fieldLabelClasses} mb-1`}>
          Damage Dice
        </label>
        <input
          id={fieldId('mechanics-damage-dice')}
          type="text"
          value={damageDice}
          onChange={onDiceChange}
          onBlur={onDiceBlur}
          placeholder="e.g. 1d6"
          className={`${inputBaseClasses} w-full px-2.5 py-1.5 text-sm`}
        />
      </div>
      <div>
        <label htmlFor={fieldId('mechanics-damage-type')} className={`${fieldLabelClasses} mb-1`}>
          Damage Type
        </label>
        <input
          id={fieldId('mechanics-damage-type')}
          type="text"
          value={damageType}
          onChange={onTypeChange}
          onBlur={onTypeBlur}
          placeholder="e.g. fire"
          className={`${inputBaseClasses} w-full px-2.5 py-1.5 text-sm`}
        />
      </div>
    </div>

    <div className="grid grid-cols-1 @2xl:grid-cols-12 gap-3 items-end">
      <div className="@2xl:col-span-2">
        <label htmlFor={fieldId('mechanics-spell-dc')} className={`${fieldLabelClasses} mb-1`}>
          Spell DC
        </label>
        <input
          id={fieldId('mechanics-spell-dc')}
          type="number"
          value={parsedMechanics?.spellDc ?? ''}
          onChange={onNumberChange('spellDc')}
          onBlur={onFlushMechanics}
          placeholder="e.g. 15"
          className={`${inputBaseClasses} w-full px-2.5 py-1.5 text-sm`}
        />
      </div>
      <div className="@2xl:col-span-2">
        <label htmlFor={fieldId('mechanics-spell-attack')} className={`${fieldLabelClasses} mb-1`}>
          Spell Attack
        </label>
        <input
          id={fieldId('mechanics-spell-attack')}
          type="number"
          value={parsedMechanics?.spellAttack ?? ''}
          onChange={onNumberChange('spellAttack')}
          onBlur={onFlushMechanics}
          placeholder="+7"
          className={`${inputBaseClasses} w-full px-2.5 py-1.5 text-sm`}
        />
      </div>
      <div className="@2xl:col-span-8">
        <span className={`${fieldLabelClasses} mb-1 block`}>Sets Ability Score (e.g. 19)</span>
        <div className="grid grid-cols-3 @sm:grid-cols-6 gap-2">
          {ABILITY_ORDER.map(ability => (
            <label key={ability} className="flex items-center gap-1 text-xs text-slate-300">
              <span className="w-7 text-[11px] font-medium text-slate-400">{ABILITY_LABELS[ability]}</span>
              <input
                aria-label={`Set ${ABILITY_LABELS[ability]} score`}
                type="number"
                min={1}
                value={parsedMechanics?.setsAbility?.[ability] ?? ''}
                onChange={onAbilityChange(ability)}
                onBlur={onFlushMechanics}
                placeholder="-"
                className={`${inputBaseClasses} w-full px-2 py-1 text-xs`}
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  </>
);

export const ItemMechanicsGrids: React.FC<ItemMechanicsGridsProps> = ({
  fieldId,
  parsedMechanics,
  textDrafts,
  onTextChange,
  onTextBlur,
  onPatchMechanics,
  onFlushMechanics,
}) => {
  const handleNumber =
    (field: NumericMechanicField) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const parsed = parseOptionalInt(e.target.value);
      if (field === 'chargesMax' && parsed !== undefined && parsed < 0) return;
      onPatchMechanics({ [field]: parsed });
    };

  const handleAbilityScore = (ability: Ability) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseOptionalInt(e.target.value);
    const nextMap: Partial<Record<Ability, number>> = { ...(parsedMechanics?.setsAbility ?? {}) };
    if (val !== undefined && val > 0) nextMap[ability] = val;
    else delete nextMap[ability];
    onPatchMechanics({ setsAbility: Object.keys(nextMap).length > 0 ? nextMap : undefined });
  };

  return (
    <div className="space-y-4">
      <ActionAndChargesRow
        fieldId={fieldId}
        parsedMechanics={parsedMechanics}
        rechargeAmount={textDrafts.rechargeAmount}
        onRechargeAmountChange={onTextChange('rechargeAmount')}
        onRechargeAmountBlur={onTextBlur('rechargeAmount')}
        onPatchMechanics={onPatchMechanics}
        onNumberChange={handleNumber}
        onFlushMechanics={onFlushMechanics}
      />
      <CombatAndSpellRows
        fieldId={fieldId}
        parsedMechanics={parsedMechanics}
        damageDice={textDrafts.damageDice}
        damageType={textDrafts.damageType}
        onDiceChange={onTextChange('damageDice')}
        onDiceBlur={onTextBlur('damageDice')}
        onTypeChange={onTextChange('damageType')}
        onTypeBlur={onTextBlur('damageType')}
        onNumberChange={handleNumber}
        onAbilityChange={handleAbilityScore}
        onFlushMechanics={onFlushMechanics}
      />
    </div>
  );
};
