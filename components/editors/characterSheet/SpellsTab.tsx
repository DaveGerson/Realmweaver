/**
 * The sheet's Spells tab: each casting class with the spell save DC and attack bonus its ability
 * gives, the slots (pact slots apart), and every spell the manifest listed, by level. A prepared
 * caster's whole class list is on the sheet, so the tab filters by how a spell is held (always,
 * prepared, listed) and by name. A spell printed twice is two rows.
 *
 * Editable (plan S9b): a spell can be added, edited and removed. An edit opens the spell's dialog
 * (`ListDialog`) and lands on the sheet's draft build through `onEdit`; a removal asks first. The
 * casting classes and the spell slots are edited the same way (review batch B2): a class (its name
 * and ability), a slot line (level, how many, pact magic or not), each added, edited and removed
 * through `CastingDialogs`. The prepared-spell choice and the checks follow a renamed class.
 */
import React, { useMemo, useState } from 'react';
import type { MechanicalBuild, SpellLine } from '../../../types/MechanicalBuild';
import { computed } from '../../../utils/build5e/derive';
import { printedMarks } from '../../../utils/build5e/checks';
import { ABILITY_ABBR } from '../../../utils/build5e/labels';
import { inputBaseClasses } from '../../common/Textarea';
import { removeLine } from '../../../utils/build5e/editLists';
import { removeCasting, removeSlot } from '../../../utils/build5e/editSheet';
import { classPickerSpells, preparedCaster, preparedCounts, togglePreparedSpell } from '../../../utils/build5e/issueActions';
import { Switch } from '../../common/Switch';
import { Chip, EmptyNote, LineBadges, Panel, PdfMark, ordinal, signed } from './sheetParts';
import { CastingDialog, SlotDialog, slotName } from './CastingDialogs';
import { AddLineButton, LineActions } from './LineActions';
import { ActionsCell, Cell, LineRow, LineTable, NameCell } from './lineTable';
import { ListDialog, type OpenLine } from './ListDialog';
import type { EditBuild } from './useBuildDraft';

type StateFilter = 'all' | SpellLine['state'];
type LevelFilter = 'all' | number;

const FILTERS: { id: StateFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'always', label: 'Always' },
  { id: 'prepared', label: 'Prepared' },
  { id: 'listed', label: 'Listed' },
];

const STATE_TONE: Record<SpellLine['state'], 'srd' | 'edited' | 'quiet'> = {
  always: 'edited',
  prepared: 'srd',
  listed: 'quiet',
};

function SlotCapacityPips({ max, pact = false }: { max: number; pact?: boolean }) {
  if (!Number.isFinite(max) || max <= 0 || max > 9) return null;
  const dotClass = pact
    ? 'h-2 w-2 rounded-full border border-amber-300/60 bg-amber-300/80'
    : 'h-2 w-2 rounded-full bg-amber-300/85';
  return (
    <span aria-hidden="true" data-slot-pips="" className="inline-flex items-center gap-1">
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={dotClass} />
      ))}
    </span>
  );
}

/** The columns of the casting classes table and of the spell tables: each header and the label of the cell under it. */
const CASTING_COLUMNS = { name: 'Class', ability: 'Ability', saveDc: 'Spell save DC', attack: 'Spell attack' } as const;
const SPELL_COLUMNS = {
  name: 'Spell',
  held: 'Held',
  from: 'From',
  saveOrAttack: 'Save / attack',
  castingTime: 'Cast',
  range: 'Range',
  components: 'Comp.',
  duration: 'Duration',
  notes: 'Notes',
} as const;

const levelTitle = (level: number): string => (level <= 0 ? 'Cantrips' : `${ordinal(level)} level`);

/** What the toggle can change: a spell from 1st level up that no feature grants (a cantrip is known, an `always` spell is fixed). */
const canToggle = (spell: SpellLine): boolean => spell.level >= 1 && spell.state !== 'always';

/** The switch's name: "Prepare Shield", with the class when two lines share the name ("Prepare Hex (Warlock)"). */
const toggleLabel = (spell: SpellLine, sharing: number): string =>
  `Prepare ${spell.name}${sharing > 1 && spell.from ? ` (${spell.from})` : ''}`;

/**
 * The line under a casting class's name: how many of its spells are prepared (and how many a feature
 * grants), and, while its prepared-spell decision is open, the reminder to tick them. Nothing for a
 * class with no spell from 1st level on the sheet.
 */
function preparedLine(
  build: MechanicalBuild,
  castingId: string,
  className: string,
): { counts: string; open: boolean } | null {
  if (classPickerSpells(build, className).length === 0) return null;
  const { prepared, always } = preparedCounts(build, className);
  const matchingIssue = build.issues.find(
    (issue) => issue.kind === 'prepared' && preparedCaster(build, issue)?.id === castingId,
  );
  return {
    counts: `${prepared} prepared${always > 0 ? ` · ${always} always` : ''}`,
    open: matchingIssue?.status === 'open',
  };
}

export const SpellsTab: React.FC<{ build: MechanicalBuild; onEdit: EditBuild }> = ({ build, onEdit }) => {
  const [open, setOpen] = useState<OpenLine | null>(null);
  /** The casting or slot dialog: `id` names the line to edit, none adds one. */
  const [castingOpen, setCastingOpen] = useState<{ id?: string } | null>(null);
  const [slotOpen, setSlotOpen] = useState<{ id?: string } | null>(null);
  const [filter, setFilter] = useState<StateFilter>('all');
  const [preparedOnly, setPreparedOnly] = useState(false);
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [query, setQuery] = useState('');
  const now = useMemo(() => computed(build), [build]);
  // The PDF's printed DC and attack bonus where they differ from the formula, a dismissed one too (shown as accepted).
  const printed = useMemo(() => printedMarks(build), [build]);

  const hasPreparedCaster = useMemo(
    () => build.casting.some((c) => classPickerSpells(build, c.className).length > 0) || build.spells.some((s) => s.level >= 1),
    [build],
  );

  const availableLevels = useMemo(
    () => [...new Set(build.spells.map((s) => Math.max(0, s.level)))].sort((a, b) => a - b),
    [build.spells],
  );

  const counts = useMemo(() => {
    const out: Record<StateFilter, number> = { all: build.spells.length, always: 0, prepared: 0, listed: 0 };
    for (const spell of build.spells) out[spell.state] += 1;
    return out;
  }, [build.spells]);

  const levels = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const shown = build.spells.filter((spell) => {
      const normLevel = Math.max(0, spell.level);
      if (filter !== 'all' && spell.state !== filter) return false;
      if (preparedOnly && spell.state !== 'prepared' && spell.state !== 'always') return false;
      if (levelFilter !== 'all' && normLevel !== levelFilter) return false;
      if (!needle) return true;
      return (
        spell.name.toLowerCase().includes(needle) ||
        spell.from.toLowerCase().includes(needle) ||
        spell.notes.toLowerCase().includes(needle) ||
        spell.castingTime.toLowerCase().includes(needle) ||
        spell.saveOrAttack.toLowerCase().includes(needle) ||
        (spell.book ?? '').toLowerCase().includes(needle)
      );
    });
    const byLevel = new Map<number, SpellLine[]>();
    for (const spell of shown) {
      const level = Math.max(0, spell.level);
      byLevel.set(level, [...(byLevel.get(level) ?? []), spell]);
    }
    return [...byLevel.entries()].sort(([a], [b]) => a - b);
  }, [build.spells, filter, preparedOnly, levelFilter, query]);

  // A spell printed twice has two Edit buttons of one name: the class or feature each comes from tells them apart.
  const sameName = useMemo(() => {
    const counts = new Map<string, number>();
    for (const spell of build.spells) counts.set(spell.name, (counts.get(spell.name) ?? 0) + 1);
    return counts;
  }, [build.spells]);

  const ordinarySlots = build.slots.filter((slot) => !slot.pact).sort((a, b) => a.level - b.level);
  const pactSlots = build.slots.filter((slot) => slot.pact).sort((a, b) => a.level - b.level);

  return (
    <div className="space-y-6">
      <Panel title="Spellcasting" actions={<AddLineButton label="Add casting class" noun="casting class" onClick={() => setCastingOpen({})} />}>
        {build.casting.length === 0 ? (
          <EmptyNote>No spellcasting class listed.</EmptyNote>
        ) : (
          <LineTable columns={CASTING_COLUMNS} minWidth="md:min-w-[28rem]">
            {build.casting.map((line, i) => {
              const dc = printed.get(`casting:${line.id}:saveDc`);
              const attack = printed.get(`casting:${line.id}:attackBonus`);
              const prepared = preparedLine(build, line.id, line.className);
              return (
                <LineRow key={line.id}>
                  <NameCell>
                    <span className="font-serif font-semibold text-slate-100">{line.className}</span> <LineBadges line={line} />
                    {prepared ? (
                      <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        {prepared.open ? <span className="text-amber-200/90">Choose your prepared spells below.</span> : null}
                        <span data-testid={`prepared-count-${line.className.toLowerCase()}`}>{prepared.counts}</span>
                      </span>
                    ) : null}
                  </NameCell>
                  <Cell label={CASTING_COLUMNS.ability}>{ABILITY_ABBR[line.ability]}</Cell>
                  <Cell label={CASTING_COLUMNS.saveDc} mono>
                    {now.casting[i].saveDc}
                    {dc !== undefined ? <span className="ml-2"><PdfMark printed={dc.printed} accepted={dc.accepted} plain /></span> : null}
                  </Cell>
                  <Cell label={CASTING_COLUMNS.attack} mono>
                    {signed(now.casting[i].attackBonus)}
                    {attack !== undefined ? <span className="ml-2"><PdfMark printed={attack.printed} accepted={attack.accepted} /></span> : null}
                  </Cell>
                  <ActionsCell>
                    <LineActions
                      noun="casting class"
                      name={line.className}
                      onEdit={() => setCastingOpen({ id: line.id })}
                      onRemove={() => onEdit((b) => removeCasting(b, line.id))}
                    />
                  </ActionsCell>
                </LineRow>
              );
            })}
          </LineTable>
        )}
      </Panel>

      <Panel title="Spell slots" actions={<AddLineButton label="Add spell slots" noun="spell slots" onClick={() => setSlotOpen({})} />}>
        {build.slots.length === 0 ? (
          <EmptyNote>No spell slots listed.</EmptyNote>
        ) : (
          <ul className="flex flex-wrap gap-2 text-sm">
            {ordinarySlots.map((slot) => (
              <li key={slot.id} className="flex items-center gap-2 rounded-lg border border-white/[0.07] bg-slate-950/50 py-1 pl-3 pr-1.5 text-slate-300">
                <span>{slotName(slot)}</span>
                <SlotCapacityPips max={slot.max} />
                <span className="font-mono font-semibold tabular-nums text-slate-50">{slot.max}</span>
                {slot.edited ? <Chip tone="edited">edited</Chip> : null}
                <LineActions
                  noun="spell slots"
                  name={slotName(slot)}
                  subject={`the ${slotName(slot)} spell slots`}
                  onEdit={() => setSlotOpen({ id: slot.id })}
                  onRemove={() => onEdit((b) => removeSlot(b, slot.id))}
                />
              </li>
            ))}
            {pactSlots.map((slot) => (
              <li key={slot.id} className="flex items-center gap-2 rounded-lg border border-amber-300/25 bg-amber-300/[0.05] py-1 pl-3 pr-1.5 text-slate-300">
                <span>Pact slots, {slotName(slot)}</span>
                <SlotCapacityPips max={slot.max} pact />
                <span className="font-mono font-semibold tabular-nums text-slate-50">{slot.max}</span>
                {slot.edited ? <Chip tone="edited">edited</Chip> : null}
                <LineActions
                  noun="pact slots"
                  addNoun="spell slots"
                  name={slotName(slot)}
                  subject={`the ${slotName(slot)} pact slots`}
                  onEdit={() => setSlotOpen({ id: slot.id })}
                  onRemove={() => onEdit((b) => removeSlot(b, slot.id))}
                />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {build.spells.length === 0 ? (
        <Panel title="Spells" actions={<AddLineButton label="Add spell" noun="spell" onClick={() => setOpen({ list: 'spells' })} />}>
          <EmptyNote>No spells listed.</EmptyNote>
        </Panel>
      ) : (
        <>
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-end gap-4">
              <div role="group" aria-label="Show spells" className="flex flex-wrap gap-1.5">
                {FILTERS.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={filter === id}
                    onClick={() => {
                      setFilter(id);
                      if (id === 'listed' || id === 'all') setPreparedOnly(false);
                    }}
                    className={
                      filter === id
                        ? 'rounded-lg border border-amber-300/50 bg-amber-300/10 px-3 py-1.5 text-sm font-medium text-amber-100 max-md:min-h-10'
                        : 'rounded-lg border border-white/10 px-3 py-1.5 text-sm text-slate-300 hover:bg-white/[0.05] max-md:min-h-10'
                    }
                  >
                    {label} ({counts[id]})
                  </button>
                ))}
                {hasPreparedCaster ? (
                  <button
                    type="button"
                    aria-pressed={preparedOnly}
                    onClick={() =>
                      setPreparedOnly((prev) => {
                        const next = !prev;
                        if (next && filter === 'listed') setFilter('all');
                        return next;
                      })
                    }
                    className={
                      preparedOnly
                        ? 'rounded-lg border border-emerald-400/50 bg-emerald-400/10 px-3 py-1.5 text-sm font-medium text-emerald-100 max-md:min-h-10'
                        : 'rounded-lg border border-white/10 px-3 py-1.5 text-sm text-slate-300 hover:bg-white/[0.05] max-md:min-h-10'
                    }
                  >
                    Prepared only
                  </button>
                ) : null}
              </div>
              <div className="max-sm:w-full">
                <label htmlFor="sheet-spell-find" className="sr-only">Find a spell</label>
                <input
                  id="sheet-spell-find"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Find a spell"
                  className={`${inputBaseClasses} w-full px-3 py-1.5 text-sm sm:w-56 max-md:min-h-10`}
                />
              </div>
              <div className="ml-auto">
                <AddLineButton label="Add spell" noun="spell" onClick={() => setOpen({ list: 'spells' })} />
              </div>
            </div>

            {availableLevels.length > 1 ? (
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
                    {levelTitle(lvl)}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {levels.length === 0 ? (
            <EmptyNote>No spell matches.</EmptyNote>
          ) : (
            levels.map(([level, spells]) => (
              <Panel key={level} title={levelTitle(level)}>
                <LineTable
                  columns={SPELL_COLUMNS}
                  minWidth="md:min-w-[52rem]"
                >
                  {spells.map((spell) => (
                    <LineRow key={spell.id}>
                      <NameCell>
                        <span className={`font-serif font-semibold ${spell.state === 'listed' ? 'text-slate-300' : 'text-slate-100'}`}>
                          {spell.name}
                        </span>{' '}
                        <LineBadges line={spell} />
                      </NameCell>
                      <Cell label={SPELL_COLUMNS.held}>
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex min-w-[4.25rem] justify-center">
                            <Chip tone={STATE_TONE[spell.state]}>{spell.state}</Chip>
                          </span>
                          {canToggle(spell) ? (
                            <Switch
                              touch
                              showLabel={false}
                              label={toggleLabel(spell, sameName.get(spell.name) ?? 0)}
                              checked={spell.state === 'prepared'}
                              onChange={(next) => onEdit((b) => togglePreparedSpell(b, spell.id, next))}
                            />
                          ) : null}
                        </span>
                      </Cell>
                      <Cell label={SPELL_COLUMNS.from}>{spell.from}</Cell>
                      <Cell label={SPELL_COLUMNS.saveOrAttack}>{spell.saveOrAttack}</Cell>
                      <Cell label={SPELL_COLUMNS.castingTime}>{spell.castingTime}</Cell>
                      <Cell label={SPELL_COLUMNS.range}>{spell.range}</Cell>
                      <Cell label={SPELL_COLUMNS.components}>{spell.components}</Cell>
                      <Cell label={SPELL_COLUMNS.duration}>{spell.duration}</Cell>
                      <Cell label={SPELL_COLUMNS.notes} wide>{spell.notes}</Cell>
                      <ActionsCell>
                        <LineActions
                          noun="spell"
                          name={spell.name}
                          hint={(sameName.get(spell.name) ?? 0) > 1 && spell.from ? spell.from : undefined}
                          onEdit={() => setOpen({ list: 'spells', id: spell.id })}
                          onRemove={() => onEdit((b) => removeLine(b, 'spells', spell.id))}
                        />
                      </ActionsCell>
                    </LineRow>
                  ))}
                </LineTable>
              </Panel>
            ))
          )}
        </>
      )}

      {open ? <ListDialog open={open} build={build} onEdit={onEdit} onClose={() => setOpen(null)} /> : null}
      {castingOpen ? <CastingDialog id={castingOpen.id} build={build} onEdit={onEdit} onClose={() => setCastingOpen(null)} /> : null}
      {slotOpen ? <SlotDialog id={slotOpen.id} build={build} onEdit={onEdit} onClose={() => setSlotOpen(null)} /> : null}
    </div>
  );
};
