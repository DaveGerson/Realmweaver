/**
 * What the creature or person behind a tracker row can do, read-only and inside the row: ability scores and saving
 * throws, speed, traits, every kind of action and the tactics the GM wrote. A block that says nothing of what they do,
 * or none at all, leaves that to the record's stats text.
 */
import React from 'react';
import type { NPC } from '@/types/index';
import { TACTICS_LABELS, readPageStatBlock, type StatBlockView } from '@/components/editors/npc/statBlock';
import { readStatBlock } from '@/utils/statBlock5e/readStatBlock';

const HEADING = 'text-[11px] font-semibold uppercase tracking-wider text-amber-200/90';

interface Entry {
  name: string;
  description: string;
}

const Entries: React.FC<{ title: string; entries: Entry[] }> = ({ title, entries }) => (
  <div>
    <h4 className={HEADING}>{title}</h4>
    <ul className="mt-1 space-y-1.5">
      {entries.map(({ name, description }, index) => (
        <li key={`${name}-${index}`} className="whitespace-pre-wrap">
          <span className="font-semibold italic text-slate-100">{name}.</span> {description}
        </li>
      ))}
    </ul>
  </div>
);

function tacticsOf(npc: NPC): Entry[] {
  const brief = readStatBlock(npc.statBlock)?.tactics;
  if (!brief) return [];
  return (Object.keys(TACTICS_LABELS) as (keyof typeof TACTICS_LABELS)[])
    .map(key => ({ name: TACTICS_LABELS[key], description: brief[key]?.trim() ?? '' }))
    .filter(entry => entry.description);
}

/** Each ability's score and modifier, and the block's own saving throw where it is another number. */
const Abilities: React.FC<{ abilities: StatBlockView['abilities'] }> = ({ abilities }) => (
  <dl className="flex flex-wrap gap-x-4 gap-y-1">
    {abilities.map(({ name, score, modifier, save }) => (
      <div key={name} className="flex items-baseline gap-x-1.5">
        <dt className={HEADING}>{name}</dt>
        <dd className="tabular-nums">{score} ({modifier}){save && `, save ${save}`}</dd>
      </div>
    ))}
  </dl>
);

/** Whether a block says what they do. The numbers the row already shows, and the ability scores, do not. */
const saysWhatTheyDo = (view: StatBlockView, tactics: Entry[]): boolean =>
  !!view.speed || view.groups.length > 0 || tactics.length > 0;

/** The record's stat block, under its row. */
export const CombatantStatBlock: React.FC<{ npc: NPC }> = ({ npc }) => {
  const view = readPageStatBlock(npc.statBlock);
  const tactics = tacticsOf(npc);
  const abilities = view?.abilities ?? [];
  const words = npc.stats?.trim() || (abilities.length === 0 && 'No stat block on file.');
  return (
    <div className="mt-2 space-y-3 rounded-lg border border-white/[0.07] bg-slate-950/40 px-3 py-3 text-sm leading-relaxed text-slate-300">
      {abilities.length > 0 && <Abilities abilities={abilities} />}
      {view && saysWhatTheyDo(view, tactics) ? (
        <>
          {view.speed && <p><span className={HEADING}>Speed</span> {view.speed}</p>}
          {view.groups.map(({ label, items }) => <Entries key={label} title={label} entries={items} />)}
          {tactics.length > 0 && <Entries title="Tactics" entries={tactics} />}
        </>
      ) : (
        words && <p className="whitespace-pre-wrap">{words}</p>
      )}
    </div>
  );
};
