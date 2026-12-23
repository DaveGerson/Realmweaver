/**
 * The "Creature record" switch: a
 * GM keeps an unnamed monster once as setting content, and the NPC dashboard's Bestiary lists it. The switch writes
 * the mark (`kind: 'creature'`) or clears it, and nothing else on the record.
 */
import React from 'react';
import type { NPC } from '@/types/index';
import type { RecordDraft } from '../record/useRecordDraft';
import { Switch } from '../../common/Switch';

/** The tab a record opens on: a creature record is its stat block, so it opens there; a named NPC on its identity. */
export function npcStartTab(npc: Pick<NPC, 'kind'>): string {
  return npc.kind === 'creature' ? 'stats' : 'identity';
}

interface CreatureRecordSwitchProps {
  draft: RecordDraft<NPC>;
  /** The id of the line that says what the mark is (the editor's field ids are its own). */
  helpId: string;
}

/** Mark this draft as a creature record without changing its combat statistics. */
export function CreatureRecordSwitch({ draft, helpId }: CreatureRecordSwitchProps) {
  const mark = (on: boolean) => draft.writeNow({ kind: on ? 'creature' : undefined });
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <Switch checked={draft.form.kind === 'creature'} onChange={mark} label="Creature record" describedBy={helpId} />
      <span id={helpId} className="text-[11px] text-slate-400">
        An unnamed monster kept once for the Bestiary; a fight can name its block for any number of foes.
      </span>
    </div>
  );
}
