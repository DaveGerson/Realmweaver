/**
 * One line of a prepared fight: who it is, how many and whose side they fight on. A foe is stored by the name the GM
 * knows it by; `utils/plannedFight.ts` finds its record from that name.
 */
import React, { useId, useRef, useState } from 'react';
import type { NPC, PlannedGroup } from '../../../types/index';
import { creaturesNamed, numbersLine } from '../../../utils/plannedFight';
import { answersTo, namesOf, recordLabels } from '../../../utils/recordLabels';
import { Button } from '../../common/Button';
import { Icons } from '../../common/Icons';
import { fieldLabelClasses } from '../../common/fieldStyles';
import { inputBaseClasses } from '../../common/Textarea';

/** How many matches the box offers before asking for a narrower search. */
const OFFERED = 8;
/** The select's own choice that opens a box for another side; no side can be named this. */
const ANOTHER = '\u0000another';
const MOST_OF_ONE_FOE = 12;

const boxClasses = `${inputBaseClasses} w-full min-w-0 min-h-10 px-3 py-2 text-sm`;
const labelClasses = `${fieldLabelClasses} mb-1.5`;
const optionClasses =
  'flex w-full min-h-11 md:min-h-9 flex-wrap items-baseline gap-x-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors ' +
  'hover:bg-white/[0.06] focus:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400/70';

/** What the box says about the words in it; nothing for an empty box. */
function wordsLine(words: string, npcs: readonly NPC[]): string {
  const typed = words.trim().toLowerCase();
  if (!typed) return '';
  const named = creaturesNamed(words, npcs);
  if (named.length === 1) return numbersLine(named[0]);
  const known = named.length > 0 ? named : npcs.filter(npc => namesOf(npc).includes(typed));
  if (known.length === 0) return 'Nobody by that name yet. Kept as a name.';
  return known.length === 1 ? `Another name for ${known[0].name}. Pick them from the list.` : 'More than one has this name. Pick one from the list.';
}

interface FoeListProps {
  foes: NPC[];
  label: (npc: NPC) => string;
  onPick: (npc: NPC) => void;
}

/** The people and creatures the words could mean, under the box, each with its numbers. */
function FoeList({ foes, label, onPick }: FoeListProps) {
  if (foes.length === 0) return null;
  return (
    <ul
      aria-label="People and creatures"
      className="custom-scrollbar absolute inset-x-0 top-full z-50 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-white/10 bg-slate-900 p-1.5 shadow-float"
      // The box keeps the focus, so a press on a name is never lost to the list closing.
      onMouseDown={event => event.preventDefault()}
    >
      {foes.map(npc => (
        <li key={npc.id}>
          <button type="button" className={optionClasses} onClick={() => onPick(npc)}>
            <span className="font-serif text-amber-200">{label(npc)}</span>
            <span className="text-xs text-slate-400">{numbersLine(npc)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

interface FoeNameBoxProps {
  /** The words the plan holds for this foe. */
  words: string;
  npcs: NPC[];
  onWords: (words: string) => void;
}

/** The foe's name, with the people and creatures it could be offered as it is typed. */
function FoeNameBox({ words, npcs, onWords }: FoeNameBoxProps) {
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  // What is being typed stays as typed; otherwise the box shows the record's own name.
  const [typed, setTyped] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const labels = recordLabels(npcs);
  const label = (npc: NPC) => labels.get(npc.id) ?? npc.name;
  const named = creaturesNamed(words, npcs);
  const known = named.length === 1 ? named[0] : undefined;
  const query = (typed ?? words).trim().toLowerCase();
  const settled = typed === null && !!known;
  const offered = open && !settled
    ? npcs.filter(npc => npc.name.trim() && (answersTo(npc, query) || label(npc).toLowerCase().includes(query))).slice(0, OFFERED)
    : [];

  const onType = (text: string) => {
    setTyped(text);
    setOpen(true);
    const exact = creaturesNamed(text, npcs);
    onWords(exact.length === 1 ? label(exact[0]) : text);
  };
  const close = () => {
    setTyped(null);
    setOpen(false);
  };
  const onLeave = (event: React.FocusEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget)) close();
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'Escape' || offered.length === 0) return;
    event.preventDefault();
    setOpen(false);
  };

  return (
    <div onBlur={onLeave} onKeyDown={onKeyDown}>
      <label htmlFor={id} className={labelClasses}>Who is in the fight</label>
      <div className="relative">
        <input
          ref={box}
          id={id}
          type="text"
          value={typed ?? (known ? label(known) : words)}
          onChange={event => onType(event.target.value)}
          onFocus={() => setOpen(true)}
          placeholder="Dock Guard"
          maxLength={160}
          autoComplete="off"
          aria-describedby={`${id}-line`}
          className={boxClasses}
        />
        <FoeList
          foes={offered}
          label={label}
          onPick={npc => {
            onWords(label(npc));
            box.current?.focus();
            close();
          }}
        />
      </div>
      <p id={`${id}-line`} className="mt-1 text-xs text-slate-400">{wordsLine(words, npcs)}</p>
    </div>
  );
}

/** How many of them there are, 1 to 12. The box can be cleared while a new number is typed. */
function CountBox({ count, onCount }: { count: number; onCount: (count: number) => void }) {
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const onType = (text: string) => {
    setTyped(text);
    const number = Math.round(Number(text));
    if (number >= 1) onCount(Math.min(MOST_OF_ONE_FOE, number));
  };
  return (
    <div>
      <label htmlFor={id} className={labelClasses}>How many</label>
      <input
        id={id}
        type="number"
        min={1}
        max={MOST_OF_ONE_FOE}
        value={typed ?? count}
        onChange={event => onType(event.target.value)}
        onBlur={() => setTyped(null)}
        className={boxClasses}
      />
    </div>
  );
}

/** Whose side they fight on. A side is never saved empty: an empty box goes back to the one before it. */
function SideBox({ side, onSide }: { side: string; onSide: (side: string) => void }) {
  const id = useId();
  const [other, setOther] = useState<{ text: string; before: string } | null>(null);
  const stored = side.trim() ? side : 'enemies';
  const ownWords = stored !== 'enemies' && stored !== 'party';
  const onChoose = (value: string) => {
    if (value === ANOTHER) setOther({ text: '', before: stored });
    else onSide(value);
  };
  const onLeave = () => {
    if (other && !other.text.trim() && other.before !== stored) onSide(other.before);
    setOther(null);
  };
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={labelClasses}>Side</label>
      {/* The words take the list's place, so nothing below moves when they are done. */}
      {other ? (
        <input
          id={id}
          type="text"
          aria-label="Another side"
          value={other.text}
          onChange={event => {
            const text = event.target.value;
            setOther({ ...other, text });
            if (text.trim()) onSide(text);
          }}
          onBlur={onLeave}
          maxLength={40}
          autoFocus
          className={boxClasses}
        />
      ) : (
        <select id={id} value={stored} onChange={event => onChoose(event.target.value)} className={boxClasses}>
          <option value="enemies">Against the party</option>
          <option value="party">With the party</option>
          {ownWords && <option value={stored}>{stored}</option>}
          <option value={ANOTHER}>Another side…</option>
        </select>
      )}
    </div>
  );
}

interface PlannedFoeRowProps {
  group: PlannedGroup;
  index: number;
  npcs: NPC[];
  /** One row stays: a fight has somebody in it. */
  lastOne: boolean;
  onSet: (index: number, group: PlannedGroup) => void;
  onRemove: (index: number) => void;
}

/** One group of a prepared fight: its foe (by name, or a stat block written into the plan), its count and its side. */
export function PlannedFoeRow({ group, index, npcs, lastOne, onSet, onRemove }: PlannedFoeRowProps) {
  return (
    <div
      role="group"
      aria-label={`Foes ${index + 1}`}
      className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3 sm:grid-cols-[minmax(0,1fr)_6rem_minmax(0,12rem)_auto]"
    >
      {group.custom ? (
        <p className="min-w-0 self-center truncate text-sm text-slate-300">
          A stat block of its own: {typeof group.custom.name === 'string' ? group.custom.name : 'unnamed'}
        </p>
      ) : (
        <FoeNameBox words={group.template ?? ''} npcs={npcs} onWords={template => onSet(index, { ...group, template })} />
      )}
      {/* On a phone the count and the side share the line under the name. */}
      <div className="col-span-2 grid grid-cols-[6rem_minmax(0,1fr)] gap-2 sm:contents">
        <CountBox count={group.count ?? 1} onCount={count => onSet(index, { ...group, count })} />
        <SideBox side={group.side} onSide={side => onSet(index, { ...group, side })} />
      </div>
      <Button
        variant="icon"
        onClick={() => onRemove(index)}
        disabled={lastOne}
        className="col-start-2 row-start-1 mt-6 min-h-10 min-w-10 self-start text-slate-500 hover:text-red-300 sm:col-start-auto sm:row-start-auto"
        aria-label={`Remove group ${index + 1}`}
      >
        <Icons.Trash className="w-4 h-4" />
      </Button>
    </div>
  );
}
