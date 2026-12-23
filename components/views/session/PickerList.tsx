import React from 'react';
import { twMerge } from 'tailwind-merge';
import { inputBaseClasses } from '@/components/common/Textarea';
import type { RosterIds } from '@/utils/sessionRoster';
import { AS_WRITTEN } from './WrittenInScene';

/** How many matches a picker lists before asking for a narrower search. */
const PICKER_LIMIT = 8;

/** Every field on the Stage is the app's recessed ink well. */
export const pickerInputClasses = twMerge(inputBaseClasses, 'w-full h-10 px-3 text-sm');

/** A picker's pop-down: one quiet well under the control that opened it. */
export const PICKER = 'rounded-xl border border-white/[0.08] bg-slate-950/50 p-3 space-y-2';

/** An option row in a picker: a real tap target on a phone and tablet, compact on a desk. */
export const PICKER_OPTION =
  'w-full min-h-10 @min-[60rem]/runner:min-h-9 text-left px-2.5 py-1.5 rounded-lg text-sm transition-colors ' +
  'hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70';

/** People and places a picker offers before the rest, under their own headings and never cut short. */
export interface PickerRoster {
  /** In the scene on stage and not shown in it. */
  leftOut?: RosterIds;
  /** Planned for tonight and in none of tonight's scenes. */
  expected?: RosterIds;
}

interface PickerGroup<T> {
  /** Empty when the group is the whole list and needs no heading. */
  label: string;
  options: T[];
}

interface PickerPool<T> {
  options: T[];
  /** Whether an option answers the words typed, trimmed and in lower case. */
  matches: (option: T, typed: string) => boolean;
  query: string;
  /** The ids to offer first, from `PickerRoster`. */
  leftOut?: readonly string[];
  expected?: readonly string[];
  /** The heading over the rest when some come before them. */
  othersLabel: string;
}

/** What a picker offers for the words typed so far, a heading at a time. */
export function pickerGroups<T extends { id: string }>(pool: PickerPool<T>): PickerGroup<T>[] {
  const typed = pool.query.trim().toLowerCase();
  const matched = typed ? pool.options.filter(option => pool.matches(option, typed)) : pool.options;
  const named = (ids: readonly string[] = []) =>
    ids.map(id => matched.find(option => option.id === id)).filter((option): option is T => !!option);
  const first = [
    { label: AS_WRITTEN, options: named(pool.leftOut) },
    { label: 'Expected tonight', options: named(pool.expected) },
  ].filter(group => group.options.length > 0);
  const offered = new Set(first.flatMap(group => group.options));
  const others = matched.filter(option => !offered.has(option)).slice(0, PICKER_LIMIT);
  if (others.length === 0) return first;
  return [...first, { label: first.length > 0 ? pool.othersLabel : '', options: others }];
}

/** A picker's options under their headings. */
export function PickerList<T extends { id: string }>({ groups, children }: { groups: PickerGroup<T>[]; children: (option: T) => React.ReactNode }) {
  return (
    <>
      {groups.map(({ label, options }) => (
        <div key={label} className="space-y-0.5">
          {label && <p aria-hidden="true" className="px-1 text-[11px] font-semibold text-slate-400">{label}</p>}
          <ul aria-label={label || undefined} className="space-y-0.5">
            {options.map(option => <li key={option.id}>{children(option)}</li>)}
          </ul>
        </div>
      ))}
    </>
  );
}
