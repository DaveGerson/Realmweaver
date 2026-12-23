import React from 'react';
import type { StatBlock5e, StatFeature } from '../../../types/StatBlock5e';
import { inputBaseClasses, textareaBaseClasses } from '../../common/Textarea';
import { fieldLabelClasses } from '../../common/fieldStyles';
import { Button } from '../../common/Button';

type Spellcasting = NonNullable<StatBlock5e['spellcasting']>;
type FeatureSectionKey = 'traits' | 'actions' | 'bonusActions' | 'reactions';

export interface StatBlockFeaturesEditorProps {
  block: StatBlock5e;
  onPatch: (field: string, mutate: (next: StatBlock5e) => void) => void;
  disabled?: boolean;
}

const FEATURE_SECTIONS: ReadonlyArray<{ key: FeatureSectionKey; label: string; addLabel: string }> = [
  { key: 'traits', label: 'Traits', addLabel: 'Add trait' },
  { key: 'actions', label: 'Actions', addLabel: 'Add action' },
  { key: 'bonusActions', label: 'Bonus Actions', addLabel: 'Add bonus action' },
  { key: 'reactions', label: 'Reactions', addLabel: 'Add reaction' },
];

function mutateFeatureList(
  block: StatBlock5e,
  key: FeatureSectionKey,
  updater: (list: StatFeature[]) => StatFeature[],
  onPatch: (field: string, mutate: (next: StatBlock5e) => void) => void,
): void {
  const nextList = updater([...(block[key] ?? [])]);
  onPatch(key, (next) => {
    if (nextList.length > 0) next[key] = nextList;
    else delete next[key];
  });
}

function formatSpellsText(spellcasting?: Spellcasting): string {
  if (!spellcasting) return '';
  return [...(spellcasting.atWill ?? []), ...(spellcasting.spells ?? []).map((sp) => sp.name)].join(', ');
}

function patchSpellcasting(
  updates: Partial<Spellcasting>,
  onPatch: (field: string, mutate: (next: StatBlock5e) => void) => void,
): void {
  onPatch('spellcasting', (next) => {
    const base: Spellcasting = next.spellcasting ?? { ability: 'int' };
    const merged: Spellcasting = { ...base, ...updates };
    if (!merged.ability.trim() && !merged.spells?.length && !merged.atWill?.length) {
      delete next.spellcasting;
    } else {
      next.spellcasting = merged;
    }
  });
}

const FeatureListGroup: React.FC<{
  sectionKey: FeatureSectionKey;
  label: string;
  addLabel: string;
  block: StatBlock5e;
  onPatch: (field: string, mutate: (next: StatBlock5e) => void) => void;
  disabled: boolean;
}> = ({ sectionKey, label, addLabel, block, onPatch, disabled }) => {
  const items = block[sectionKey] ?? [];
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className={fieldLabelClasses}>{label}</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() =>
            mutateFeatureList(block, sectionKey, (list) => [...list, { name: 'New Entry', text: '' }], onPatch)
          }
        >
          {addLabel}
        </Button>
      </div>
      {items.map((item, idx) => (
        <div key={`${sectionKey}-${idx}`} className="space-y-1 rounded border border-white/[0.06] bg-slate-950/50 p-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              aria-label={`${label} ${idx + 1} name`}
              className={`${inputBaseClasses} flex-1 py-1 text-xs`}
              value={item.name}
              disabled={disabled}
              onChange={(e) => {
                const value = e.target.value;
                mutateFeatureList(
                  block,
                  sectionKey,
                  (list) => list.map((f, i) => (i === idx ? { ...f, name: value || 'Unnamed' } : f)),
                  onPatch,
                );
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() =>
                mutateFeatureList(block, sectionKey, (list) => list.filter((_, i) => i !== idx), onPatch)
              }
            >
              Remove
            </Button>
          </div>
          <textarea
            aria-label={`${label} ${idx + 1} text`}
            rows={2}
            className={`${textareaBaseClasses} w-full py-1 text-xs`}
            value={item.text}
            disabled={disabled}
            onChange={(e) => {
              const value = e.target.value;
              mutateFeatureList(
                block,
                sectionKey,
                (list) => list.map((f, i) => (i === idx ? { ...f, text: value } : f)),
                onPatch,
              );
            }}
          />
        </div>
      ))}
    </div>
  );
};

export const StatBlockFeaturesEditor: React.FC<StatBlockFeaturesEditorProps> = ({
  block,
  onPatch,
  disabled = false,
}) => {
  const fieldClass = `${inputBaseClasses} py-1.5 text-xs`;
  const sc = block.spellcasting;

  return (
    <details className="rounded-lg border border-white/[0.08] bg-slate-900/40 px-3 py-2">
      <summary className="cursor-pointer select-none text-xs font-semibold text-slate-200">
        Traits, Actions &amp; Spellcasting
      </summary>
      <div className="mt-3 space-y-4">
        {FEATURE_SECTIONS.map((sec) => (
          <FeatureListGroup
            key={sec.key}
            sectionKey={sec.key}
            label={sec.label}
            addLabel={sec.addLabel}
            block={block}
            onPatch={onPatch}
            disabled={disabled}
          />
        ))}

        <div className="space-y-2 border-t border-white/[0.06] pt-2">
          <span className={fieldLabelClasses}>Spellcasting</span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="space-y-1">
              <span className={fieldLabelClasses}>Ability</span>
              <input
                type="text"
                className={fieldClass}
                value={sc?.ability ?? ''}
                placeholder="int"
                disabled={disabled}
                onChange={(e) => patchSpellcasting({ ability: e.target.value }, onPatch)}
              />
            </label>
            <label className="space-y-1">
              <span className={fieldLabelClasses}>Save DC</span>
              <input
                type="number"
                className={fieldClass}
                value={sc?.saveDc ?? ''}
                disabled={disabled}
                onChange={(e) => {
                  const n = Number.parseInt(e.target.value, 10);
                  patchSpellcasting({ saveDc: Number.isFinite(n) ? n : undefined }, onPatch);
                }}
              />
            </label>
            <label className="space-y-1">
              <span className={fieldLabelClasses}>Attack Bonus</span>
              <input
                type="number"
                className={fieldClass}
                value={sc?.attackBonus ?? ''}
                disabled={disabled}
                onChange={(e) => {
                  const n = Number.parseInt(e.target.value, 10);
                  patchSpellcasting({ attackBonus: Number.isFinite(n) ? n : undefined }, onPatch);
                }}
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className={fieldLabelClasses}>Spells (comma-separated)</span>
            <input
              type="text"
              className={fieldClass}
              defaultValue={formatSpellsText(sc)}
              key={`spells-${block.name}`}
              disabled={disabled}
              onBlur={(e) => {
                const names = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                patchSpellcasting(
                  { spells: names.length > 0 ? names.map((name) => ({ name, state: 'prepared' })) : undefined },
                  onPatch,
                );
              }}
            />
          </label>
        </div>
      </div>
    </details>
  );
};
