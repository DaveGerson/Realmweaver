import React from 'react';
import { Button } from '@/components/common/Button';
import { Icons } from '@/components/common/Icons';
import { recordLabels } from '@/utils/recordLabels';
import type { BatchAddData, Campaign } from '@/types';

type Drafts = Pick<Campaign, 'npcs' | 'locations' | 'factions' | 'items'>;
interface Choice {
  key: string;
  label: string;
  checked: boolean;
  available: boolean;
}

/** The checkbox and the link passed to the store use the same source, role
 * and target. Renaming a draft preserves approval, replacing it does not. */
export function reviewDraftLinks(
  drafts: Drafts, campaign: Campaign | undefined, approved: (key: string, field: string) => boolean,
) {
  const choices: Choice[] = [];
  const incomplete: string[] = [];
  const npcs = [...(campaign?.npcs ?? []), ...drafts.npcs];
  const pcs = (campaign?.playerCharacters ?? []).flatMap(p => p?.id
    ? [{ id: p.id, name: p.characterSocial?.characterName || 'Unnamed character' }] : []);
  const people = recordLabels([...npcs, ...pcs]);
  const places = recordLabels([...(campaign?.locations ?? []), ...drafts.locations]);
  const groups = recordLabels([...(campaign?.factions ?? []), ...drafts.factions]);
  const sources = recordLabels([...drafts.npcs, ...drafts.locations, ...drafts.factions, ...drafts.items]);
  const holders = { location: places, npc: recordLabels(npcs), playerCharacter: recordLabels(pcs) };
  const holderType = { location: 'location', npc: 'NPC', playerCharacter: 'player character' };
  function choose(
    source: { id: string; name: string }, field: string, verb: string, target: string | undefined,
    labels: Map<string, string>, detail?: string,
  ) {
    if (!target) {
      if (detail?.trim()) incomplete.push(`Choose a target for “${detail}” in ${source.name}.`);
      return;
    }
    const key = JSON.stringify([source.id, field, target]);
    const available = labels.has(target);
    const checked = available && approved(key, field);
    const name = labels.get(target) ?? 'a record outside your selection';
    const label = `${sources.get(source.id)} ${verb} ${name}${detail ? ' — ' + detail : ''}`;
    choices.push({ key, label, checked, available });
    return checked ? target : undefined;
  }
  const data = {
    npcs: drafts.npcs.map(n => ({
      ...n,
      factionId: choose(n, 'faction', 'belongs to', n.factionId, groups),
      relationships: n.relationships.filter(r =>
        choose(n, r.id, `→ ${r.relationType || 'linked to'} →`, r.targetId, people, r.description)),
    })),
    locations: drafts.locations.map(l => {
      const of = choose(l, 'lair', 'is the lair of', l.lair?.of, holders.npc);
      return {
        ...l,
        lair: of || l.lair?.regionalEffects ? { ...l.lair, of } : undefined,
        parentLocationId: choose(l, 'parent', 'is inside', l.parentLocationId, places),
        controllingFactionId: choose(l, 'control', 'is controlled by', l.controllingFactionId, groups),
        connections: l.connections?.filter(r =>
          choose(l, r.id, 'has a route to', r.targetLocationId, places, r.description)),
      };
    }),
    factions: drafts.factions.map(f => ({
      ...f,
      leaderId: choose(f, 'leader', 'is led by', f.leaderId, holders.npc),
      headquartersLocationId: choose(f, 'hq', 'has headquarters at', f.headquartersLocationId, places),
    })),
    items: drafts.items.map(item => {
      const kind = item.holderKind;
      const holderId = kind && choose(item, `holder:${kind}`, kind === 'location'
        ? 'is kept at' : 'is held by', item.holderId, holders[kind], holderType[kind]);
      return { ...item, holderId, holderKind: holderId ? item.holderKind : undefined };
    }),
  } satisfies Omit<BatchAddData, 'adventures'>;
  return { choices, data, incomplete };
}

interface Props {
  choices: Choice[];
  warnings: string[];
  onChoice: (key: string, approved: boolean) => void;
}

/** Confirm proposed ties individually before wizard records reach the campaign. */
export function DraftLinkReview({ choices, warnings, onChoice }: Props) {
  if (!choices.length && !warnings.length) return null;
  const availableChoices = choices.filter(choice => choice.available);
  const checkedCount = availableChoices.filter(choice => choice.checked).length;
  const allAvailableChecked = availableChoices.length > 0 && checkedCount === availableChoices.length;
  const uniqueWarnings = Array.from(new Set(warnings));

  function toggleAllAvailable() {
    const nextChecked = !allAvailableChecked;
    for (const choice of availableChoices) {
      if (choice.checked !== nextChecked) onChoice(choice.key, nextChecked);
    }
  }

  return (
    <fieldset className="min-w-0 space-y-2 rounded-xl border border-white/10 px-4 pb-3 text-sm text-slate-200">
      <legend className="px-1 font-semibold">Review relationships</legend>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-400">
          Only checked relationships will be saved. Include both records to keep a link.
        </p>
        {availableChoices.length > 1 && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400">
              {checkedCount} of {availableChoices.length} selected
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={toggleAllAvailable}
              className="text-amber-300 hover:text-amber-200"
            >
              {allAvailableChecked ? 'Clear all' : 'Select all'}
            </Button>
          </div>
        )}
      </div>
      <div className="space-y-1">
        {choices.map(({ key, label, checked, available }) => (
          <label
            key={key}
            className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 [overflow-wrap:anywhere] transition-colors hover:bg-white/[0.04] pointer-coarse:min-h-11 pointer-coarse:py-2.5 has-[:disabled]:cursor-not-allowed has-[:disabled]:text-slate-400 has-[:disabled]:hover:bg-transparent"
          >
            <input
              type="checkbox"
              className="mt-0.5 size-4 shrink-0 rounded-sm accent-amber-400 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 pointer-coarse:size-5"
              checked={checked}
              disabled={!available}
              onChange={event => onChoice(key, event.target.checked)}
            />
            <span className="min-w-0">{label}</span>
          </label>
        ))}
      </div>
      {uniqueWarnings.length > 0 && (
        <div
          role="status"
          className="space-y-1 rounded-lg border border-amber-400/25 bg-amber-400/[0.05] px-3 py-2 text-xs text-amber-200"
        >
          <p className="flex items-center gap-1.5 font-medium">
            <Icons.AlertTriangle className="size-3.5 shrink-0 text-amber-300" aria-hidden="true" />
            Some links could not be matched and will be left out.
          </p>
          {uniqueWarnings.map(issue => <p key={issue} className="[overflow-wrap:anywhere]">{issue}</p>)}
        </div>
      )}
    </fieldset>
  );
}
