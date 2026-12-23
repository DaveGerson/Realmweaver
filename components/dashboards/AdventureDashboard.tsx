
import React, { useMemo, useState } from 'react';
import { useRovingTabIndex, type RovingProps } from '../../hooks/useRovingTabIndex';
import { useIncrementalList } from '../../hooks/useIncrementalList';
import { IncrementalListFooter } from '../common/IncrementalListFooter';
import { useEntitySearch } from '@/hooks/useEntitySearch';
import type { Adventure, AdventureForBatchAdd, Campaign } from '../../types/index';
import { AdventureGenerator } from '../generators/AdventureGenerator';
import { EntityChatGenerator } from '../generators/EntityChatGenerator';
import { AdventureEditor } from '../editors/AdventureEditor';
import { Button } from '../common/Button';
import { Icons } from '../common/Icons';
import { inputBaseClasses } from '../common/Textarea';
import { EntityCreationPanel } from '../common/EntityCreationPanel';
import { DashboardCreateShortcut } from '../common/DashboardCreationWorkspace';
import { DashboardFrame } from './DashboardFrame';
import { createDefaultAdventure } from '../../utils/entityUtils';

const AddSavedModuleDialog = React.lazy(() =>
  import('../dialogs/AddSavedModuleDialog').then(module => ({ default: module.AddSavedModuleDialog })),
);

/** Returns a Tailwind color class for a completeness dot given a percentage 0-100. */
function completenessColor(pct: number): string {
  if (pct >= 67) return 'bg-green-500';
  if (pct >= 33) return 'bg-amber-500';
  return 'bg-red-500';
}

/** Key fields for Adventure completeness: title, hook, theme, level (>0). */
function adventureCompleteness(adv: { title?: string; hook?: string; theme?: string; level?: number; scenes?: any[] }): number {
  const checks = [
    !!(adv.title?.trim()),
    !!(adv.hook?.trim()),
    !!(adv.theme?.trim()),
    (adv.scenes?.length ?? 0) > 0,
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

const ADVENTURE_PROMPT_CHIPS = [
  'A dungeon crawl',
  'A political intrigue',
  'A rescue mission',
  'A mystery to solve',
];

/** The way in for an adventure the GM already has written; nothing where it is not offered. */
const BringInTextButton: React.FC<{ variant: 'secondary' | 'ghost'; onClick?: () => void; className?: string }> = ({
  variant, onClick, className,
}) =>
  onClick ? (
    <Button variant={variant} onClick={onClick} className={className}>
      <Icons.FileText className="w-4 h-4 mr-1.5" aria-hidden="true" />
      Bring in an adventure from text
    </Button>
  ) : null;

const NoAdventures: React.FC<{ onBringInText?: () => void }> = ({ onBringInText }) => (
  <div className="md:col-span-2 xl:col-span-3 text-center py-16">
    <Icons.Adventures className="w-16 h-16 mx-auto mb-4 text-slate-700" aria-hidden="true" />
    <p className="text-lg font-serif text-slate-300 mb-2">No adventures yet</p>
    <p className="text-sm text-slate-400">Draft an adventure and add scenes when you are ready.</p>
    <DashboardCreateShortcut label="Create your first adventure" />
    <BringInTextButton variant="ghost" onClick={onBringInText} className="mx-auto mt-2 flex min-h-10" />
  </div>
);

interface AdventureCardProps {
  adv: Adventure;
  index: number;
  onSelectAdventure: (id: string) => void;
  getRovingProps: (index: number) => RovingProps;
}

const AdventureCard = React.memo(function AdventureCard({ adv, index, onSelectAdventure, getRovingProps }: AdventureCardProps) {
  const totalScenes = adv.scenes?.length ?? 0;
  const completedScenes = adv.scenes?.filter(s => s.status === 'completed').length ?? 0;
  const completionPct = totalScenes > 0 ? Math.round((completedScenes / totalScenes) * 100) : 0;
  const hookSnippet = adv.hook ? adv.hook.slice(0, 80) + (adv.hook.length > 80 ? '…' : '') : '';
  const pct = adventureCompleteness(adv);
  return (
    <button
      onClick={() => onSelectAdventure(adv.id)}
      className="card-parchment relative p-4 rounded-xl border border-white/[0.07] border-l-2 border-l-orange-400/80 text-left shadow-card hover:-translate-y-0.5 hover:border-white/[0.12] hover:border-l-orange-300 transition-all space-y-2"
      {...getRovingProps(index)}
    >
      <span className={`absolute top-2 right-2 w-1.5 h-1.5 rounded-full ${completenessColor(pct)}`} title={`${pct}% complete`} />
      <h3 className="font-serif text-[17px] font-semibold text-orange-200 leading-snug pr-4">{adv.title}</h3>
      {hookSnippet && (
        <p className="text-xs text-slate-400 leading-relaxed">{hookSnippet}</p>
      )}
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <span className="rounded-full border border-white/10 bg-slate-900 px-2 py-0.5 text-xs text-slate-300">
          Lvl {adv.level}
        </span>
        {totalScenes > 0 && (
          <span className="rounded-full border border-orange-500/30 bg-slate-900 px-2 py-0.5 text-xs text-orange-300">
            {completedScenes}/{totalScenes} scenes ({completionPct}%)
          </span>
        )}
      </div>
    </button>
  );
});

interface AdventureDashboardProps {
  campaign?: Campaign;
  adventures: Adventure[];
  /** The GM's other campaigns, which a module can be copied from. */
  otherCampaigns?: Campaign[];
  onAdventureCreated: (data: AdventureForBatchAdd) => void;
  onSelectAdventure: (id: string) => void;
  onAddToast?: (message: string, variant?: 'success' | 'error' | 'info') => void;
  /** Opens the wizard where a GM's own adventure text goes; campaigns only. */
  onBringInText?: () => void;
  isMockMode: boolean;
  isOfficialSetting?: boolean;
  campaignContext?: string;
}

/** Browse adventures and review draft scenes against the current campaign. */
export const AdventureDashboard: React.FC<AdventureDashboardProps> = ({
  campaign,
  adventures,
  otherCampaigns = [],
  onAdventureCreated,
  onSelectAdventure,
  onAddToast,
  onBringInText,
  isMockMode,
  isOfficialSetting,
  campaignContext,
}) => {
  const [addModuleOpenForId, setAddModuleOpenForId] = useState<string | null>(null);
  const canReuseModule = Boolean(campaign && otherCampaigns.length);
  const addModuleOpen = canReuseModule && addModuleOpenForId === campaign?.id;

  // Normalize: adventure uses `title`, hook needs `name`
  const normalizedAdventures = useMemo(
    () => adventures.map(a => ({ ...a, name: a.title })),
    [adventures],
  );

  const { filteredEntities: filteredNormalized, searchTerm, setSearchTerm } = useEntitySearch(
    normalizedAdventures,
    ['name', 'hook', 'theme'],
  );

  // Re-associate back to originals by id for type safety
  const filteredAdventures = useMemo(() => {
    const ids = new Set(filteredNormalized.map(a => a.id));
    return adventures.filter(a => ids.has(a.id));
  }, [filteredNormalized, adventures]);
  const incremental = useIncrementalList(filteredAdventures, { resetKey: searchTerm });
  const { getRovingProps } = useRovingTabIndex({
    direction: 'both', columns: { base: 1, md: 2, xl: 3 },
    // N4: above ~100 cards the grid renders a growing prefix; let arrow /
    // End navigation reach past it (the window grows, then focus lands).
    itemCount: filteredAdventures.length,
    onRequestIndex: incremental.ensureIndexVisible,
  });

  const handleAdventureCreated = (data: any) => {
    const { id, ...advData } = data;
    onAdventureCreated(advData);
  };

  // Minimal mock campaign for the preview editor
  const previewCampaign: Campaign = {
    id: 'preview',
    title: 'Preview',
    setting: '',
    settingType: 'custom',
    articles: [],
    adventures: [],
    npcs: [],
    locations: [],
    factions: [],
    items: [],
    sessionLogs: [],
    playerCharacters: [],
    notes: [],
    plots: [],
  };

  return (
    <DashboardFrame
      eyebrow="Story"
      icon="Adventures"
      title="Adventures"
      description="Arcs of play, each a handful of scenes you can run in any order."
      createLabel="Create an adventure"
      list={
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h2 className="text-2xl font-semibold font-serif text-slate-100">Existing Adventures ({adventures.length})</h2>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
              <BringInTextButton variant="secondary" onClick={onBringInText} />
              {canReuseModule && (
                <Button
                  variant="secondary"
                  onClick={() => setAddModuleOpenForId(campaign!.id)}
                >
                  <Icons.BookCopy className="w-4 h-4 mr-1.5" aria-hidden="true" />
                  Add a saved module
                </Button>
              )}
              <div className="relative w-full sm:max-w-xs">
                <Icons.Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" aria-hidden="true" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  placeholder="Search adventures..."
                  aria-label="Search adventures"
                  className={`${inputBaseClasses} w-full pl-9 pr-3 py-2 text-sm`}
                />
              </div>
            </div>
          </div>
          {addModuleOpen && campaign && (
            <React.Suspense fallback={<p role="status" className="mb-4 text-sm text-slate-300">Opening saved modules…</p>}>
              <AddSavedModuleDialog
                campaign={campaign}
                sources={otherCampaigns}
                onClose={() => setAddModuleOpenForId(null)}
                onAdded={adventureIds => {
                  const count = adventureIds.length;
                  onAddToast?.(
                    count === 1
                      ? 'Added 1 saved module and its linked preparation.'
                      : `Added ${count} saved modules and their linked preparation.`,
                    'success',
                  );
                  if (count === 1) {
                    onSelectAdventure(adventureIds[0]);
                  }
                }}
              />
            </React.Suspense>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {incremental.visibleItems.map((adv, index) => (
              <AdventureCard
                key={adv.id}
                adv={adv}
                index={index}
                onSelectAdventure={onSelectAdventure}
                getRovingProps={getRovingProps}
              />
            ))}
            {filteredAdventures.length === 0 && adventures.length > 0 && (
              <div className="md:col-span-2 xl:col-span-3 text-center py-10">
                <Icons.Search className="w-10 h-10 mx-auto mb-3 text-slate-700" />
                <p className="text-slate-400">No adventures match "{searchTerm}"</p>
              </div>
            )}
            {adventures.length === 0 && <NoAdventures onBringInText={onBringInText} />}
          </div>
          <IncrementalListFooter
            hasMore={incremental.hasMore}
            remaining={incremental.remaining}
            visibleCount={incremental.visibleCount}
            totalCount={incremental.totalCount}
            showMore={incremental.showMore}
            sentinelRef={incremental.sentinelRef}
            noun="adventures"
          />
        </div>
      }
      create={
        <EntityCreationPanel
          entityLabel="Adventure"
          chatPanel={
            <EntityChatGenerator
              entityType="adventure"
              isMockMode={isMockMode}
              campaignContext={campaignContext}
              onEntityCreated={handleAdventureCreated}
              initialData={createDefaultAdventure()}
              promptChips={ADVENTURE_PROMPT_CHIPS}
              renderPreview={(data, onUpdate) => (
                <AdventureEditor
                  isPreview
                  adventure={{ ...data, id: 'preview' }}
                  campaign={campaign ?? previewCampaign}
                  onUpdate={(_, updates) => onUpdate(updates)}
                  isMockMode={isMockMode}
                  campaignContext={campaignContext}
                />
              )}
            />
          }
          formPanel={
            <AdventureGenerator
              campaign={campaign}
              onAdventureCreated={onAdventureCreated}
              isMockMode={isMockMode}
              isOfficialSetting={isOfficialSetting}
              campaignContext={campaignContext}
            />
          }
        />
      }
    />
  );
};
