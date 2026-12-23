
import React from 'react';
import type { NPC, Faction } from '../../types/index';
import { NpcGenerator } from '../generators/NpcGenerator';
import { EntityChatGenerator } from '../generators/EntityChatGenerator';
import { NpcEditor } from '../editors/NpcEditor';
import { Icons } from '../common/Icons';
import { EntityCreationPanel } from '../common/EntityCreationPanel';
import { DashboardCreateShortcut } from '../common/DashboardCreationWorkspace';
import { DashboardFrame } from './DashboardFrame';
import { createDefaultNpc } from '../../utils/entityUtils';
import { createBlankStatBlock, resolveNpcCombatStats } from '../../utils/npcCombatStats';
import { useEntitySearch } from '../../hooks/useEntitySearch';
import { useRovingTabIndex, type RovingProps } from '../../hooks/useRovingTabIndex';
import { useIncrementalList } from '../../hooks/useIncrementalList';
import { IncrementalListFooter } from '../common/IncrementalListFooter';
import { inputBaseClasses } from '../common/Textarea';
import { LIFE_BADGE, readLifeStatus } from '../../utils/npcLife';

const NPC_PROMPT_CHIPS = [
  'A mysterious merchant',
  'A guard captain with a secret',
  'A wise old sage',
  'A rival adventurer',
];

interface NpcCardProps {
  npc: NPC;
  faction?: Faction;
  index: number;
  onSelectNpc: (id: string) => void;
  getRovingProps: (index: number) => RovingProps;
}

function combatPillsForNpc(npc: NPC): string[] {
  const resolved = resolveNpcCombatStats(npc);
  const pills: string[] = [];
  if (resolved.cr) pills.push(`CR ${resolved.cr}`);
  if (resolved.ac !== null) pills.push(`AC ${resolved.ac}`);
  if (resolved.hp !== null) pills.push(`HP ${resolved.hp}`);
  return pills;
}

const NpcCard = React.memo(function NpcCard({ npc, faction, index, onSelectNpc, getRovingProps }: NpcCardProps) {
  const descSnippet = npc.description ? npc.description.slice(0, 80) + (npc.description.length > 80 ? '…' : '') : '';
  const life = readLifeStatus(npc.lifeStatus);
  const statPills = combatPillsForNpc(npc);
  return (
    <button
      key={npc.id}
      onClick={() => onSelectNpc(npc.id)}
      className="card-parchment p-4 rounded-xl border border-white/[0.07] border-l-2 border-l-amber-400/80 text-left shadow-card hover:-translate-y-0.5 hover:border-white/[0.12] hover:border-l-amber-300 transition-all space-y-2"
      {...getRovingProps(index)}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-serif text-[17px] font-semibold text-amber-200 leading-snug">{npc.name}</h3>
        <div className="flex flex-wrap justify-end gap-1.5">
          {npc.kind === 'creature' && (
            <span className="flex-shrink-0 text-[10px] text-amber-200 border border-amber-500/40 bg-amber-950/50 rounded-full px-2 py-0.5">
              Creature
            </span>
          )}
          {statPills.map((pill) => (
            <span key={pill} className="flex-shrink-0 font-mono text-[10px] text-slate-300 border border-white/10 bg-slate-900/60 rounded-full px-2 py-0.5">
              {pill}
            </span>
          ))}
          {life && (
            <span className="flex-shrink-0 text-[10px] text-slate-200 border border-slate-500/40 bg-slate-800/70 rounded-full px-2 py-0.5">
              {LIFE_BADGE[life]}
            </span>
          )}
          {faction && (
            <span className="flex-shrink-0 text-[10px] bg-violet-900/50 text-violet-300 border border-violet-500/30 rounded-full px-2 py-0.5 truncate max-w-[120px]">
              {faction.name}
            </span>
          )}
        </div>
      </div>
      {descSnippet && (
        <p className="text-xs text-slate-400 leading-relaxed">{descSnippet}</p>
      )}
      {npc.traits && (
        <p className="text-xs text-slate-500 italic line-clamp-1">{npc.traits}</p>
      )}
    </button>
  );
});

interface NpcDashboardProps {
  npcs: NPC[];
  factions?: Faction[];
  onNpcCreated: (data: Omit<NPC, 'id'>) => void;
  onSelectNpc: (id: string) => void;
  isMockMode: boolean;
  isOfficialSetting?: boolean;
  campaignContext?: string;
  bestiaryOnly?: boolean;
  onBestiaryOnlyChange?: (bestiaryOnly: boolean) => void;
}

export const NpcDashboard: React.FC<NpcDashboardProps> = ({
  npcs,
  factions = [],
  onNpcCreated,
  onSelectNpc,
  isMockMode,
  isOfficialSetting,
  campaignContext,
  bestiaryOnly: controlledBestiaryOnly,
  onBestiaryOnlyChange,
}) => {
  // The bestiary: creature records only (`kind === 'creature'`), unnamed monsters kept as setting content.
  const [internalBestiaryOnly, setInternalBestiaryOnly] = React.useState(false);
  const bestiaryOnly = controlledBestiaryOnly ?? internalBestiaryOnly;
  const toggleBestiary = () => {
    const next = !bestiaryOnly;
    if (onBestiaryOnlyChange) onBestiaryOnlyChange(next);
    else setInternalBestiaryOnly(next);
  };
  const listed = React.useMemo(() => (bestiaryOnly ? npcs.filter((npc) => npc.kind === 'creature') : npcs), [npcs, bestiaryOnly]);
  const { filteredEntities: filteredNpcs, searchTerm, setSearchTerm } = useEntitySearch(listed, ['name', 'aliases', 'description', 'traits']);
  const incremental = useIncrementalList(filteredNpcs, { resetKey: searchTerm });
  const { getRovingProps } = useRovingTabIndex({
    direction: 'both', columns: { base: 1, md: 2, xl: 3 },
    // N4: above ~100 cards the grid renders a growing prefix; let arrow /
    // End navigation reach past it (the window grows, then focus lands).
    itemCount: filteredNpcs.length,
    onRequestIndex: incremental.ensureIndexVisible,
  });
  const factionsById = React.useMemo(() => new Map(factions.map(f => [f.id, f])), [factions]);

  const handleNpcCreated = (data: any) => {
    const { id, ...npcData } = data;
    onNpcCreated(npcData);
  };

  return (
    <DashboardFrame
      eyebrow="World"
      icon="NPCs"
      title="NPCs"
      description="The allies, rivals and strangers your players will remember."
      createLabel="Create an NPC"
      list={
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h2 className="text-2xl font-semibold font-serif text-slate-100">Existing NPCs ({npcs.length})</h2>
            <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              aria-pressed={bestiaryOnly}
              onClick={toggleBestiary}
              title="Creature records: unnamed monsters a fight can name"
              className={`flex-shrink-0 rounded-lg border px-3 py-2 text-sm transition-colors ${
                bestiaryOnly
                  ? 'border-amber-400/60 bg-amber-400/10 text-amber-200'
                  : 'border-white/10 text-slate-300 hover:border-white/[0.16]'
              }`}
            >
              Bestiary
            </button>
            {bestiaryOnly && (
              <button
                type="button"
                onClick={() =>
                  onNpcCreated({
                    ...createDefaultNpc(),
                    name: 'New Creature',
                    kind: 'creature',
                    statBlock: createBlankStatBlock('New Creature'),
                  })
                }
                className="flex-shrink-0 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-sm text-amber-200 transition-colors hover:bg-amber-400/20"
              >
                New creature
              </button>
            )}
            <div className="relative max-w-xs w-full sm:w-auto">
              <Icons.Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search NPCs..."
                aria-label="Search NPCs"
                className={`${inputBaseClasses} w-full pl-9 pr-3 py-2 text-sm`}
              />
            </div>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {incremental.visibleItems.map((npc, index) => {
              const faction = npc.factionId ? factionsById.get(npc.factionId) : undefined;
              return (
                <NpcCard
                  key={npc.id}
                  npc={npc}
                  faction={faction}
                  index={index}
                  onSelectNpc={onSelectNpc}
                  getRovingProps={getRovingProps}
                />
              );
            })}
            {filteredNpcs.length === 0 && npcs.length > 0 && (
              <div className="md:col-span-2 xl:col-span-3 text-center py-10">
                <Icons.Search className="w-10 h-10 mx-auto mb-3 text-slate-700" />
                <p className="text-slate-400">
                  {searchTerm
                    ? `No ${bestiaryOnly ? 'creature records' : 'NPCs'} match "${searchTerm}"`
                    : 'No creature records yet. Turn on “Creature record” on an NPC’s Stats & Combat tab to keep it here.'}
                </p>
              </div>
            )}
            {npcs.length === 0 && (
              <div className="md:col-span-2 xl:col-span-3 text-center py-16">
                <Icons.NPCs className="w-16 h-16 mx-auto mb-4 text-slate-700" />
                <p className="text-lg font-serif text-slate-300 mb-2">No NPCs yet</p>
                <p className="text-sm text-slate-400">Create a character, rival, or ally for this world.</p>
                <DashboardCreateShortcut label="Create your first NPC" />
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
            noun="NPCs"
          />
        </div>
      }
      create={
        <EntityCreationPanel
          entityLabel="NPC"
          chatPanel={
            <EntityChatGenerator
              entityType="npc"
              isMockMode={isMockMode}
              campaignContext={campaignContext}
              onEntityCreated={handleNpcCreated}
              initialData={createDefaultNpc()}
              promptChips={NPC_PROMPT_CHIPS}
              renderPreview={(data, onUpdate) => (
                <NpcEditor
                  npc={{ ...data, id: 'preview' }}
                  isPreview
                  factions={factions}
                  allNpcs={npcs}
                  onUpdate={(_, updates) => onUpdate(updates)}
                  onDelete={() => {}}
                  isMockMode={isMockMode}
                />
              )}
            />
          }
          formPanel={
            <NpcGenerator
              onNpcCreated={onNpcCreated}
              isMockMode={isMockMode}
              isOfficialSetting={isOfficialSetting}
              factions={factions}
              campaignContext={campaignContext}
            />
          }
        />
      }
    />
  );
};
