import React, { useMemo, useState } from 'react';
import type { Location, Faction } from '@/types/index';
import { generateLocation } from '@/services/aiService';
import { LocationEditor } from '@/components/editors/LocationEditor';
import { createDefaultLocation } from '@/utils/entityUtils';
import {
  QuickGeneratorForm,
  GeneratorSelectField,
  OfficialSettingNote,
  recordOptions,
} from '@/components/generators/QuickGeneratorForm';

interface LocationGeneratorProps {
  onLocationCreated: (location: Omit<Location, 'id'>) => void;
  isMockMode: boolean;
  isOfficialSetting?: boolean;
  allLocations?: Location[];
  factions?: Faction[];
  campaignContext?: string;
}

const PROMPT_CHIPS = [
  'A haunted forest clearing',
  'A bustling market district',
  'An ancient dwarven forge',
  'A hidden coastal smuggler\'s cove',
];

const BIOME_OPTIONS = [
  '', 'Forest', 'Mountain', 'Desert', 'Urban', 'Coastal',
  'Underground', 'Swamp', 'Arctic', 'Planar',
];

export const LocationGenerator: React.FC<LocationGeneratorProps> = ({
  onLocationCreated,
  isMockMode,
  isOfficialSetting = false,
  allLocations = [],
  factions = [],
  campaignContext,
}) => {
  const [biome, setBiome] = useState('');
  const [parentLocationId, setParentLocationId] = useState('');
  const [controllingFactionId, setControllingFactionId] = useState('');

  const parentLocationOptions = useMemo(() => recordOptions(allLocations), [allLocations]);
  const factionOptions = useMemo(() => recordOptions(factions), [factions]);
  const selectedParent = parentLocationId
    ? allLocations.find((loc) => loc.id === parentLocationId)
    : undefined;
  const selectedFaction = controllingFactionId
    ? factions.find((fac) => fac.id === controllingFactionId)
    : undefined;

  const buildFullPrompt = (prompt: string): string => {
    const parts: string[] = [];
    if (biome) parts.push(`[${biome}]`);
    if (selectedParent) parts.push(`[Located within: ${selectedParent.name}]`);
    if (selectedFaction) parts.push(`[Controlled by: ${selectedFaction.name}]`);
    if (prompt.trim()) parts.push(prompt.trim());
    return parts.join(' ');
  };

  return (
    <QuickGeneratorForm<Omit<Location, 'id' | 'parentLocationId' | 'subLocationIds'>>
      entityType="location"
      title="Location Generator"
      description={
        <>
          Describe a location, and the AI will create a vivid description and hidden secrets.
          <OfficialSettingNote show={isOfficialSetting} />
        </>
      }
      generateLabel="Generate Location"
      entityNoun="location"
      logTag="LocationGenerator"
      placeholder="e.g., A forgotten library hidden behind a waterfall."
      promptChips={PROMPT_CHIPS}
      isMockMode={isMockMode}
      campaignContext={campaignContext}
      buildPrompt={buildFullPrompt}
      onReset={() => {
        setBiome('');
        setParentLocationId('');
        setControllingFactionId('');
      }}
      renderExtraFields={(isLoading) => (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <GeneratorSelectField
            label="Biome / Setting"
            value={biome}
            onChange={setBiome}
            options={BIOME_OPTIONS}
            anyLabel="Any Biome"
            disabled={isLoading}
          />
          {allLocations.length > 0 && (
            <GeneratorSelectField
              label="Parent Location"
              value={selectedParent?.id ?? ''}
              onChange={setParentLocationId}
              options={parentLocationOptions}
              anyLabel="None"
              disabled={isLoading}
            />
          )}
          {factions.length > 0 && (
            <GeneratorSelectField
              label="Controlling Faction"
              value={selectedFaction?.id ?? ''}
              onChange={setControllingFactionId}
              options={factionOptions}
              anyLabel="None"
              disabled={isLoading}
            />
          )}
        </div>
      )}
      generate={(fullPrompt, signal) => generateLocation(fullPrompt, isMockMode, campaignContext, signal)}
      onGenerated={(locationData) => onLocationCreated({
        ...locationData,
        parentLocationId: selectedParent?.id,
        controllingFactionId: selectedFaction?.id,
        subLocationIds: [],
        connections: [],
        pointsOfInterest: [],
        loot: [],
      })}
      chatInitialData={{
        ...createDefaultLocation(),
        parentLocationId: selectedParent?.id,
        controllingFactionId: selectedFaction?.id,
      }}
      onChatEntityCreated={(data) => {
        const { id, ...locationData } = data;
        onLocationCreated(locationData);
      }}
      renderChatPreview={(data, onUpdate) => (
        <LocationEditor
          location={{ ...data, id: 'preview' }}
          isPreview
          allLocations={allLocations}
          allFactions={factions}
          onUpdate={(_, updates) => onUpdate(updates)}
          onDelete={() => {}}
          isMockMode={isMockMode}
          campaignContext={campaignContext}
        />
      )}
    />
  );
};
