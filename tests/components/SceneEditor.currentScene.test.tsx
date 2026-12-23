// @vitest-environment jsdom
/**
 * The scene page's button makes the scene the current one, which the DM Coach works from. It starts no session, and
 * its words no longer say or look as if it did: a GM who pressed "Start Session Here" played a night believing the
 * log was running.
 */
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createDefaultAdventure, createDefaultScene } from '../../utils/entityUtils';
import { setupTestEnvironment } from '../helpers/testStoreFactory';

setupTestEnvironment();
vi.mock('../../services/aiService', () => ({ generateNpc: vi.fn(), generateEnhancedText: vi.fn() }));

const { campaignService } = await import('../../services/campaignService');
const { SceneEditor } = await import('../../components/editors/SceneEditor');
const { ConfirmDialogProvider } = await import('../../hooks/useConfirmDialog');

afterEach(cleanup);

function Page({ sceneId }: { sceneId: string }) {
  const { campaigns, activeCampaignId } = React.useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  const campaign = campaigns.find(row => row.id === activeCampaignId)!;
  const scene = campaign.adventures[0].scenes.find(row => row.id === sceneId)!;
  return (
    <ConfirmDialogProvider>
      <SceneEditor
        scene={scene}
        allNpcs={[]}
        allLocations={[]}
        campaign={campaign}
        onUpdate={() => {}}
        onDelete={() => {}}
        isMockMode={false}
        isActiveScene={campaign.activeSceneId === scene.id}
        onSetActive={campaignService.setActiveScene}
      />
    </ConfirmDialogProvider>
  );
}

it('makes the scene the current one and says that no session started', () => {
  campaignService.prepareNewCampaign();
  campaignService.createCampaign('Saltmere', 'A grey coast', 'custom');
  campaignService.createFullAdventure({ ...createDefaultAdventure(), title: 'The Dark Lamp', scenes: [{ ...createDefaultScene(), title: 'The quay' }] });
  const sceneId = campaignService.getActiveCampaign()!.adventures[0].scenes[0].id;
  render(<Page sceneId={sceneId} />);

  const button = screen.getByRole('button', { name: /current scene/i });
  expect(button.getAttribute('aria-pressed')).toBe('false');
  expect(button.textContent).not.toMatch(/session|start/i);
  fireEvent.click(button);

  const pressed = screen.getByRole('button', { name: /current scene/i, pressed: true });
  expect(pressed.textContent).not.toMatch(/session|start/i);
  const campaign = campaignService.getActiveCampaign()!;
  expect(campaign.activeSceneId).toBe(sceneId);
  expect(campaign.activeSessionId).toBeFalsy();
  expect(campaign.sessionLogs.filter(session => session.status === 'active')).toEqual([]);

  fireEvent.click(pressed);
  expect(campaignService.getActiveCampaign()?.activeSceneId).toBeFalsy();
});
