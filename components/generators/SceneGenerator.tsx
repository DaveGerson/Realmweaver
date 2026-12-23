import React, { useMemo } from 'react';
import type { Campaign, Scene, NPC, Location } from '@/types/index';
import { resolveSceneLinks, type SceneLinkRoster } from '@/services/linking/sceneLinks';
import { generateScene } from '@/services/aiService';
import { SceneEditor } from '@/components/editors/SceneEditor';
import { SceneLinkReview } from '@/components/common/SceneLinkReview';
import { createDefaultScene } from '@/utils/entityUtils';
import {
  QuickGeneratorForm,
  OfficialSettingNote,
  ensureSceneLinksContext,
} from '@/components/generators/QuickGeneratorForm';

interface SceneGeneratorProps {
  campaign?: Campaign;
  onSceneCreated: (scene: Omit<Scene, 'id'>) => void;
  isMockMode: boolean;
  isOfficialSetting?: boolean;
  allNpcs?: NPC[];
  allLocations?: Location[];
  campaignContext?: string;
  /** The words in "Your idea", when the page around the form keeps them. */
  idea?: string;
  onIdeaChange?: (words: string) => void;
}

const PROMPT_CHIPS = [
  'A tense negotiation with a rival faction',
  'An ambush in a narrow mountain pass',
  'A mysterious discovery in ancient ruins',
  'A daring escape from a collapsing dungeon',
];

export const SceneGenerator: React.FC<SceneGeneratorProps> = ({
  campaign,
  onSceneCreated,
  isMockMode,
  isOfficialSetting = false,
  allNpcs = [],
  allLocations = [],
  campaignContext,
  idea,
  onIdeaChange,
}) => {
  const effectiveContext = useMemo(
    () => ensureSceneLinksContext(campaign, campaignContext),
    [campaign, campaignContext],
  );
  const roster = useMemo<SceneLinkRoster>(
    () => campaign ?? { npcs: allNpcs, locations: allLocations },
    [campaign, allNpcs, allLocations],
  );
  const hasRoster = Boolean(campaign) || allNpcs.length > 0 || allLocations.length > 0;
  const resolveDraft = (draft: Omit<Scene, 'id'>) =>
    hasRoster ? resolveSceneLinks(draft, roster) : draft;

  return (
    <QuickGeneratorForm<Omit<Scene, 'id'>>
      entityType="scene"
      title="Scene Generator"
      description={
        <>
          Describe a situation, and the AI will build a complete scene with read-aloud text and GM notes.
          <OfficialSettingNote show={isOfficialSetting} />
        </>
      }
      generateLabel="Generate Scene"
      entityNoun="scene"
      logTag="SceneGenerator"
      placeholder="e.g., A tense negotiation with a goblin chief"
      rows={5}
      promptChips={PROMPT_CHIPS}
      idea={idea}
      onIdeaChange={onIdeaChange}
      isMockMode={isMockMode}
      campaignContext={effectiveContext}
      generate={(prompt, signal) => generateScene(prompt, isMockMode, effectiveContext, signal)}
      onGenerated={onSceneCreated}
      renderWideOptionExtra={
        hasRoster
          ? (data, onUpdate) => {
            const resolved = resolveDraft(data);
            return (
              <SceneLinkReview
                scene={resolved}
                roster={roster}
                onChange={(links) => onUpdate({ ...resolved, ...links })}
              />
            );
          }
          : undefined
      }
      chatInitialData={createDefaultScene()}
      onChatEntityCreated={(data) => {
        const sceneData = { ...data };
        delete sceneData.id;
        onSceneCreated(sceneData);
      }}
      renderChatPreview={(data, onUpdate) => {
        const resolved = resolveDraft(data);
        return (
          <div className="flex h-full flex-col">
            {hasRoster && (
              <div className="border-b border-white/[0.06] px-4 py-2">
                <SceneLinkReview
                  scene={resolved}
                  roster={roster}
                  onChange={(links) => onUpdate({ ...resolved, ...links })}
                />
              </div>
            )}
            <div className="min-h-0 flex-1">
              <SceneEditor
                campaign={campaign}
                scene={{ ...resolved, id: 'preview' }}
                isPreview
                allNpcs={allNpcs}
                allLocations={allLocations}
                onUpdate={(_, updates) => onUpdate(updates)}
                onDelete={() => {}}
                isMockMode={isMockMode}
                campaignContext={effectiveContext}
              />
            </div>
          </div>
        );
      }}
    />
  );
};
