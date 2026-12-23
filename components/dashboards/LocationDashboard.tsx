
import React from 'react';
import type { Location, Faction } from '../../types/index';
import { LocationGenerator } from '../generators/LocationGenerator';
import { EntityChatGenerator } from '../generators/EntityChatGenerator';
import { LocationEditor } from '../editors/LocationEditor';
import { Icons } from '../common/Icons';
import { EntityCreationPanel } from '../common/EntityCreationPanel';
import { DashboardCreateShortcut } from '../common/DashboardCreationWorkspace';
import { DashboardFrame } from './DashboardFrame';
import { createDefaultLocation } from '../../utils/entityUtils';
import { useEntitySearch } from '../../hooks/useEntitySearch';
import { useRovingTabIndex, type RovingProps } from '../../hooks/useRovingTabIndex';
import { useIncrementalList } from '../../hooks/useIncrementalList';
import { IncrementalListFooter } from '../common/IncrementalListFooter';
import { inputBaseClasses } from '../common/Textarea';

const LOCATION_PROMPT_CHIPS = [
  'A haunted tavern',
  'An ancient temple',
  'A bustling marketplace',
  'A hidden cave',
];

interface LocationCardProps {
  location: Location;
  parent?: Location;
  index: number;
  onSelectLocation: (id: string) => void;
  getRovingProps: (index: number) => RovingProps;
}

const LocationCard = React.memo(function LocationCard({ location, parent, index, onSelectLocation, getRovingProps }: LocationCardProps) {
  const connectionCount = location.connections?.length ?? 0;
  const descSnippet = location.description ? location.description.slice(0, 80) + (location.description.length > 80 ? '…' : '') : '';
  return (
    <button
      onClick={() => onSelectLocation(location.id)}
      className="card-parchment p-4 rounded-xl border border-white/[0.07] border-l-2 border-l-emerald-400/80 text-left shadow-card hover:-translate-y-0.5 hover:border-white/[0.12] hover:border-l-emerald-300 transition-all space-y-2"
      {...getRovingProps(index)}
    >
      <h3 className="font-serif text-[17px] font-semibold text-emerald-200 leading-snug">{location.name}</h3>
      {descSnippet && (
        <p className="text-xs text-slate-400 leading-relaxed">{descSnippet}</p>
      )}
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        {connectionCount > 0 && (
          <span className="text-[10px] bg-emerald-900/40 text-emerald-300 border border-emerald-500/30 rounded-full px-2 py-0.5">
            {connectionCount} {connectionCount === 1 ? 'connection' : 'connections'}
          </span>
        )}
        {parent && (
          <span className="text-[10px] text-slate-500 flex items-center gap-1">
            <Icons.ChevronRight className="w-3 h-3" />{parent.name}
          </span>
        )}
      </div>
    </button>
  );
});

interface LocationDashboardProps {
  locations: Location[];
  factions?: Faction[];
  onLocationCreated: (data: Omit<Location, 'id'>) => void;
  onSelectLocation: (id: string) => void;
  isMockMode: boolean;
  isOfficialSetting?: boolean;
  campaignContext?: string;
}

export const LocationDashboard: React.FC<LocationDashboardProps> = ({ locations, factions = [], onLocationCreated, onSelectLocation, isMockMode, isOfficialSetting, campaignContext }) => {
  const { filteredEntities: filteredLocations, searchTerm, setSearchTerm } = useEntitySearch(locations, ['name', 'aliases', 'description', 'secrets']);
  const incremental = useIncrementalList(filteredLocations, { resetKey: searchTerm });
  const { getRovingProps } = useRovingTabIndex({
    direction: 'both', columns: { base: 1, md: 2, xl: 3 },
    // N4: above ~100 cards the grid renders a growing prefix; let arrow /
    // End navigation reach past it (the window grows, then focus lands).
    itemCount: filteredLocations.length,
    onRequestIndex: incremental.ensureIndexVisible,
  });
  const locationsById = React.useMemo(() => new Map(locations.map(l => [l.id, l])), [locations]);

  const handleLocationCreated = (data: any) => {
    const { id, ...locationData } = data;
    onLocationCreated({
      ...locationData,
      parentLocationId: undefined,
      subLocationIds: locationData.subLocationIds ?? [],
      connections: locationData.connections ?? [],
      pointsOfInterest: locationData.pointsOfInterest ?? [],
      loot: locationData.loot ?? [],
    });
  };

  return (
    <DashboardFrame
      eyebrow="World"
      icon="Locations"
      title="Locations"
      description="The places your story passes through: cities, ruins, taverns and the roads between them."
      createLabel="Create a location"
      list={
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h2 className="text-2xl font-semibold font-serif text-slate-100">Existing Locations ({locations.length})</h2>
            <div className="relative max-w-xs w-full sm:w-auto">
              <Icons.Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search locations..."
                aria-label="Search locations"
                className={`${inputBaseClasses} w-full pl-9 pr-3 py-2 text-sm`}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {incremental.visibleItems.map((location, index) => {
              const parent = location.parentLocationId ? locationsById.get(location.parentLocationId) : undefined;
              return (
                <LocationCard
                  key={location.id}
                  location={location}
                  parent={parent}
                  index={index}
                  onSelectLocation={onSelectLocation}
                  getRovingProps={getRovingProps}
                />
              );
            })}
            {filteredLocations.length === 0 && locations.length > 0 && (
              <div className="md:col-span-2 xl:col-span-3 text-center py-10">
                <Icons.Search className="w-10 h-10 mx-auto mb-3 text-slate-700" />
                <p className="text-slate-400">No locations match "{searchTerm}"</p>
              </div>
            )}
            {locations.length === 0 && (
              <div className="md:col-span-2 xl:col-span-3 text-center py-16">
                <Icons.Locations className="w-16 h-16 mx-auto mb-4 text-slate-700" />
                <p className="text-lg font-serif text-slate-300 mb-2">No locations yet</p>
                <p className="text-sm text-slate-400">Create a place for the story to happen.</p>
                <DashboardCreateShortcut label="Create your first location" />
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
            noun="locations"
          />
        </div>
      }
      create={
        <EntityCreationPanel
          entityLabel="Location"
          chatPanel={
            <EntityChatGenerator
              entityType="location"
              isMockMode={isMockMode}
              campaignContext={campaignContext}
              onEntityCreated={handleLocationCreated}
              initialData={createDefaultLocation()}
              promptChips={LOCATION_PROMPT_CHIPS}
              renderPreview={(data, onUpdate) => (
                <LocationEditor
                  location={{ ...data, id: 'preview' }}
                  isPreview
                  allLocations={locations}
                  allFactions={factions}
                  onUpdate={(_, updates) => onUpdate(updates)}
                  onDelete={() => {}}
                  isMockMode={isMockMode}
                />
              )}
            />
          }
          formPanel={
            <LocationGenerator
              onLocationCreated={onLocationCreated}
              isMockMode={isMockMode}
              isOfficialSetting={isOfficialSetting}
              allLocations={locations}
              factions={factions}
              campaignContext={campaignContext}
            />
          }
        />
      }
    />
  );
};
