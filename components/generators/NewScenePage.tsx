import React, { useState } from 'react';
import { Button } from '@/components/common/Button';
import { SceneGenerator } from '@/components/generators/SceneGenerator';
import { ContentWrapper } from '@/components/layout/ContentWrapper';
import type { Adventure, Campaign, Scene } from '@/types/index';

/** What stands in "Your idea" with no scene made of it yet, by campaign and adventure. The page closes at every look elsewhere. */
const unusedIdeas = new Map<string, string>();

interface NewScenePageProps {
  campaign: Campaign;
  adventure: Adventure;
  /** Opens an ordinary scene page on what the GM typed here, which may be nothing. */
  onWrite: (words: string) => void;
  onSceneCreated: (scene: Omit<Scene, 'id'>) => void;
  isMockMode: boolean;
  isOfficialSetting?: boolean;
  campaignContext?: string;
}

/** Create New Scene: ask the AI for one, or write it yourself. What is typed goes along to either, and waits here until then. */
export const NewScenePage: React.FC<NewScenePageProps> = ({ campaign, adventure, onWrite, ...generator }) => {
  const key = `${campaign.id}/${adventure.id}`;
  const [idea, setIdea] = useState(() => unusedIdeas.get(key) ?? '');
  const keepIdea = (words: string) => {
    setIdea(words);
    if (words) unusedIdeas.set(key, words);
    else unusedIdeas.delete(key);
  };
  return (
    <ContentWrapper
      title="Create New Scene"
      eyebrow={adventure.title}
      icon="Scenes"
      actions={
        <Button variant="secondary" size="sm" onClick={() => { onWrite(idea); keepIdea(''); }}>
          Write or paste it yourself
        </Button>
      }
    >
      <SceneGenerator
        campaign={campaign}
        allNpcs={campaign.npcs}
        allLocations={campaign.locations}
        idea={idea}
        onIdeaChange={keepIdea}
        {...generator}
      />
    </ContentWrapper>
  );
};
