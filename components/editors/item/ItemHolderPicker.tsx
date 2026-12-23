import React, { useMemo, useSyncExternalStore } from 'react';
import type { Campaign, ItemHolderKind } from '../../../types/index';
import { campaignService } from '../../../services/campaignService';
import { Icons } from '../../common/Icons';
import { inputBaseClasses } from '../../common/Textarea';
import { fieldLabelClasses } from '../../common/fieldStyles';

interface ItemHolderPickerProps {
  id: string;
  holderId?: string;
  holderKind?: ItemHolderKind;
  campaign?: Campaign;
  onChange: (holderId: string | undefined, holderKind: ItemHolderKind | undefined) => void;
}

const encodeValue = (holderId?: string, holderKind?: ItemHolderKind): string =>
  holderId && holderKind ? `${holderKind}:${holderId}` : holderId ? `unknown:${holderId}` : '';

const decodeValue = (raw: string): { holderId?: string; holderKind?: ItemHolderKind } => {
  if (!raw) return {};
  const sep = raw.indexOf(':');
  if (sep <= 0) return {};
  const kind = raw.slice(0, sep);
  const id = raw.slice(sep + 1);
  if (!id || (kind !== 'playerCharacter' && kind !== 'npc' && kind !== 'location')) {
    return {};
  }
  return { holderId: id, holderKind: kind };
};

interface HolderLists {
  pcs: Campaign['playerCharacters'];
  npcs: Campaign['npcs'];
  locations: Campaign['locations'];
}

const findHolderMatch = (
  holderId: string,
  holderKind: ItemHolderKind | undefined,
  lists: HolderLists,
): { resolved: string; missing: boolean } => {
  const byKind: Record<ItemHolderKind, ReadonlyArray<{ id: string }>> = {
    playerCharacter: lists.pcs,
    npc: lists.npcs,
    location: lists.locations,
  };
  if (holderKind) {
    const found = byKind[holderKind].some(entry => entry.id === holderId);
    return { resolved: encodeValue(holderId, holderKind), missing: !found };
  }
  const matched = (['playerCharacter', 'npc', 'location'] as const).find(kind =>
    byKind[kind].some(entry => entry.id === holderId),
  );
  return matched
    ? { resolved: encodeValue(holderId, matched), missing: false }
    : { resolved: `unknown:${holderId}`, missing: true };
};

/**
 * GM-only starting placement selector (`Item.holderId` + `Item.holderKind`).
 * Picks a campaign PC, NPC, or Location; kept out of player-facing views.
 */
export const ItemHolderPicker: React.FC<ItemHolderPickerProps> = ({
  id,
  holderId,
  holderKind,
  campaign: campaignProp,
  onChange,
}) => {
  const storeState = useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  const campaign = useMemo(() => {
    if (campaignProp) return campaignProp;
    return storeState.campaigns.find(c => c.id === storeState.activeCampaignId);
  }, [campaignProp, storeState.campaigns, storeState.activeCampaignId]);

  const pcs = campaign?.playerCharacters ?? [];
  const npcs = campaign?.npcs ?? [];
  const locations = campaign?.locations ?? [];

  const { resolved: resolvedValue, missing: isMissingTarget } = useMemo(
    () =>
      holderId
        ? findHolderMatch(holderId, holderKind, { pcs, npcs, locations })
        : { resolved: '', missing: false },
    [holderId, holderKind, pcs, npcs, locations],
  );

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const next = decodeValue(e.target.value);
    onChange(next.holderId, next.holderKind);
  };

  return (
    <div>
      <label htmlFor={id} className={`${fieldLabelClasses} mb-1.5 flex items-center gap-1.5`}>
        <span>Starting Holder / Location</span>
        <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-normal tracking-normal normal-case text-slate-400">
          <Icons.Lock className="h-2.5 w-2.5" aria-hidden="true" />
          GM only
        </span>
      </label>
      <select
        id={id}
        value={resolvedValue}
        onChange={handleSelectChange}
        className={`${inputBaseClasses} w-full px-3 py-2 text-sm`}
      >
        <option value="">-- Unassigned --</option>
        {isMissingTarget && holderId && (
          <option value={resolvedValue}>Missing entity ({holderId.slice(0, 8)}…)</option>
        )}
        {pcs.length > 0 && (
          <optgroup label="Party Characters">
            {pcs.map(pc => (
              <option key={pc.id} value={`playerCharacter:${pc.id}`}>
                {pc.characterSocial?.characterName || 'Unnamed PC'}
              </option>
            ))}
          </optgroup>
        )}
        {npcs.length > 0 && (
          <optgroup label="NPCs">
            {npcs.map(npc => (
              <option key={npc.id} value={`npc:${npc.id}`}>
                {npc.name}
              </option>
            ))}
          </optgroup>
        )}
        {locations.length > 0 && (
          <optgroup label="Locations">
            {locations.map(loc => (
              <option key={loc.id} value={`location:${loc.id}`}>
                {loc.name}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </div>
  );
};
