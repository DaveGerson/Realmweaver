import React, { useMemo, useRef } from 'react';
import { twMerge } from 'tailwind-merge';
import type { Campaign, NPC } from '@/types';
import { Icons } from '@/components/common/Icons';
import { answersTo, namesOf } from '@/utils/recordLabels';
import { PICKER, PICKER_OPTION, PickerList, pickerGroups, pickerInputClasses, type PickerRoster } from './PickerList';

interface AddSomeoneProps extends PickerRoster {
  campaign: Campaign;
  /** Everyone on stage already, scene cast and Stage alike. */
  presentIds: ReadonlySet<string>;
  query: string;
  onQuery: (query: string) => void;
  onAdd: (npcId: string) => void;
  /** Makes a person of a name nobody has and puts them on stage. Without it no such row is offered. */
  onNameNpc?: (name: string) => void;
}

/** "Add someone": who walks in, found among the campaign's people or named on the spot. */
export const AddSomeone: React.FC<AddSomeoneProps> = ({ campaign, presentIds, leftOut, expected, query, onQuery, onAdd, onNameNpc }) => {
  const searchRef = useRef<HTMLInputElement>(null);
  const name = query.trim();
  const typed = name.toLowerCase();
  // Everyone the typed name already belongs to.
  const known = useMemo(() => campaign.npcs.filter(npc => namesOf(npc).includes(typed)), [campaign.npcs, typed]);
  const groups = useMemo(
    () => pickerGroups<NPC>({
      options: campaign.npcs.filter(npc => !presentIds.has(npc.id)),
      matches: answersTo,
      query,
      leftOut: leftOut?.npcIds,
      expected: expected?.npcIds,
      othersLabel: 'Everyone else',
    }),
    [campaign.npcs, expected?.npcIds, leftOut?.npcIds, presentIds, query],
  );
  const alreadyHere = known.find(npc => presentIds.has(npc.id));
  const canName = !!onNameNpc && !!name && known.length === 0;

  // The picker stays open for the next person. The row pressed leaves the list, so the search
  // takes the focus.
  const ready = () => {
    onQuery('');
    searchRef.current?.focus();
  };
  const add = (npcId: string) => {
    onAdd(npcId);
    ready();
  };
  const nameThem = () => {
    onNameNpc?.(name);
    ready();
  };

  return (
    <div className={PICKER}>
      <input
        ref={searchRef}
        type="text"
        value={query}
        onChange={e => onQuery(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && canName && groups.length === 0) nameThem(); }}
        placeholder="Who walks in?"
        aria-label="Search NPCs"
        className={pickerInputClasses}
        autoFocus
      />
      {groups.length === 0 && !canName && !alreadyHere && (
        <p className="px-1 text-xs italic text-slate-400">{campaign.npcs.length === 0 ? 'No one lives here yet.' : 'Nothing matches.'}</p>
      )}
      <PickerList groups={groups}>
        {npc => (
          <button type="button" onClick={() => add(npc.id)} className={twMerge(PICKER_OPTION, 'flex items-center gap-2')}>
            <Icons.Plus className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" aria-hidden="true" />
            {/* The name keeps its room; the traits give way first. */}
            <span className="shrink-0 max-w-[55%] truncate font-serif text-amber-200">{npc.name}</span>
            {npc.traits && <span className="min-w-0 truncate text-xs text-slate-400">— {npc.traits}</span>}
          </button>
        )}
      </PickerList>
      {alreadyHere && <p role="status" className="px-1 text-xs italic text-slate-400">{alreadyHere.name} is already here.</p>}
      {canName && (
        <button type="button" onClick={nameThem} className={twMerge(PICKER_OPTION, 'flex items-center gap-2 text-slate-300')}>
          <Icons.UserPlus className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">Add &ldquo;<span className="font-serif text-amber-200">{name}</span>&rdquo; as someone new</span>
        </button>
      )}
      <p className="text-[11px] leading-snug text-slate-500 px-1">
        {onNameNpc ? 'Just a name is enough. For a fuller person, use Quick NPC in Tools.' : 'Someone brand new? Quick NPC in Tools makes them.'}
      </p>
    </div>
  );
};
