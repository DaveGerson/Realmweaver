/**
 * The prepared-spell picker (plan S9c): a prepared caster's whole class list, one checkbox per
 * spell, with how many are prepared. D&D Beyond prints every spell the class could prepare, so
 * choosing is moving a spell between "listed" and "prepared"; a spell a feature grants is shown
 * ticked and fixed. Cantrips are known, not prepared, so the list starts at 1st level. Each tick
 * is an edit of the sheet's draft; "Settle" closes the class's `prepared` issue with the choice
 * as it stands. The pure rules are in `utils/build5e/issueActions`.
 */
import React, { useId, useMemo, useState } from 'react';
import type { BuildIssue, MechanicalBuild, SpellLine } from '../../../types/MechanicalBuild';
import { classPickerSpells, preparedCounts, setSpellPrepared, settleIssue } from '../../../utils/build5e/issueActions';
import { Button } from '../../common/Button';
import { inputBaseClasses } from '../../common/Textarea';
import { Chip, EmptyNote, PHONE_TARGET, ordinal } from './sheetParts';
import type { EditBuild } from './useBuildDraft';

type View = 'all' | 'prepared';
type LevelFilter = 'all' | number;

const sameKey = (spell: SpellLine): string => `${spell.name.trim().toLowerCase()}|${(spell.book ?? '').trim().toLowerCase()}`;

export interface PreparedSpellPickerProps {
  build: MechanicalBuild;
  /** The class's open `prepared` issue; "Settle" closes it. */
  issue: BuildIssue;
  /** The casting class's name, as the spells' `from` names it. */
  caster: string;
  onEdit: EditBuild;
}

export const PreparedSpellPicker: React.FC<PreparedSpellPickerProps> = ({ build, issue, caster, onEdit }) => {
  const findId = useId();
  const [query, setQuery] = useState('');
  const [view, setView] = useState<View>('all');
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');

  const spells = useMemo(() => classPickerSpells(build, caster), [build, caster]);
  const counts = useMemo(() => preparedCounts(build, caster), [build, caster]);
  const availableLevels = useMemo(
    () => [...new Set(spells.map((s) => s.level))].sort((a, b) => a - b),
    [spells],
  );

  const levels = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const byLevel = new Map<number, SpellLine[]>();
    for (const spell of spells) {
      if (view === 'prepared' && spell.state === 'listed') continue;
      if (levelFilter !== 'all' && spell.level !== levelFilter) continue;
      if (
        needle &&
        !spell.name.toLowerCase().includes(needle) &&
        !spell.notes.toLowerCase().includes(needle) &&
        !(spell.book ?? '').toLowerCase().includes(needle)
      ) {
        continue;
      }
      byLevel.set(spell.level, [...(byLevel.get(spell.level) ?? []), spell]);
    }
    return [...byLevel.entries()].sort(([a], [b]) => a - b);
  }, [spells, view, levelFilter, query]);

  // A name printed twice with the same book (review focus 2) is told apart by its place in the PDF.
  const twins = useMemo(() => {
    const seen = new Map<string, number>();
    for (const spell of spells) seen.set(sameKey(spell), (seen.get(sameKey(spell)) ?? 0) + 1);
    return new Set([...seen].filter(([, count]) => count > 1).map(([key]) => key));
  }, [spells]);

  const settleLabel = `Settle with ${counts.prepared === 0 ? 'none' : counts.prepared} prepared`;

  return (
    <div
      role="region"
      aria-label={`Prepared spells: ${caster}`}
      className="mt-3 space-y-3 rounded-lg border border-white/[0.07] bg-slate-950/50 p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <p aria-live="polite" className="text-sm text-slate-200">
            <span className="font-mono font-semibold tabular-nums text-amber-300">{`${counts.prepared} prepared`}</span>
            {counts.always > 0 ? <span className="text-slate-400">{` · ${counts.always} always prepared`}</span> : null}
          </p>
        </div>
        <Button variant="secondary" size="sm" className={PHONE_TARGET} onClick={() => onEdit((b) => settleIssue(b, issue.id))}>
          {settleLabel}
        </Button>
      </div>

      {spells.length === 0 ? (
        <EmptyNote>{`No ${caster} spells are listed.`}</EmptyNote>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <div role="group" aria-label="Show spells" className="flex flex-wrap gap-1.5">
              {([['all', 'All'], ['prepared', 'Prepared']] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  onClick={() => setView(id)}
                  className={
                    view === id
                      ? 'rounded-lg border border-amber-300/50 bg-amber-300/10 px-3 py-1.5 text-sm font-medium text-amber-100 max-md:min-h-10'
                      : 'rounded-lg border border-white/10 px-3 py-1.5 text-sm text-slate-300 hover:bg-white/[0.05] max-md:min-h-10'
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            {availableLevels.length > 0 ? (
              <div role="group" aria-label="Filter by spell level" className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={levelFilter === 'all'}
                  onClick={() => setLevelFilter('all')}
                  className={
                    levelFilter === 'all'
                      ? 'rounded-lg border border-amber-300/50 bg-amber-300/10 px-2.5 py-1 text-xs font-medium text-amber-100 max-md:min-h-10'
                      : 'rounded-lg border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/[0.05] max-md:min-h-10'
                  }
                >
                  All levels
                </button>
                {availableLevels.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    aria-pressed={levelFilter === lvl}
                    onClick={() => setLevelFilter(lvl)}
                    className={
                      levelFilter === lvl
                        ? 'rounded-lg border border-amber-300/50 bg-amber-300/10 px-2.5 py-1 text-xs font-medium text-amber-100 max-md:min-h-10'
                        : 'rounded-lg border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/[0.05] max-md:min-h-10'
                    }
                  >
                    {`${ordinal(lvl)} level`}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="max-sm:w-full">
              <label htmlFor={findId} className="sr-only">{`Find a ${caster} spell`}</label>
              <label htmlFor={findId} className="sr-only">Filter spells</label>
              <input
                id={findId}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by name, notes or book"
                className={`${inputBaseClasses} w-full px-3 py-1.5 text-sm sm:w-60 max-md:min-h-10`}
              />
            </div>
          </div>

          {levels.length === 0 ? (
            <EmptyNote>No spell matches.</EmptyNote>
          ) : (
            <div className="space-y-3">
              {levels.map(([level, inLevel]) => (
                <fieldset key={level} className="min-w-0">
                  <legend className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                    {`${ordinal(level)} level`}
                  </legend>
                  <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                    {inLevel.map((spell) => (
                      <li key={spell.id}>
                        <label className="flex min-h-8 items-center gap-2 text-sm text-slate-200 max-md:min-h-10 max-md:flex-wrap max-md:gap-y-0.5">
                          <input
                            type="checkbox"
                            className="max-md:h-5 max-md:w-5"
                            aria-label={[
                              spell.name,
                              spell.state === 'always' ? 'always prepared' : '',
                              spell.book ?? '',
                              twins.has(sameKey(spell)) ? (spell.source ?? '') : '',
                            ].filter((part) => part !== '').join(', ')}
                            checked={spell.state !== 'listed'}
                            disabled={spell.state === 'always'}
                            onChange={(event) => {
                              const prepared = event.target.checked;
                              onEdit((b) => setSpellPrepared(b, spell.id, prepared));
                            }}
                          />
                          <span>{spell.name}</span>
                          {spell.state === 'always' ? <Chip tone="edited">always</Chip> : null}
                          {spell.book ? <span className="font-mono text-[10px] text-slate-500">{spell.book}</span> : null}
                          {twins.has(sameKey(spell)) && spell.source ? (
                            <span className="font-mono text-[10px] text-slate-500">{spell.source}</span>
                          ) : null}
                        </label>
                      </li>
                    ))}
                  </ul>
                </fieldset>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
