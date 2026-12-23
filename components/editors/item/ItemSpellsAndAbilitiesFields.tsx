import React from 'react';
import type { ItemMechanics5e, StatBlockEntry5e } from '../../../types/index';
import { Icons } from '../../common/Icons';
import { Button } from '../../common/Button';
import { inputBaseClasses, textareaBaseClasses } from '../../common/Textarea';
import { fieldLabelClasses } from '../../common/fieldStyles';

interface ItemSpellsAndAbilitiesFieldsProps {
  fieldId: (suffix: string) => string;
  grantedSpells: string[] | undefined;
  spellDraft: string;
  onSpellDraftChange: (next: string) => void;
  onAddSpell: () => void;
  onRemoveSpell: (spell: string) => void;
  abilityDrafts: StatBlockEntry5e[];
  onAddAbility: () => void;
  onEditAbility: (index: number, key: 'name' | 'text', value: string) => void;
  onRemoveAbility: (index: number) => void;
  summaryDraft: string;
  onSummaryChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSummaryBlur: () => void;
  onFlushMechanics: () => void;
  onPatchMechanics?: (patch: Partial<ItemMechanics5e>, immediate?: boolean) => void;
}

export const ItemSpellsAndAbilitiesFields: React.FC<ItemSpellsAndAbilitiesFieldsProps> = ({
  fieldId,
  grantedSpells,
  spellDraft,
  onSpellDraftChange,
  onAddSpell,
  onRemoveSpell,
  abilityDrafts,
  onAddAbility,
  onEditAbility,
  onRemoveAbility,
  summaryDraft,
  onSummaryChange,
  onSummaryBlur,
  onFlushMechanics,
}) => (
  <div className="space-y-4">
    <div className="space-y-2">
      <label htmlFor={fieldId('mechanics-add-spell')} className={fieldLabelClasses}>
        Granted Spells
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={fieldId('mechanics-add-spell')}
          type="text"
          value={spellDraft}
          onChange={e => onSpellDraftChange(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onAddSpell();
            }
          }}
          placeholder="Add spell name (e.g. Fireball)"
          className={`${inputBaseClasses} flex-1 min-w-[12rem] px-3 py-1.5 text-sm`}
        />
        <Button type="button" variant="secondary" size="sm" onClick={onAddSpell} disabled={!spellDraft.trim()}>
          <Icons.Plus className="w-3.5 h-3.5 mr-1" />
          Add Spell
        </Button>
      </div>
      {grantedSpells && grantedSpells.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {grantedSpells.map(spell => (
            <span
              key={spell}
              className="inline-flex items-center gap-1 rounded-full border border-amber-400/25 bg-amber-400/[0.08] px-2.5 py-0.5 text-xs text-amber-100"
            >
              <span>{spell}</span>
              <button
                type="button"
                onClick={() => onRemoveSpell(spell)}
                aria-label={`Remove spell ${spell}`}
                className="text-amber-300/80 hover:text-amber-100"
              >
                <Icons.X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>

    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className={fieldLabelClasses}>Special Abilities</span>
        <Button type="button" variant="ghost" size="sm" onClick={onAddAbility}>
          <Icons.Plus className="w-3.5 h-3.5 mr-1" />
          Add Ability
        </Button>
      </div>
      {abilityDrafts.length > 0 && (
        <div className="space-y-2">
          {abilityDrafts.map((ability, idx) => (
            <div
              key={`ability-${idx}`}
              className="rounded-lg border border-white/[0.07] bg-slate-900/50 p-3 space-y-2"
            >
              <div className="flex items-center gap-2">
                <input
                  aria-label={`Ability ${idx + 1} name`}
                  type="text"
                  value={ability.name}
                  onChange={e => onEditAbility(idx, 'name', e.target.value)}
                  onBlur={onFlushMechanics}
                  placeholder="Ability name (e.g. Sunburst)"
                  className={`${inputBaseClasses} flex-1 px-2.5 py-1.5 text-sm`}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onRemoveAbility(idx)}
                  aria-label={`Remove ability ${idx + 1}`}
                >
                  <Icons.Trash className="w-3.5 h-3.5 text-red-300" />
                </Button>
              </div>
              <textarea
                aria-label={`Ability ${idx + 1} rules`}
                rows={2}
                value={ability.text ?? ability.description ?? ''}
                onChange={e => onEditAbility(idx, 'text', e.target.value)}
                onBlur={onFlushMechanics}
                placeholder="Rules text or trigger effect..."
                className={`${textareaBaseClasses} w-full px-2.5 py-1.5 text-sm`}
              />
            </div>
          ))}
        </div>
      )}
    </div>

    <div>
      <label htmlFor={fieldId('mechanics-summary')} className={`${fieldLabelClasses} mb-1.5`}>
        Mechanics Summary
      </label>
      <input
        id={fieldId('mechanics-summary')}
        type="text"
        value={summaryDraft}
        onChange={onSummaryChange}
        onBlur={onSummaryBlur}
        placeholder="e.g. +1 longsword; sheds 15 ft. candlelight and deals +1d6 radiant to undead"
        className={`${inputBaseClasses} w-full px-3 py-2 text-sm`}
      />
    </div>
  </div>
);
