// @vitest-environment jsdom
/**
 * SPEC: ticking a scene on in the session log brings its people and place into a prepared night
 * (utils/sessionRoster.ts), so the Session Runner shows them when that scene is played.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SessionLogEditor } from '../components/editors/SessionLogEditor';
import { ConfirmDialogProvider } from '../hooks/useConfirmDialog';
import { ToastProvider } from '../hooks/useToast';
import type { Campaign, SessionLog } from '../types/index';
import { createDefaultScene, createDefaultSession } from '../utils/entityUtils';
import { sceneRoster } from '../utils/sessionRoster';

afterEach(cleanup);

const quay = { ...createDefaultScene(), id: 'quay', title: 'On the quay', npcIds: ['bram'], locationId: 'harbour' };
const vault = { ...createDefaultScene(), id: 'vault', title: 'Under the vault', npcIds: ['corvin'], locationId: 'cellar' };
const campaign = {
  id: 'camp-1', title: 'The Salt Debt', setting: 'A wet city', npcs: [], locations: [], factions: [], items: [], articles: [],
  adventures: [{ id: 'adv', title: 'The Salt Debt', level: 3, hook: '', theme: '', scenes: [quay, vault] }],
  sessionLogs: [], playerCharacters: [], plots: [], notes: [], secrets: [],
} as unknown as Campaign;

function tickVault(over: Partial<SessionLog>) {
  const log = { ...createDefaultSession(), id: 'log-1', title: 'Session 4', adventureId: 'adv', plannedSceneIds: ['quay'], ...over } as SessionLog;
  const onUpdate = vi.fn();
  render(
    <ConfirmDialogProvider>
      <ToastProvider>
        <SessionLogEditor log={log} campaign={campaign} onUpdate={onUpdate} onDelete={vi.fn()} isMockMode />
      </ToastProvider>
    </ConfirmDialogProvider>,
  );
  fireEvent.click(screen.getByLabelText(/Under the vault/));
  const [, patch] = onUpdate.mock.calls[0] as [string, Partial<SessionLog>];
  return { patch, saved: { ...log, ...patch } };
}

describe('ticking a scene on in a session log', () => {
  it('brings that scene\'s people and place into a prepared night', () => {
    const { saved } = tickVault({ plannedNpcIds: ['bram'], plannedLocationIds: ['harbour'] });
    expect(saved.plannedSceneIds).toEqual(['quay', 'vault']);
    expect(sceneRoster(saved, vault)).toEqual({ npcIds: ['corvin'], locationId: 'cellar' });
  });

  it('saves only the scene list for a night without planned people', () => {
    expect(tickVault({}).patch).toEqual({ plannedSceneIds: ['quay', 'vault'] });
  });
});
