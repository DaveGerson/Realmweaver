import React, { useId, useMemo, useState } from 'react';
import { generateAdventure } from '@/services/aiService';
import { resolveSceneLinks } from '@/services/linking/sceneLinks';
import type { AdventureForBatchAdd, Campaign } from '@/types/index';
import { createDefaultAdventure } from '@/utils/entityUtils';
import { AdventureEditor } from '@/components/editors/AdventureEditor';
import { SceneLinkReview } from '@/components/common/SceneLinkReview';
import { inputBaseClasses } from '@/components/common/Textarea';
import { fieldLabelClasses } from '@/components/common/fieldStyles';
import {
  QuickGeneratorForm,
  GeneratorSelectField,
  OfficialSettingNote,
  ensureSceneLinksContext,
} from '@/components/generators/QuickGeneratorForm';

interface AdventureGeneratorProps {
  campaign?: Campaign;
  onAdventureCreated: (adventureData: AdventureForBatchAdd) => void;
  isMockMode: boolean;
  isOfficialSetting?: boolean;
  campaignContext?: string;
}

const PROMPT_CHIPS = [
  'A heist in a noble\'s manor',
  'An investigation into disappearing townsfolk',
  'A race to stop a ritual before the solstice',
  'A journey through a monster-haunted wilderness',
];

const LEVEL_RANGE_OPTIONS = ['', '1-4', '5-10', '11-16', '17-20'];

const PREVIEW_CAMPAIGN: Campaign = {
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

export const AdventureGenerator: React.FC<AdventureGeneratorProps> = ({
  campaign,
  onAdventureCreated,
  isMockMode,
  isOfficialSetting = false,
  campaignContext,
}) => {
  const [levelRange, setLevelRange] = useState('');
  const [partySize, setPartySize] = useState<number | ''>(4);
  const partySizeId = useId();
  const effectiveContext = useMemo(
    () => ensureSceneLinksContext(campaign, campaignContext),
    [campaign, campaignContext],
  );

  const buildFullPrompt = (prompt: string): string => {
    const parts: string[] = [];
    if (levelRange) parts.push(`[Levels ${levelRange}]`);
    if (partySize !== '') parts.push(`[Party of ${partySize}]`);
    if (prompt.trim()) parts.push(prompt.trim());
    return parts.join(' ');
  };

  return (
    <QuickGeneratorForm<AdventureForBatchAdd>
      entityType="adventure"
      title="Adventure Generator"
      description={
        <>
          Describe a concept for an adventure, and the AI will generate a complete outline with a hook, theme, and multiple scenes to get you started.
          <OfficialSettingNote show={isOfficialSetting} />
        </>
      }
      generateLabel="Generate Adventure"
      entityNoun="adventure"
      logTag="AdventureGenerator"
      placeholder="e.g., A mystery in a wizard's tower where spells have started to go haywire."
      promptChips={PROMPT_CHIPS}
      isMockMode={isMockMode}
      campaignContext={effectiveContext}
      buildPrompt={buildFullPrompt}
      onReset={() => {
        setLevelRange('');
        setPartySize(4);
      }}
      renderExtraFields={(isLoading) => (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <GeneratorSelectField
            label="Level Range"
            value={levelRange}
            onChange={setLevelRange}
            options={LEVEL_RANGE_OPTIONS}
            anyLabel="Any Level"
            formatOption={(opt) => `Levels ${opt}`}
            disabled={isLoading}
          />
          <div className="min-w-0">
            <label htmlFor={partySizeId} className={`${fieldLabelClasses} mb-1.5`}>Party Size</label>
            <input
              id={partySizeId}
              type="number"
              min={1}
              max={10}
              value={partySize}
              onChange={(e) => setPartySize(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
              disabled={isLoading}
              className={`${inputBaseClasses} w-full px-3 py-2 text-sm tabular-nums`}
            />
          </div>
        </div>
      )}
      generate={(fullPrompt, signal) => generateAdventure(fullPrompt, isMockMode, effectiveContext, signal)}
      onGenerated={onAdventureCreated}
      renderWideOptionExtra={
        campaign
          ? (data, onUpdate) =>
            data.scenes.length > 0 ? (
              <div className="space-y-1.5 border-t border-white/[0.06] pt-2">
                {data.scenes.map((scene, sceneIdx) => {
                  const resolved = resolveSceneLinks(scene, campaign);
                  return (
                    <div key={sceneIdx} className="space-y-0.5">
                      <p className="text-[11px] font-medium text-slate-300">
                        {sceneIdx + 1}. {scene.title || 'Untitled scene'}
                      </p>
                      <SceneLinkReview
                        scene={resolved}
                        roster={campaign}
                        onChange={(links) =>
                          onUpdate({
                            ...data,
                            scenes: data.scenes.map((existing, i) =>
                              i === sceneIdx ? { ...resolved, ...links } : existing,
                            ),
                          })
                        }
                      />
                    </div>
                  );
                })}
              </div>
            ) : null
          : undefined
      }
      chatInitialData={createDefaultAdventure()}
      onChatEntityCreated={(data) => {
        const { id, ...advData } = data;
        onAdventureCreated(advData);
      }}
      renderChatPreview={(data, onUpdate) => (
        <AdventureEditor
          adventure={{ ...data, id: 'preview' }}
          isPreview
          campaign={campaign ?? PREVIEW_CAMPAIGN}
          onUpdate={(_, updates) => onUpdate(updates)}
          isMockMode={isMockMode}
          campaignContext={effectiveContext}
        />
      )}
    />
  );
};
