import React, { useId, useMemo, useState, useSyncExternalStore } from 'react';
import { campaignService } from '@/services/campaignService';
import { Button } from '@/components/common/Button';
import { fieldLabelClasses } from '@/components/common/fieldStyles';
import { Icons } from '@/components/common/Icons';
import { IncrementalListFooter } from '@/components/common/IncrementalListFooter';
import { inputBaseClasses } from '@/components/common/Textarea';
import { classAndLevel } from '@/utils/characterNames';
import { PlayerCharacterImporter } from '@/components/generators/PlayerCharacterImporter';
import { type NativeSystem, isNativeSystem } from '@/utils/nativeSheet';
import { useEntitySearch } from '@/hooks/useEntitySearch';
import { useIncrementalList } from '@/hooks/useIncrementalList';
import { useRovingTabIndex } from '@/hooks/useRovingTabIndex';
import type { PlayerCharacter } from '@/types/PlayerCharacter';
import {
  collectPortableCharacters,
  forkPortableCharacterForCampaign,
  type PortableCharacterEntry,
} from '@/utils/characterLibrary';

export interface ForkCharacterCorePanelProps {
  currentCampaignId?: string;
  portableCharacters: readonly PortableCharacterEntry[];
  onForkCharacter: (pc: PlayerCharacter) => void;
}

function sourceLabels(entries: readonly PortableCharacterEntry[]): Map<string, string> {
  const sources = new Map(entries.map(entry => [entry.sourceCampaignId, entry.sourceCampaignTitle]));
  const counts = new Map<string, number>();
  for (const title of sources.values()) counts.set(title, (counts.get(title) ?? 0) + 1);
  for (const [id, title] of sources) {
    if (counts.get(title) !== 1) sources.set(id, `${title} (${id})`);
  }
  return sources;
}

/** Copies a hero from another campaign into this party. The original sheet stays as it is. */
export function ForkCharacterCorePanel({
  currentCampaignId,
  portableCharacters,
  onForkCharacter,
}: ForkCharacterCorePanelProps): React.ReactElement | null {
  const campaignField = useId();
  const searchField = useId();
  const [target, setTarget] = useState<NativeSystem | 'dnd5e-2024' | ''>('');
  const [chosenId, setChosenId] = useState('');
  const sources = useMemo(() => sourceLabels(portableCharacters), [portableCharacters]);
  const sourceId = sources.has(chosenId) ? chosenId : '';
  const heroes = useMemo(() => {
    return portableCharacters
      .filter(entry => !sourceId || entry.sourceCampaignId === sourceId)
      .map(entry => ({
        id: JSON.stringify([entry.sourceCampaignId, entry.sourcePc.id]),
        name: entry.core.name,
        player: entry.core.playerName,
        source: sources.get(entry.sourceCampaignId),
        entry,
      }));
  }, [portableCharacters, sourceId, sources]);
  const { filteredEntities, searchTerm, setSearchTerm } = useEntitySearch(heroes, ['name', 'player']);
  if (!portableCharacters.length) return null;

  function handleFork(entry: PortableCharacterEntry) {
    const { pc } = forkPortableCharacterForCampaign(entry, {
      campaignId: currentCampaignId || 'active-campaign',
      gameSystemId: target || undefined,
    });
    onForkCharacter(pc);
  }

  return (
    <section
      aria-label="Bring a hero from another campaign"
      className="mt-6 rounded-2xl border border-white/[0.08] bg-slate-900/50 p-4 sm:p-5 space-y-3"
    >
      <div className="space-y-1">
        <h3 className="font-serif text-base font-semibold text-slate-100">
          Bring a hero from another campaign
        </h3>
        <p className="text-sm text-slate-300">
          Choose the version to copy into this party. The original sheet stays in its campaign.
        </p>
      </div>

      <label className="block text-sm text-slate-200">
        What to bring
        <select value={target} className={`${inputBaseClasses} mt-1.5 min-h-11 w-full px-3 text-sm`}
          onChange={e => {
            const value = e.target.value;
            setTarget(isNativeSystem(value) || value === 'dnd5e-2024' ? value : '');
          }}>
          <option value="">Full copy for the same game system</option>
          <option value="dnd5e-2024">Identity and story · D&amp;D 2024</option>
          <option value="kids-on-bikes">Identity and story · Kids on Bikes</option>
          <option value="draw-steel">Identity and story · Draw Steel</option>
          <option value="blades-in-the-dark">Identity and story · Blades in the Dark</option>
        </select>
      </label>
      {target && <p className="text-sm text-slate-300">Start a separate sheet. Choose new stats, abilities and gear in the destination game.</p>}
      {(portableCharacters.length > 1 || searchTerm) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {sources.size > 1 && (
            <div className="min-w-0">
              <label htmlFor={campaignField} className={fieldLabelClasses}>From campaign</label>
              <select
                id={campaignField}
                className={`${inputBaseClasses} mt-1.5 min-h-11 w-full px-3 py-2 text-sm`}
                value={sourceId}
                onChange={event => setChosenId(event.target.value)}
              >
                <option value="">All campaigns</option>
                {[...sources].sort(([, a], [, b]) => a.localeCompare(b)).map(([id, title]) => (
                  <option key={id} value={id}>{title}</option>
                ))}
              </select>
            </div>
          )}
          <div className="min-w-0">
            <label htmlFor={searchField} className={fieldLabelClasses}>Hero or player</label>
            <input
              type="search"
              id={searchField}
              className={`${inputBaseClasses} mt-1.5 min-h-11 w-full px-3 py-2 text-sm`}
              placeholder="Search by name"
              value={searchTerm}
              onChange={event => setSearchTerm(event.target.value)}
            />
          </div>
        </div>
      )}

      <HeroResults
        key={JSON.stringify([sourceId, searchTerm])}
        heroes={filteredEntities}
        includeSource={!sourceId && sources.size > 1}
        onFork={handleFork}
      />
    </section>
  );
}

// Each filter starts at the first result, with its own Tab stop and render window.
function HeroResults({ heroes, includeSource, onFork }: {
  heroes: readonly { id: string; entry: PortableCharacterEntry; source: string | undefined }[];
  includeSource: boolean;
  onFork: (entry: PortableCharacterEntry) => void;
}) {
  const list = useIncrementalList(heroes);
  const { getRovingProps } = useRovingTabIndex({
    direction: 'vertical', itemCount: list.totalCount, onRequestIndex: list.ensureIndexVisible,
  });
  return (
    <>
      {!list.totalCount && <p role="status" className="text-sm text-slate-300">No heroes match this search.</p>}
      <ul className="space-y-2">
        {list.visibleItems.map(({ id, entry, source }, index) => (
          <li
            key={id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2.5"
          >
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <p className="font-serif text-sm font-semibold text-slate-100">
                {entry.core.name}
              </p>
              <p className="text-sm text-slate-300">
                From {source}
              </p>
              <p className="text-xs text-slate-400">
                {[classAndLevel(entry.sourcePc), entry.core.playerName].filter(Boolean).join(' · ')}
              </p>
            </div>
            <Button
              {...getRovingProps(index)}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onFork(entry)}
              aria-label={`Add ${entry.core.name} to party${includeSource ? ` from ${source}` : ''}`}
            >
              <Icons.UserPlus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Add to party
            </Button>
          </li>
        ))}
      </ul>
      <IncrementalListFooter {...list} noun="heroes" />
    </>
  );
}

export interface PlayerCharacterCreateAreaProps {
  onImport: (file: File) => Promise<void>;
  onPlayerCharacterCreated?: (pc: PlayerCharacter) => void;
  playerCharacters: PlayerCharacter[];
  onOpenSheet: (id: string) => void;
  onToast?: (message: string, variant?: 'success' | 'error' | 'info') => void;
  isMockMode: boolean;
  currentCampaignId?: string;
}

/** The importer, and heroes from the GM's other campaigns when there are any. */
export function PlayerCharacterCreateArea({
  onImport,
  onPlayerCharacterCreated,
  playerCharacters,
  onOpenSheet,
  onToast,
  isMockMode,
  currentCampaignId,
}: PlayerCharacterCreateAreaProps): React.ReactElement {
  const { campaigns } = useSyncExternalStore(campaignService.subscribe, campaignService.getState);

  function handleFork(pc: PlayerCharacter) {
    if (!onPlayerCharacterCreated) return;
    onPlayerCharacterCreated(pc);
    onToast?.(`Added ${pc.characterSocial?.characterName || 'the character'} to this party`, 'success');
  }

  return (
    <>
      <PlayerCharacterImporter
        onImport={onImport}
        onPlayerCharacterCreated={onPlayerCharacterCreated}
        playerCharacters={playerCharacters}
        onOpenSheet={onOpenSheet}
        onToast={onToast}
        isMockMode={isMockMode}
      />
      {onPlayerCharacterCreated && currentCampaignId && (
        <ForkCharacterCorePanel
          currentCampaignId={currentCampaignId}
          portableCharacters={collectPortableCharacters(campaigns, currentCampaignId)}
          onForkCharacter={handleFork}
        />
      )}
    </>
  );
}
