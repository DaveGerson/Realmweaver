import React, { useEffect, useId, useState } from 'react';
import { Button } from '../common/Button';
import { fieldLabelClasses } from '../common/fieldStyles';
import { Icons } from '../common/Icons';
import { inputBaseClasses } from '../common/Textarea';

export const MAX_ENTITY_ALIASES = 5;
export const MAX_ENTITY_ALIAS_LENGTH = 40;

export interface EntityAliasesFieldProps {
  entityId: string;
  primaryName: string;
  aliases?: string[];
  onChange: (next: string[] | undefined) => void;
  placeholder?: string;
}

function cleanAlias(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_ENTITY_ALIAS_LENGTH);
}

export function normalizeEntityAliases(
  entries: readonly string[],
  primaryName: string,
): string[] | undefined {
  const primaryKey = cleanAlias(primaryName).toLowerCase();
  const seen = new Set<string>(primaryKey ? [primaryKey] : []);
  const out: string[] = [];
  for (const raw of entries) {
    const cleaned = cleanAlias(raw);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= MAX_ENTITY_ALIASES) break;
  }
  return out.length > 0 ? out : undefined;
}

export const EntityAliasesField: React.FC<EntityAliasesFieldProps> = ({
  entityId,
  primaryName,
  aliases,
  onChange,
  placeholder = 'Short name, title, or moniker… (Enter or comma to add)',
}) => {
  const inputId = useId();
  const [draft, setDraft] = useState('');

  // Editors stay mounted across entity navigation (components/CLAUDE.md).
  useEffect(() => {
    setDraft('');
  }, [entityId]);

  const current = (aliases ?? []).filter((a) => typeof a === 'string' && a.trim().length > 0);
  const atCap = current.length >= MAX_ENTITY_ALIASES;

  const commitParts = (rawText: string) => {
    const parts = rawText.split(',').map(cleanAlias).filter(Boolean);
    if (parts.length === 0) {
      setDraft('');
      return;
    }
    const next = normalizeEntityAliases([...current, ...parts], primaryName);
    setDraft('');
    const unchanged =
      (next?.length ?? 0) === current.length &&
      (next ?? []).every((val, idx) => val === current[idx]);
    if (!unchanged) {
      onChange(next);
    }
  };

  const handleRemove = (index: number) => {
    const remaining = current.filter((_, idx) => idx !== index);
    onChange(remaining.length > 0 ? remaining : undefined);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      if (draft.trim()) {
        e.preventDefault();
        commitParts(draft);
      } else if (e.key === ',') {
        e.preventDefault();
      }
      return;
    }
    if (e.key === 'Backspace' && draft === '' && current.length > 0) {
      e.preventDefault();
      handleRemove(current.length - 1);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val.includes(',')) {
      const pieces = val.split(',');
      const trailing = pieces.pop() ?? '';
      const ready = pieces.join(',');
      if (ready.trim()) {
        const parts = ready.split(',').map(cleanAlias).filter(Boolean);
        const next = normalizeEntityAliases([...current, ...parts], primaryName);
        onChange(next);
      }
      setDraft(trailing.slice(0, MAX_ENTITY_ALIAS_LENGTH));
      return;
    }
    setDraft(val);
  };

  const handleBlur = () => {
    if (draft.trim()) {
      commitParts(draft);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1.5">
        <label htmlFor={inputId} className={fieldLabelClasses}>
          Aliases
        </label>
        <span className="text-[11px] text-slate-500">
          {current.length}/{MAX_ENTITY_ALIASES}
        </span>
      </div>
      <p className="text-xs text-slate-500 mb-2">
        Standing short names, titles, or monikers used in notes and narration.
      </p>
      {current.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 mb-2" aria-label="Entity aliases">
          {current.map((alias, index) => (
            <li
              key={`${index}-${alias}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/20 bg-amber-500/[0.06] px-2.5 py-1 text-xs text-amber-100"
            >
              <span>{alias}</span>
              <button
                type="button"
                onClick={() => handleRemove(index)}
                aria-label={`Remove alias: ${alias}`}
                className="rounded p-0.5 text-amber-200/60 hover:text-red-300 focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-400"
              >
                <Icons.X className="w-3 h-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!atCap && (
        <div className="flex gap-2">
          <input
            id={inputId}
            type="text"
            value={draft}
            maxLength={MAX_ENTITY_ALIAS_LENGTH}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onBlur={handleBlur}
            data-adds-on-blur
            placeholder={placeholder}
            aria-label="New alias"
            className={`${inputBaseClasses} min-w-0 flex-1 px-3 py-2 text-sm`}
          />
          <Button
            variant="ghost"
            size="sm"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => commitParts(draft)}
            disabled={!draft.trim()}
          >
            <Icons.Plus className="w-3.5 h-3.5 mr-1" /> Add alias
          </Button>
        </div>
      )}
    </div>
  );
};
