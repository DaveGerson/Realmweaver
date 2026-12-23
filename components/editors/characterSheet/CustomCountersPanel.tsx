import React, { useState } from 'react';
import type { CounterRecharge, CustomCounter, MechanicalBuild } from '../../../types/MechanicalBuild';
import {
  COUNTER_MAX,
  COUNTER_NAME_MAX,
  MAX_COUNTERS,
  addCounter,
  editCounter,
  removeCounter,
} from '../../../utils/build5e/editSheet';
import { Button } from '../../common/Button';
import { Icons } from '../../common/Icons';
import { inputBaseClasses } from '../../common/Textarea';
import { EmptyNote, LABEL, PHONE_TARGET, Panel } from './sheetParts';
import { NumberField, TextField } from './sheetFields';
import type { EditBuild } from './useBuildDraft';

const RECHARGE_OPTIONS: ReadonlyArray<{ value: CounterRecharge; label: string }> = [
  { value: 'none', label: 'Manual' },
  { value: 'short', label: 'Short rest' },
  { value: 'long', label: 'Long rest' },
];

const PrepCounterRow: React.FC<{
  counter: CustomCounter;
  onEdit: EditBuild;
}> = ({ counter, onEdit }) => {
  const hasMax = typeof counter.max === 'number';
  const maxBound = hasMax ? counter.max! : 9999;

  return (
    <li className="flex flex-wrap items-end gap-2 rounded-lg border border-white/[0.07] bg-slate-950/50 p-2.5">
      <div className="min-w-[10rem] flex-1">
        <span className={LABEL}>Name</span>
        <TextField
          aria-label={`Counter ${counter.name} name`}
          value={counter.name}
          maxLength={COUNTER_NAME_MAX}
          className="mt-1 w-full"
          onCommit={(name) => onEdit((b) => editCounter(b, counter.id, { name }))}
        />
      </div>
      <div className="w-20">
        <span className={LABEL}>Current</span>
        <NumberField
          aria-label={`Counter ${counter.name} current`}
          value={counter.current}
          min={0}
          max={maxBound}
          className="mt-1 w-full"
          onCommit={(current) => onEdit((b) => editCounter(b, counter.id, { current }))}
        />
      </div>
      <div className="w-24">
        <span className={LABEL}>Max</span>
        <TextField
          aria-label={`Counter ${counter.name} max`}
          value={hasMax ? String(counter.max) : ''}
          placeholder="None"
          className="mt-1 w-full text-center font-mono tabular-nums"
          onCommit={(raw) => {
            const trimmed = raw.trim();
            if (trimmed === '') {
              onEdit((b) => editCounter(b, counter.id, { max: null }));
              return;
            }
            if (/^\d+$/.test(trimmed)) {
              const parsed = Number(trimmed);
              if (Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= 9999) {
                onEdit((b) => editCounter(b, counter.id, { max: parsed }));
              }
            }
          }}
        />
      </div>
      <div className="w-28">
        <span className={LABEL}>Recharge</span>
        <select
          aria-label={`Counter ${counter.name} recharge`}
          value={counter.recharge ?? 'none'}
          onChange={(e) =>
            onEdit((b) => editCounter(b, counter.id, { recharge: e.target.value as CounterRecharge }))
          }
          className={`${inputBaseClasses} mt-1 w-full px-2 py-1 text-sm`}
        >
          {RECHARGE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={`Remove counter ${counter.name}`}
        onClick={() => onEdit((b) => removeCounter(b, counter.id))}
        className={`${PHONE_TARGET} text-slate-400 hover:text-red-300`}
      >
        <Icons.Trash className="h-4 w-4" aria-hidden="true" />
      </Button>
    </li>
  );
};

function evaluateNewCounter(name: string, maxRaw: string, existingCount: number) {
  const trimmedName = name.trim();
  const trimmedMax = maxRaw.trim();
  const parsedMax = /^\d+$/.test(trimmedMax) ? Number(trimmedMax) : null;
  const maxValid =
    trimmedMax === '' ||
    (parsedMax !== null && Number.isSafeInteger(parsedMax) && parsedMax >= 0 && parsedMax <= COUNTER_MAX);
  const atLimit = existingCount >= MAX_COUNTERS;
  const nameValid = trimmedName.length > 0 && trimmedName.length <= COUNTER_NAME_MAX;
  return {
    atLimit,
    trimmedName,
    parsedMax,
    canSubmit: !atLimit && nameValid && maxValid,
  };
}

export const CustomCountersPanel: React.FC<{
  build: MechanicalBuild;
  onEdit: EditBuild;
}> = ({ build, onEdit }) => {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newMax, setNewMax] = useState('');
  const [newRecharge, setNewRecharge] = useState<CounterRecharge>('none');
  const counters = build.counters ?? [];
  const draft = evaluateNewCounter(newName, newMax, counters.length);

  const handleAdd = (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.canSubmit) return;
    onEdit((b) =>
      addCounter(b, {
        name: draft.trimmedName,
        ...(draft.parsedMax !== null ? { max: draft.parsedMax, current: draft.parsedMax } : { current: 0 }),
        recharge: newRecharge,
      }),
    );
    setNewName('');
    setNewMax('');
    setNewRecharge('none');
    setAdding(false);
  };

  return (
    <Panel
      title="Custom counters"
      actions={
        !adding ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={draft.atLimit}
            className={PHONE_TARGET}
            onClick={() => setAdding(true)}
          >
            <Icons.Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Add counter
          </Button>
        ) : undefined
      }
    >
      {draft.atLimit && (
        <p className="mb-2 text-xs text-amber-200/80">
          Maximum of {MAX_COUNTERS} custom counters reached.
        </p>
      )}
      {adding && (
        <form onSubmit={handleAdd} className="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-amber-300/25 bg-slate-950/60 p-2.5">
          <label className="min-w-[10rem] flex-1 text-xs text-slate-300">
            Name
            <input
              type="text"
              maxLength={COUNTER_NAME_MAX}
              value={newName}
              placeholder="e.g. Sorcery Points"
              onChange={(e) => setNewName(e.target.value)}
              className={`${inputBaseClasses} mt-1 w-full px-2 py-1 text-sm`}
            />
          </label>
          <label className="w-24 text-xs text-slate-300">
            Max
            <input
              type="number"
              min={0}
              max={COUNTER_MAX}
              value={newMax}
              placeholder="Optional"
              onChange={(e) => setNewMax(e.target.value)}
              className={`${inputBaseClasses} mt-1 w-full px-2 py-1 text-sm tabular-nums`}
            />
          </label>
          <label className="w-28 text-xs text-slate-300">
            Recharge
            <select
              value={newRecharge}
              onChange={(e) => setNewRecharge(e.target.value as CounterRecharge)}
              className={`${inputBaseClasses} mt-1 w-full px-2 py-1 text-sm`}
            >
              {RECHARGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(false)}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={!draft.canSubmit}>
            Save
          </Button>
        </form>
      )}
      {counters.length === 0 ? (
        <EmptyNote>No custom counters listed.</EmptyNote>
      ) : (
        <ul className="space-y-2">
          {counters.map((counter) => (
            <PrepCounterRow key={counter.id} counter={counter} onEdit={onEdit} />
          ))}
        </ul>
      )}
    </Panel>
  );
};
