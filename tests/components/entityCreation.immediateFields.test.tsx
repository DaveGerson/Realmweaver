// @vitest-environment jsdom
/** A draft's last keystrokes must be in Create, before any persisted-editor debounce fires. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EntityChatGenerator } from '../../components/generators/EntityChatGenerator';
import { NpcEditor } from '../../components/editors/NpcEditor';
import { SceneEditor } from '../../components/editors/SceneEditor';
import { ConfirmDialogProvider } from '../../hooks/useConfirmDialog';
import { createDefaultNpc, createDefaultScene } from '../../utils/entityUtils';

vi.mock('../../services/aiService', () => ({
  chatWithRealmWeaver: vi.fn(),
  generateEnhancedText: vi.fn(),
  generateNpc: vi.fn(),
}));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('immediately creating from an ordinary editor preview', () => {
  it('keeps an NPC’s description and traits before the field timers run', () => {
    const onEntityCreated = vi.fn();
    render(<ConfirmDialogProvider>
      <EntityChatGenerator entityType="npc" initialData={createDefaultNpc()} isMockMode onEntityCreated={onEntityCreated}
        renderPreview={(data, update) => <NpcEditor npc={{ ...data, id: 'preview' }} isPreview factions={[]}
          onUpdate={(_, changes) => update(changes)} onDelete={() => {}} isMockMode />} />
    </ConfirmDialogProvider>);

    fireEvent.change(screen.getByRole('combobox', { name: 'Description' }), { target: { value: 'Keeps the inn by the old ferry.' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Personality Traits' }), { target: { value: 'Remembers every guest’s name.' } });
    expect(onEntityCreated).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Create NPC' }));
    expect(onEntityCreated).toHaveBeenCalledWith(expect.objectContaining({
      description: 'Keeps the inn by the old ferry.', traits: 'Remembers every guest’s name.',
    }));
    act(() => vi.advanceTimersByTime(1000));
    expect(onEntityCreated).toHaveBeenCalledTimes(1);
  });

  it('keeps a scene’s read-aloud and GM notes before the field timers run', () => {
    const onEntityCreated = vi.fn();
    render(<ConfirmDialogProvider>
      <EntityChatGenerator entityType="scene" initialData={createDefaultScene()} isMockMode onEntityCreated={onEntityCreated}
        renderPreview={(data, update) => <SceneEditor scene={{ ...data, id: 'preview' }} isPreview allNpcs={[]} allLocations={[]}
          onUpdate={(_, changes) => update(changes)} onDelete={() => {}} isMockMode />} />
    </ConfirmDialogProvider>);

    fireEvent.change(screen.getByPlaceholderText(/Evocative 'box text'/), { target: { value: 'A warm lamp lights the inn’s open door.' } });
    fireEvent.change(screen.getByPlaceholderText(/GM-only notes:/), { target: { value: 'The innkeeper once worked on the ferry.' } });
    expect(onEntityCreated).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Create Scene' }));
    expect(onEntityCreated).toHaveBeenCalledWith(expect.objectContaining({
      readAloudText: 'A warm lamp lights the inn’s open door.', gmNotes: 'The innkeeper once worked on the ferry.',
    }));
    act(() => vi.advanceTimersByTime(1000));
    expect(onEntityCreated).toHaveBeenCalledTimes(1);
  });
});
