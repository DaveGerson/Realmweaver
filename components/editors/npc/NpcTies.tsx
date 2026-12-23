/**
 * A person's "Ties and threads": their faction, ties to other people, what the rest of the
 * book says of them, when play last saw them, and any life play recorded. Every sentence is a
 * fact a record holds (`NPC`, `Faction`, `Plot`, `Secret`, `SessionLog`).
 */
import React from 'react';
import type { Campaign, EntityRelationship, Faction, NPC, NPCLifeStatus, PlayerCharacter } from '@/types/index';
import { TextButton } from '@/components/common/page';
import { newId } from '@/utils/newId';
import { LIFE_BADGE, readLifeStatus } from '@/utils/npcLife';
import { deriveNpcLastAppearances, formatLastSeenLabel } from '@/utils/storyDerivations';
import { RecordAtmosphere } from '../record/RecordAtmosphere';
import { RecordChoiceLine } from '../record/RecordChoiceLine';
import { RecordLine, composing } from '../record/RecordLine';
import { RecordThreads, RecordTies, TieLink, type Navigate } from '../record/RecordTies';
import { INLINE_ACTION, SMALL_AREA, SMALL_FIELD } from '../record/recordStyles';
import type { RecordDraft } from '../record/useRecordDraft';
import { useRows, type Rows } from '../record/useRows';

interface NpcTiesProps {
  draft: RecordDraft<NPC>;
  factions: Faction[];
  allNpcs: NPC[];
  playerCharacters: PlayerCharacter[];
  campaign?: Campaign;
  onNavigate?: Navigate;
  /** A draft that is not saved yet: nothing in the book can name it. */
  isDraftPreview: boolean;
  /** Read straight from the store, so live play's life row is never overwritten by an old draft. */
  recordedLife?: NPCLifeStatus;
}

// An AI draft or an import can leave a field out: every read here takes "missing" as "empty".
const blankTie = (tie: EntityRelationship) => !tie.targetId && !(tie.relationType ?? '').trim() && !(tie.description ?? '').trim();

interface TieTarget {
  id: string;
  name: string;
}

interface NpcTieRowProps {
  tie: EntityRelationship;
  rows: Rows<EntityRelationship>;
  targets: readonly TieTarget[];
  allNpcs: readonly NPC[];
  playerCharacters: readonly PlayerCharacter[];
  onNavigate?: Navigate;
}

/** One relationship tie row inside NpcTies. */
const NpcTieRow: React.FC<NpcTieRowProps> = ({ tie, rows, targets, allNpcs, playerCharacters, onNavigate }) => {
  const who = targets.find((target) => target.id === tie.targetId)?.name ?? 'someone not yet chosen';
  const pc = playerCharacters.find((p) => p.id === tie.targetId);
  const other = allNpcs.find((n) => n.id === tie.targetId);
  const kind = (tie.relationType ?? '').trim();
  const detail = (tie.description ?? '').trim();
  const targetNode = pc ? (
    pc.characterSocial.characterName
  ) : other ? (
    <TieLink type="npc" id={other.id} name={other.name} onNavigate={onNavigate} />
  ) : (
    'someone not yet chosen'
  );

  return (
    <RecordLine
      label={`Tie: ${kind ? `${kind} of` : 'tied to'} ${who}`}
      empty={blankTie(tie)}
      prompt="Who are they tied to?"
      promptClassName="rw-small"
      {...rows.line(tie, blankTie)}
      field={(line) => (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-0.5">
            <span className="rw-label">Who are they tied to?</span>
            <select value={tie.targetId ?? ''} className={SMALL_FIELD} onChange={(event) => rows.change(tie.id, { targetId: event.target.value })}>
              <option value="">Nobody chosen yet</option>
              {targets.map((target) => (
                <option key={target.id} value={target.id}>
                  {target.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="rw-label">What are they to them?</span>
            <input
              type="text"
              value={tie.relationType ?? ''}
              placeholder="Rival"
              className={SMALL_FIELD}
              onChange={(event) => rows.change(tie.id, { relationType: event.target.value })}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || composing(event)) return;
                event.preventDefault();
                line.close();
              }}
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="rw-label">What lies between them?</span>
            <textarea
              rows={2}
              value={tie.description ?? ''}
              className={SMALL_AREA}
              onChange={(event) => rows.change(tie.id, { description: event.target.value })}
            />
          </label>
          <div className="flex flex-wrap gap-x-6">
            <TextButton tone="ink" underline onClick={line.close}>
              Done
            </TextButton>
            <TextButton aria-label={`Remove the tie to ${who}`} onClick={() => rows.remove(tie.id)}>
              Remove this tie
            </TextButton>
          </div>
        </div>
      )}
    >
      <p className="[overflow-wrap:anywhere]">
        {kind ? `${kind} of ` : 'Tied to '}
        {targetNode}
        {detail ? `: ${detail}` : '.'}
      </p>
    </RecordLine>
  );
};

const formatTiedFromKinds = (other: NPC, npcId: string): string => {
  const kinds = (other.relationships ?? [])
    .filter((tie) => tie.targetId === npcId && (tie.relationType ?? '').trim())
    .map((tie) => `“${tie.relationType.trim()}”`);
  return kinds.length > 0 ? ` as ${kinds.join(', ')}` : '';
};

const NpcLifeNote: React.FC<{ life: ReturnType<typeof readLifeStatus> }> = ({ life }) =>
  life ? (
    <div className="text-rw-soft" data-tie="life">
      <p>{LIFE_BADGE[life]}</p>
      <p>This document’s record. Existing games keep their own state.</p>
    </div>
  ) : null;

export const NpcTies: React.FC<NpcTiesProps> = ({ draft, factions, allNpcs, playerCharacters, campaign, onNavigate, isDraftPreview, recordedLife }) => {
  const npc = draft.form;
  const ties = Array.isArray(npc.relationships) ? npc.relationships : [];
  const rows = useRows<EntityRelationship>(
    ties,
    (next) => draft.write('relationships', next),
    (next) => draft.writeNow({ relationships: next }),
    draft.flush,
    draft.form.id,
  );

  const faction = factions.find((f) => f.id === npc.factionId);
  const otherFactions = factions.filter((f) => f.id !== npc.factionId && (f.leaderId === npc.id || (f.memberIds ?? []).includes(npc.id)));
  const targets: TieTarget[] = [
    ...playerCharacters.map((pc) => ({ id: pc.id, name: `${pc.characterSocial.characterName} (PC)` })),
    ...allNpcs.filter((other) => other.id !== npc.id).map((other) => ({ id: other.id, name: other.name })),
  ];
  const tiedFrom = isDraftPreview
    ? []
    : allNpcs.filter((other) => other.id !== npc.id && (other.relationships ?? []).some((tie) => tie.targetId === npc.id));

  const seen = campaign && !isDraftPreview ? deriveNpcLastAppearances(campaign).find((entry) => entry.npcId === npc.id) : undefined;
  const life = readLifeStatus(recordedLife);

  return (
    <RecordTies>
      <RecordChoiceLine
        label="Faction"
        prompt="Which faction?"
        value={npc.factionId}
        options={factions}
        resetOn={npc.id}
        onChoose={(id) => draft.writeNow({ factionId: id })}
      >
        {faction && (
          <p>
            {faction.leaderId === npc.id ? 'Leads ' : 'Belongs to '}
            <TieLink type="faction" id={faction.id} name={faction.name} onNavigate={onNavigate} />.
          </p>
        )}
      </RecordChoiceLine>
      {otherFactions.map((other) => (
        <p key={other.id}>
          {other.leaderId === npc.id ? 'Leads ' : 'Counted among '}
          <TieLink type="faction" id={other.id} name={other.name} onNavigate={onNavigate} />.
        </p>
      ))}

      <div ref={rows.boxRef} className="flex flex-col gap-2.5">
        {ties.map((tie) => (
          <NpcTieRow
            key={tie.id}
            tie={tie}
            rows={rows}
            targets={targets}
            allNpcs={allNpcs}
            playerCharacters={playerCharacters}
            onNavigate={onNavigate}
          />
        ))}
        <div>
          <TextButton
            size="inline"
            className={INLINE_ACTION}
            data-row-add
            onClick={() => rows.add({ id: newId(), targetId: '', relationType: '', description: '' })}
          >
            Add a tie
          </TextButton>
        </div>
      </div>

      {tiedFrom.map((other) => (
        <p key={other.id}>
          In <TieLink type="npc" id={other.id} name={other.name} onNavigate={onNavigate} />
          ’s ties{formatTiedFromKinds(other, npc.id)}.
        </p>
      ))}

      {!isDraftPreview && <RecordThreads campaign={campaign} recordId={npc.id} recordType="npc" onNavigate={onNavigate} />}

      {seen && <p className="text-rw-soft">{formatLastSeenLabel(seen)}.</p>}
      <NpcLifeNote life={life} />
      <RecordAtmosphere draft={draft} />
    </RecordTies>
  );
};
