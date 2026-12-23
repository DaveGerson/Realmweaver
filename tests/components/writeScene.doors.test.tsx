// @vitest-environment jsdom
/**
 * A GM with a finished scene writes or pastes it on an ordinary scene page, from the adventure's Scenes tab or from
 * Create New Scene, without asking the AI for one.
 */
import React, { useState, useSyncExternalStore } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Adventure, GeneratorType, Scene } from '../../types/index';
import { campaign } from '../helpers/records';

vi.mock(import('../../services/campaignService'), async (importOriginal) => {
  const mod = await importOriginal();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});
vi.mock(import('../../services/aiService'), async (importOriginal) => {
  const mod = await importOriginal();
  return { ...mod, generateScene: vi.fn() };
});

import { campaignService } from '../../services/campaignService';
import { generateScene } from '../../services/aiService';
import { ViewRouter } from '../../components/layout/ViewRouter';
import { AdventureEditor } from '../../components/editors/AdventureEditor';
import { ConfirmDialogProvider } from '../../hooks/useConfirmDialog';
import { ToastProvider } from '../../hooks/useToast';

const scene = (id: string): Scene =>
  ({ id, title: id, type: 'social', status: 'planned', readAloudText: 'old words', gmNotes: '', rewards: '', npcIds: [], skillChecks: [] });
const adventure = (id: string, scenes: Scene[]): Adventure => ({ id, title: id, hook: '', theme: '', level: 3, scenes });
const noop = () => {};

const open = () => campaignService.getState().campaigns[0];
const scenes = () => open().adventures[0].scenes;

/** The router over the real store, with only the selection App keeps. */
function Page({ generator = null }: { generator?: GeneratorType | null }) {
  const document = useSyncExternalStore(campaignService.subscribe, open);
  const [activeGenerator, setActiveGenerator] = useState(generator);
  const [sceneId, setSceneId] = useState<string | null>(null);
  const selectedAdventure = document.adventures[0];
  const props = {
    campaign: document, activeView: 'adventures', activeGenerator, isOfficialSetting: false, isMockMode: false,
    selectedAdventure, selectedScene: selectedAdventure.scenes.find(s => s.id === sceneId) ?? null,
    onNavigate: (type: string, id: string) => {
      setActiveGenerator(null);
      setSceneId(type === 'scene' ? id : null);
    },
    onAddToast: noop,
  } as unknown as React.ComponentProps<typeof ViewRouter>;
  return (
    <ToastProvider>
      <ConfirmDialogProvider>
        <button type="button" onClick={() => { setActiveGenerator(null); setSceneId(null); }}>Back to the adventure</button>
        <button type="button" onClick={() => { setActiveGenerator('scene'); setSceneId(null); }}>Create New Scene</button>
        {/* App starts the router afresh whenever the selection changes. */}
        <ViewRouter key={`${activeGenerator}:${sceneId}`} {...props} />
      </ConfirmDialogProvider>
    </ToastProvider>
  );
}

const writeIt = () => fireEvent.click(screen.getByRole('button', { name: 'Write or paste it yourself' }));
const openScenes = () => fireEvent.click(screen.getByRole('tab', { name: /^Scenes/ }));
const readAloud = () => screen.getByPlaceholderText(/box text/) as HTMLTextAreaElement;
const gmNotes = () => screen.getByLabelText('GM Notes') as HTMLTextAreaElement;
const idea = () => screen.getByLabelText('Your idea') as HTMLTextAreaElement;
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const PASTED = 'The bell is already ringing when the party reaches the quay.\n\nThree guards bar the ladder. One of them is lying.';

beforeEach(() => {
  vi.clearAllMocks();
  campaignService._updateState((d) => {
    d.campaigns = [campaign('A', { adventures: [adventure('adv', [scene('first')])] })] as never;
    d.activeCampaignId = 'A';
    d.appStatus = 'editing';
  });
});
afterEach(cleanup);

describe('Write or paste a scene yourself', () => {
  it.each([
    { from: 'the Scenes tab', generator: null },
    { from: 'Create New Scene', generator: 'scene' as const },
  ])('from $from: a blank scene opens at the end of the adventure, with no AI call', async ({ generator }) => {
    render(<Page generator={generator} />);
    if (!generator) openScenes();
    writeIt();

    await waitFor(() => expect(scenes()).toHaveLength(2));
    const added = scenes()[1];
    expect(readAloud().value).toBe('');
    expect(generateScene).not.toHaveBeenCalled();

    fireEvent.change(readAloud(), { target: { value: 'The bell is already ringing.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back to the adventure' }));
    openScenes();
    fireEvent.click(screen.getByTitle(`Open “${added.title}”`));
    expect(readAloud().value).toBe('The bell is already ringing.');
    expect(scenes()[0].readAloudText).toBe('old words');
  });

  it('takes along what is in "Your idea", to the notes only the GM sees', async () => {
    render(<Page generator="scene" />);
    fireEvent.change(idea(), { target: { value: PASTED } });
    writeIt();

    await waitFor(() => expect(scenes()).toHaveLength(2));
    expect(gmNotes().value).toBe(PASTED);
    // A pasted scene holds secrets: none of it may stand in the words the players hear.
    expect(readAloud().value).toBe('');
    expect(scenes()[1]).toMatchObject({ gmNotes: PASTED, readAloudText: '' });

    // The words moved: another press does not write the same scene twice.
    press('Create New Scene');
    expect(idea().value).toBe('');
    writeIt();
    await waitFor(() => expect(scenes()).toHaveLength(3));
    expect(scenes().map(({ gmNotes: notes }) => notes)).toEqual(['', PASTED, '']);
  });

  it('keeps what is in "Your idea" while the GM looks at something else, until a scene is made of it', async () => {
    vi.mocked(generateScene).mockResolvedValue({ ...scene('made'), title: 'Made' });
    render(<Page generator="scene" />);
    fireEvent.change(idea(), { target: { value: PASTED } });
    press('Back to the adventure');
    openScenes();
    writeIt();
    await waitFor(() => expect(scenes()).toHaveLength(2));
    expect(scenes()[1].gmNotes).toBe('');

    press('Create New Scene');
    expect(idea().value).toBe(PASTED);
    press('Generate Scene');
    await waitFor(() => expect(scenes()).toHaveLength(3));
    press('Create New Scene');
    expect(idea().value).toBe('');
  });

  it('is not offered in the preview of an unsaved adventure', () => {
    const draft = adventure('preview', []);
    render(
      <ToastProvider>
        <ConfirmDialogProvider>
          <AdventureEditor adventure={draft} campaign={open()} onUpdate={noop} isPreview onWriteScene={noop} />
        </ConfirmDialogProvider>
      </ToastProvider>,
    );
    openScenes();
    expect(screen.queryByRole('button', { name: 'Write or paste it yourself' })).toBeNull();
  });
});
