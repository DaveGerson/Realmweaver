// @vitest-environment jsdom
/**
 * SPEC: a scene's Connections list the leads its place and people have, and one the GM ties to the scene itself. The
 * lead's own card names the scene, and "Here now" keeps the lead while that scene is live. A title the party has not
 * learned stays covered until the GM asks. The page decides nothing about when a lead is found.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Campaign, Secret } from '../../types/index';
import { createDefaultAdventure, createDefaultScene } from '../../utils/entityUtils';
import { leadsForScene } from '../../utils/leadTies';
import { setupTestEnvironment } from '../helpers/testStoreFactory';

setupTestEnvironment();
vi.mock('../../services/aiService', () => ({ generateNpc: vi.fn(), generateEnhancedText: vi.fn(), generateSecretBatch: vi.fn() }));

const { campaignService } = await import('../../services/campaignService');
const { SceneEditor } = await import('../../components/editors/SceneEditor');
const { SecretsTracker } = await import('../../components/tools/SecretsTracker');
const { ConfirmDialogProvider } = await import('../../hooks/useConfirmDialog');

const LEDGER = 'The ledger is in the lamp room';
const BELL = 'The bell is cast from a drowned ship';

const campaign = (): Campaign => campaignService.getActiveCampaign()!;
const scene = () => campaign().adventures[0].scenes[0];
const lead = (title: string): Secret => campaign().secrets!.find((secret) => secret.title === title)!;

beforeEach(() => {
  campaignService.prepareNewCampaign();
  campaignService.createCampaign('Saltmere', 'A grey coast', 'custom');
  campaignService.createNpc({ name: 'Bram Holt' } as never);
  campaignService.createLocation({ name: 'The Sunken Temple' } as never);
  const [{ id: bram }] = campaign().npcs;
  const [{ id: temple }] = campaign().locations;
  campaignService.createFullAdventure({
    ...createDefaultAdventure(), title: 'The Dark Lamp',
    scenes: [{ ...createDefaultScene(), title: 'The altar', locationId: temple, npcIds: [bram] }, { ...createDefaultScene(), title: 'The road' }],
  });
  campaignService.createSecret({ title: LEDGER, content: 'Behind the lamp.', category: 'clue', linkedEntityIds: [bram, temple] } as never);
  campaignService.createSecret({ title: BELL, content: 'It hums.', category: 'clue', linkedEntityIds: [] } as never);
});
afterEach(cleanup);

/** The scene's page, at its Connections. */
function openScene(at = 0) {
  const Page = () => {
    React.useSyncExternalStore(campaignService.subscribe, campaignService.getState);
    const shown = campaign().adventures[0].scenes[at];
    return (
      <ConfirmDialogProvider>
        <SceneEditor
          scene={shown} allNpcs={campaign().npcs} allLocations={campaign().locations} campaign={campaign()} isMockMode={false}
          onUpdate={(id, changes) => campaignService.updateScene(campaign().adventures[0].id, id, changes)} onDelete={() => {}} onNavigate={() => {}}
        />
      </ConfirmDialogProvider>
    );
  };
  render(<Page />);
  fireEvent.click(screen.getByRole('tab', { name: /Connections/ }));
  return within(screen.getByRole('region', { name: 'Leads here' }));
}

const rows = (block: ReturnType<typeof within>) => block.queryAllByRole('listitem').map((row) => row.textContent);

const openTracker = () => {
  cleanup();
  render(<ConfirmDialogProvider><SecretsTracker campaign={campaign()} onNavigate={() => {}} /></ConfirmDialogProvider>);
};

describe('the leads a scene has', () => {
  it('lists a lead of its place and its person once, naming both, and covered until the GM asks', () => {
    const block = openScene();
    expect(rows(block)).toEqual([]);
    expect(block.queryByText(LEDGER)).toBeNull();
    fireEvent.click(block.getByRole('button', { name: 'Show 1 the party has not learned' }));
    expect(rows(block)).toEqual([`${LEDGER}(not learned yet)through The Sunken Temple, through Bram Holt`]);
  });

  it('holds a lead of its own, listed there and not among its mentions, until the GM takes it out or deletes it', () => {
    const block = openScene();
    fireEvent.click(block.getByRole('button', { name: 'Tie a lead to this scene' }));
    fireEvent.click(block.getByRole('button', { name: BELL }));
    fireEvent.click(block.getByRole('button', { name: 'Done' }));
    expect(scene().mentionedEntityIds).toEqual([lead(BELL).id]);
    fireEvent.click(block.getByRole('button', { name: 'Show 2 the party has not learned' }));
    expect(rows(block)[1]).toBe(`${BELL}(not learned yet)tied to this sceneRemove`);
    expect(screen.queryByRole('region', { name: 'Mentions' })).toBeNull();

    fireEvent.click(block.getByRole('button', { name: `Remove ${BELL} from this scene` }));
    expect(scene().mentionedEntityIds).toEqual([]);
    expect(rows(block)).toHaveLength(1);

    campaignService.updateScene(campaign().adventures[0].id, scene().id, { mentionedEntityIds: [lead(BELL).id] });
    campaignService.deleteSecret(lead(BELL).id);
    expect(scene().mentionedEntityIds).toEqual([]);
  });

  it('is said on the lead\u2019s card, and keeps the lead in "Here now" while the scene is live', () => {
    campaignService.updateScene(campaign().adventures[0].id, scene().id, { mentionedEntityIds: [lead(BELL).id] });
    campaignService.setActiveScene(scene().id);
    openTracker();
    fireEvent.click(screen.getByRole('button', { name: 'Here now' }));
    expect(screen.queryByText(BELL)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: BELL }));
    expect(screen.getByText('In the scenes')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show quick info for The altar' })).toBeTruthy();

    campaignService.setActiveScene(campaign().adventures[0].scenes[1].id);
    openTracker();
    fireEvent.click(screen.getByRole('button', { name: 'Here now' }));
    expect(screen.queryByText(BELL)).toBeNull();
  });

  it('has none where no lead names the place or anyone there', () => {
    const block = openScene(1);
    expect(block.queryByRole('list')).toBeNull();
    expect(leadsForScene(campaign(), campaign().adventures[0].scenes[1])).toEqual([]);
  });

  it('does not claim a tie by an id that another record has too', () => {
    const twin = { ...campaign(), items: [{ id: lead(BELL).id, name: 'A bell' }] } as unknown as Campaign;
    const held = { ...scene(), mentionedEntityIds: [lead(BELL).id] };
    expect(leadsForScene(campaign(), held).map(({ title }) => title)).toEqual([LEDGER, BELL]);
    expect(leadsForScene(twin, held).map(({ title }) => title)).toEqual([LEDGER]);
  });
});
