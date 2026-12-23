import React, { useId } from 'react';
import type { StatBlock5e } from '../../../types/StatBlock5e';
import { inputBaseClasses } from '../../common/Textarea';
import { fieldLabelClasses } from '../../common/fieldStyles';

type CreatureSize = NonNullable<StatBlock5e['size']>;
const SIZES: readonly CreatureSize[] = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'];
const ABILITY_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
const SPEED_KEYS = ['walk', 'fly', 'swim', 'climb', 'burrow'] as const;
type DefenseFieldKey = 'resistances' | 'immunities' | 'vulnerabilities' | 'conditionImmunities';

export interface StatBlockIdentityAndDefensesProps {
  block: StatBlock5e;
  onPatch: (field: string, mutate: (next: StatBlock5e) => void) => void;
  disabled?: boolean;
}

function parseOptionalNonNeg(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function parseBonusMap(raw: string): Record<string, number> | undefined {
  const out: Record<string, number> = {};
  for (const part of raw.split(',')) {
    const match = part.trim().match(/^([A-Za-z][A-Za-z\s'-]{0,30})\s*([+-]?\d+)$/);
    if (match) out[match[1].trim()] = Number.parseInt(match[2], 10);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function formatBonusMap(map?: Record<string, number>): string {
  return map ? Object.entries(map).map(([k, v]) => `${k} ${v >= 0 ? `+${v}` : v}`).join(', ') : '';
}

function parseCommaList(raw: string): string[] | undefined {
  const items = raw.split(',').map((s) => s.trim()).filter(Boolean);
  return items.length > 0 ? items : undefined;
}

const DEFENSE_FIELDS: ReadonlyArray<{ key: DefenseFieldKey; label: string }> = [
  { key: 'resistances', label: 'Resistances' },
  { key: 'immunities', label: 'Immunities' },
  { key: 'vulnerabilities', label: 'Vulnerabilities' },
  { key: 'conditionImmunities', label: 'Condition Immunities' },
];

const IdentityFieldsRow: React.FC<{
  block: StatBlock5e;
  baseId: string;
  fieldClass: string;
  disabled: boolean;
  onPatch: (field: string, mutate: (next: StatBlock5e) => void) => void;
}> = ({ block, baseId, fieldClass, disabled, onPatch }) => (
  <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
    <label className="space-y-1">
      <span className={fieldLabelClasses}>Name</span>
      <input
        id={`${baseId}-name`}
        type="text"
        className={fieldClass}
        value={block.name}
        disabled={disabled}
        onChange={(e) => {
          const value = e.target.value;
          onPatch('name', (next) => { next.name = value || 'Unnamed Creature'; });
        }}
      />
    </label>
    <label className="space-y-1">
      <span className={fieldLabelClasses}>Size</span>
      <select
        id={`${baseId}-size`}
        className={fieldClass}
        value={block.size ?? 'medium'}
        disabled={disabled}
        onChange={(e) => {
          const value = e.target.value as CreatureSize;
          onPatch('size', (next) => { next.size = value; });
        }}
      >
        {SIZES.map((size) => (
          <option key={size} value={size}>{size}</option>
        ))}
      </select>
    </label>
    <label className="space-y-1">
      <span className={fieldLabelClasses}>Creature Type</span>
      <input
        type="text"
        className={fieldClass}
        value={block.creatureType ?? ''}
        disabled={disabled}
        placeholder="Humanoid"
        onChange={(e) => {
          const value = e.target.value;
          onPatch('creatureType', (next) => {
            if (value.trim()) next.creatureType = value;
            else delete next.creatureType;
          });
        }}
      />
    </label>
    <label className="space-y-1">
      <span className={fieldLabelClasses}>Alignment</span>
      <input
        type="text"
        className={fieldClass}
        value={block.alignment ?? ''}
        disabled={disabled}
        placeholder="neutral"
        onChange={(e) => {
          const value = e.target.value;
          onPatch('alignment', (next) => {
            if (value.trim()) next.alignment = value;
            else delete next.alignment;
          });
        }}
      />
    </label>
  </div>
);

const AbilitiesAndSpeedsGrid: React.FC<{
  block: StatBlock5e;
  fieldClass: string;
  disabled: boolean;
  onPatch: (field: string, mutate: (next: StatBlock5e) => void) => void;
}> = ({ block, fieldClass, disabled, onPatch }) => (
  <>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
      {ABILITY_KEYS.map((ab) => (
        <label key={ab} className="space-y-1">
          <span className={fieldLabelClasses}>{ab.toUpperCase()}</span>
          <input
            type="number"
            min={1}
            max={30}
            className={fieldClass}
            value={block.abilities?.[ab] ?? ''}
            disabled={disabled}
            onChange={(e) => {
              const score = parseOptionalNonNeg(e.target.value);
              onPatch(`abilities.${ab}`, (next) => {
                const abilities = { ...(next.abilities ?? {}) };
                if (score === undefined) delete abilities[ab];
                else abilities[ab] = score;
                if (Object.keys(abilities).length > 0) next.abilities = abilities;
                else delete next.abilities;
              });
            }}
          />
        </label>
      ))}
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {SPEED_KEYS.map((mode) => (
        <label key={mode} className="space-y-1">
          <span className={fieldLabelClasses}>Speed ({mode})</span>
          <input
            type="number"
            min={0}
            className={fieldClass}
            value={block.speed?.[mode] ?? ''}
            disabled={disabled}
            onChange={(e) => {
              const feet = parseOptionalNonNeg(e.target.value);
              onPatch(`speed.${mode}`, (next) => {
                const speed = { ...(next.speed ?? {}) };
                if (feet === undefined) delete speed[mode];
                else speed[mode] = feet;
                if (Object.keys(speed).length > 0) next.speed = speed;
                else delete next.speed;
              });
            }}
          />
        </label>
      ))}
    </div>
  </>
);

const SavesSkillsAndDefensesGrid: React.FC<{
  block: StatBlock5e;
  fieldClass: string;
  disabled: boolean;
  onPatch: (field: string, mutate: (next: StatBlock5e) => void) => void;
}> = ({ block, fieldClass, disabled, onPatch }) => (
  <>
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <label className="space-y-1">
        <span className={fieldLabelClasses}>Saving Throws (e.g. dex +4, con +3)</span>
        <input
          type="text"
          className={fieldClass}
          defaultValue={formatBonusMap(block.saves)}
          key={`saves-${block.name}`}
          disabled={disabled}
          onBlur={(e) => {
            const parsed = parseBonusMap(e.target.value);
            onPatch('saves', (next) => {
              if (parsed) next.saves = parsed;
              else delete next.saves;
            });
          }}
        />
      </label>
      <label className="space-y-1">
        <span className={fieldLabelClasses}>Skills (e.g. Perception +4, Stealth +6)</span>
        <input
          type="text"
          className={fieldClass}
          defaultValue={formatBonusMap(block.skills)}
          key={`skills-${block.name}`}
          disabled={disabled}
          onBlur={(e) => {
            const parsed = parseBonusMap(e.target.value);
            onPatch('skills', (next) => {
              if (parsed) next.skills = parsed;
              else delete next.skills;
            });
          }}
        />
      </label>
    </div>
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <label className="space-y-1">
        <span className={fieldLabelClasses}>Senses</span>
        <input
          type="text"
          className={fieldClass}
          value={block.senses?.text ?? ''}
          disabled={disabled}
          placeholder="Darkvision 60 ft., Passive Perception 12"
          onChange={(e) => {
            const text = e.target.value;
            onPatch('senses', (next) => {
              if (text.trim()) next.senses = { ...(next.senses ?? {}), text };
              else delete next.senses;
            });
          }}
        />
      </label>
      <label className="space-y-1">
        <span className={fieldLabelClasses}>Languages</span>
        <input
          type="text"
          className={fieldClass}
          value={block.languages ?? ''}
          disabled={disabled}
          placeholder="Common"
          onChange={(e) => {
            const languages = e.target.value;
            onPatch('languages', (next) => {
              if (languages.trim()) next.languages = languages;
              else delete next.languages;
            });
          }}
        />
      </label>
    </div>
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {DEFENSE_FIELDS.map(({ key, label }) => (
        <label key={key} className="space-y-1">
          <span className={fieldLabelClasses}>{label}</span>
          <input
            type="text"
            className={fieldClass}
            defaultValue={(block[key] ?? []).join(', ')}
            key={`${key}-${block.name}`}
            disabled={disabled}
            onBlur={(e) => {
              const list = parseCommaList(e.target.value);
              onPatch(key, (next) => {
                if (list) next[key] = list;
                else delete next[key];
              });
            }}
          />
        </label>
      ))}
    </div>
  </>
);

export const StatBlockIdentityAndDefenses: React.FC<StatBlockIdentityAndDefensesProps> = ({
  block,
  onPatch,
  disabled = false,
}) => {
  const baseId = useId();
  const fieldClass = `${inputBaseClasses} py-1.5 text-xs`;

  return (
    <details className="rounded-lg border border-white/[0.08] bg-slate-900/40 px-3 py-2">
      <summary className="cursor-pointer select-none text-xs font-semibold text-slate-200">
        Identity, Speeds, Saves &amp; Defenses
      </summary>
      <div className="mt-3 space-y-3">
        <IdentityFieldsRow block={block} baseId={baseId} fieldClass={fieldClass} disabled={disabled} onPatch={onPatch} />
        <AbilitiesAndSpeedsGrid block={block} fieldClass={fieldClass} disabled={disabled} onPatch={onPatch} />
        <SavesSkillsAndDefensesGrid block={block} fieldClass={fieldClass} disabled={disabled} onPatch={onPatch} />
      </div>
    </details>
  );
};
