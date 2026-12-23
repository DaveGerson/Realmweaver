
import React from 'react';
import type { Faction, NPC, Location } from '../../types/index';
import { FactionGenerator } from '../generators/FactionGenerator';
import { EntityChatGenerator } from '../generators/EntityChatGenerator';
import { FactionEditor } from '../editors/FactionEditor';
import { Icons } from '../common/Icons';
import { EntityCreationPanel } from '../common/EntityCreationPanel';
import { DashboardCreateShortcut } from '../common/DashboardCreationWorkspace';
import { DashboardFrame } from './DashboardFrame';
import { createDefaultFaction } from '../../utils/entityUtils';
import { useEntitySearch } from '../../hooks/useEntitySearch';
import { useRovingTabIndex, type RovingProps } from '../../hooks/useRovingTabIndex';
import { useIncrementalList } from '../../hooks/useIncrementalList';
import { IncrementalListFooter } from '../common/IncrementalListFooter';
import { inputBaseClasses } from '../common/Textarea';

const FACTION_PROMPT_CHIPS = [
  'A thieves\' guild',
  'A holy order',
  'A merchant consortium',
  'A rebel alliance',
];

interface FactionCardProps {
  faction: Faction;
  leader?: NPC;
  index: number;
  onSelectFaction: (id: string) => void;
  getRovingProps: (index: number) => RovingProps;
}

const FactionCard = React.memo(function FactionCard({ faction, leader, index, onSelectFaction, getRovingProps }: FactionCardProps) {
  const goalsSnippet = faction.goals ? faction.goals.slice(0, 80) + (faction.goals.length > 80 ? '…' : '') : '';
  const memberCount = faction.memberIds?.length ?? 0;
  return (
    <button
      onClick={() => onSelectFaction(faction.id)}
      className="card-parchment p-4 rounded-xl border border-white/[0.07] border-l-2 border-l-violet-400/80 text-left shadow-card hover:-translate-y-0.5 hover:border-white/[0.12] hover:border-l-violet-300 transition-all space-y-2"
      {...getRovingProps(index)}
    >
      <h3 className="font-serif text-[17px] font-semibold text-violet-200 leading-snug">{faction.name}</h3>
      {goalsSnippet && (
        <p className="text-xs text-slate-400 leading-relaxed">{goalsSnippet}</p>
      )}
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        {memberCount > 0 && (
          <span className="text-[10px] bg-violet-900/40 text-violet-300 border border-violet-500/30 rounded-full px-2 py-0.5">
            {memberCount} {memberCount === 1 ? 'member' : 'members'}
          </span>
        )}
        {leader && (
          <span className="text-[10px] text-slate-500">
            Led by {leader.name}
          </span>
        )}
      </div>
    </button>
  );
});

interface FactionDashboardProps {
  factions: Faction[];
  npcs?: NPC[];
  locations?: Location[];
  onFactionCreated: (data: Omit<Faction, 'id'>) => void;
  onSelectFaction: (id: string) => void;
  isMockMode: boolean;
  isOfficialSetting?: boolean;
  campaignContext?: string;
}

export const FactionDashboard: React.FC<FactionDashboardProps> = ({ factions, npcs = [], locations = [], onFactionCreated, onSelectFaction, isMockMode, isOfficialSetting, campaignContext }) => {
  const { filteredEntities: filteredFactions, searchTerm, setSearchTerm } = useEntitySearch(factions, ['name', 'aliases', 'description', 'goals']);
  const incremental = useIncrementalList(filteredFactions, { resetKey: searchTerm });
  const { getRovingProps } = useRovingTabIndex({
    direction: 'both', columns: { base: 1, md: 2, xl: 3 },
    // N4: above ~100 cards the grid renders a growing prefix; let arrow /
    // End navigation reach past it (the window grows, then focus lands).
    itemCount: filteredFactions.length,
    onRequestIndex: incremental.ensureIndexVisible,
  });
  const npcsById = React.useMemo(() => new Map(npcs.map(n => [n.id, n])), [npcs]);

  const handleFactionCreated = (data: any) => {
    const { id, ...factionData } = data;
    onFactionCreated({
      ...factionData,
      leaderId: undefined,
      memberIds: factionData.memberIds ?? [],
    });
  };

  return (
    <DashboardFrame
      eyebrow="World"
      icon="Factions"
      title="Factions"
      description="The powers that want things — guilds, cults, crowns — and the people who serve them."
      createLabel="Create a faction"
      list={
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h2 className="text-2xl font-semibold font-serif text-slate-100">Existing Factions ({factions.length})</h2>
            <div className="relative max-w-xs w-full sm:w-auto">
              <Icons.Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search factions..."
                aria-label="Search factions"
                className={`${inputBaseClasses} w-full pl-9 pr-3 py-2 text-sm`}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {incremental.visibleItems.map((faction, index) => {
              const leader = faction.leaderId ? npcsById.get(faction.leaderId) : undefined;
              return (
                <FactionCard
                  key={faction.id}
                  faction={faction}
                  leader={leader}
                  index={index}
                  onSelectFaction={onSelectFaction}
                  getRovingProps={getRovingProps}
                />
              );
            })}
            {filteredFactions.length === 0 && factions.length > 0 && (
              <div className="md:col-span-2 xl:col-span-3 text-center py-10">
                <Icons.Search className="w-10 h-10 mx-auto mb-3 text-slate-700" />
                <p className="text-slate-400">No factions match "{searchTerm}"</p>
              </div>
            )}
            {factions.length === 0 && (
              <div className="md:col-span-2 xl:col-span-3 text-center py-16">
                <Icons.Factions className="w-16 h-16 mx-auto mb-4 text-slate-700" />
                <p className="text-lg font-serif text-slate-300 mb-2">No factions yet</p>
                <p className="text-sm text-slate-400">Create a group with influence in this world.</p>
                <DashboardCreateShortcut label="Create your first faction" />
              </div>
            )}
          </div>
          <IncrementalListFooter
            hasMore={incremental.hasMore}
            remaining={incremental.remaining}
            visibleCount={incremental.visibleCount}
            totalCount={incremental.totalCount}
            showMore={incremental.showMore}
            sentinelRef={incremental.sentinelRef}
            noun="factions"
          />
        </div>
      }
      create={
        <EntityCreationPanel
          entityLabel="Faction"
          chatPanel={
            <EntityChatGenerator
              entityType="faction"
              isMockMode={isMockMode}
              campaignContext={campaignContext}
              onEntityCreated={handleFactionCreated}
              initialData={createDefaultFaction()}
              promptChips={FACTION_PROMPT_CHIPS}
              renderPreview={(data, onUpdate) => (
                <FactionEditor
                  faction={{ ...data, id: 'preview' }}
                  isPreview
                  allNpcs={npcs}
                  allLocations={locations}
                  onUpdate={(_, updates) => onUpdate(updates)}
                  onDelete={() => {}}
                  isMockMode={isMockMode}
                />
              )}
            />
          }
          formPanel={
            <FactionGenerator
              onFactionCreated={onFactionCreated}
              isMockMode={isMockMode}
              isOfficialSetting={isOfficialSetting}
              npcs={npcs}
              allLocations={locations}
              campaignContext={campaignContext}
            />
          }
        />
      }
    />
  );
};
