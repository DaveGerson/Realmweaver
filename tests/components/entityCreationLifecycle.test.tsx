// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QuickGeneratorForm } from '../../components/generators/QuickGeneratorForm';
import { EntityChatGenerator } from '../../components/generators/EntityChatGenerator';
import { EntityCreationPanel } from '../../components/common/EntityCreationPanel';
import { DashboardCreationWorkspaceContext } from '../../components/common/DashboardCreationWorkspace';

const { chatWithRealmWeaver } = vi.hoisted(() => ({ chatWithRealmWeaver: vi.fn() }));
vi.mock('../../services/aiService', () => ({ chatWithRealmWeaver }));

afterEach(() => {
  cleanup();
  chatWithRealmWeaver.mockReset();
});

const workspace = (reportBusy: (busy: boolean) => void) => ({
  openWorkspace: vi.fn(),
  reportBusy,
  isBusy: false,
});

const quickForm = (props: Partial<React.ComponentProps<typeof QuickGeneratorForm<{ name: string }>>> = {}) => (
  <QuickGeneratorForm<{ name: string }>
    entityType="npc"
    title="NPC Generator"
    description="Describe an NPC."
    generateLabel="Generate NPC"
    entityNoun="NPC"
    logTag="NpcGenerator"
    placeholder="A harbourmaster"
    promptChips={[]}
    isMockMode
    embedded
    generate={vi.fn().mockResolvedValue({ name: 'Mira Venn' })}
    onGenerated={vi.fn()}
    chatInitialData={{ name: 'New NPC' }}
    renderChatPreview={data => <p>{data.name}</p>}
    onChatEntityCreated={vi.fn()}
    {...props}
  />
);

describe('entity creation lifecycle', () => {
  it('quick generation saves on success and identifies that outcome before submission', async () => {
    const onGenerated = vi.fn();
    const reportBusy = vi.fn();
    render(
      <DashboardCreationWorkspaceContext.Provider value={workspace(reportBusy)}>
        <EntityCreationPanel entityLabel="NPC" chatPanel={<p>Chat draft placeholder</p>} defaultMode="form"
          formPanel={quickForm({ onGenerated, generate: vi.fn().mockResolvedValue({ name: 'Mira Venn' }) })} />
      </DashboardCreationWorkspaceContext.Provider>,
    );

    expect(screen.getByText(/creates and saves this npc as soon as it finishes/i)).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Your idea' }), { target: { value: 'A harbourmaster' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate NPC' }));

    await waitFor(() => expect(onGenerated).toHaveBeenCalledWith({ name: 'Mira Venn' }));
    expect(reportBusy).toHaveBeenNthCalledWith(1, true);
    expect(reportBusy).toHaveBeenLastCalledWith(false);
  });

  it('cancelled quick generation cannot save a late result', async () => {
    let resolveGeneration!: (value: { name: string }) => void;
    let signal: AbortSignal | undefined;
    const generate = vi.fn((_prompt: string, requestSignal: AbortSignal) => {
      signal = requestSignal;
      return new Promise<{ name: string }>(resolve => { resolveGeneration = resolve; });
    });
    const onGenerated = vi.fn();
    const reportBusy = vi.fn();
    render(
      <DashboardCreationWorkspaceContext.Provider value={workspace(reportBusy)}>
        <EntityCreationPanel entityLabel="NPC" chatPanel={<p>Chat draft placeholder</p>} defaultMode="form"
          formPanel={quickForm({ generate, onGenerated })} />
      </DashboardCreationWorkspaceContext.Provider>,
    );

    fireEvent.change(screen.getByRole('textbox', { name: 'Your idea' }), { target: { value: 'A harbourmaster' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate NPC' }));
    await waitFor(() => expect(generate).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel NPC generation' }));
    expect(signal?.aborted).toBe(true);
    expect(reportBusy).toHaveBeenLastCalledWith(false);

    await act(async () => {
      resolveGeneration({ name: 'Late NPC' });
      await Promise.resolve();
    });
    expect(onGenerated).not.toHaveBeenCalled();
  });

  it('chat changes only the unsaved draft until the explicit Create action', async () => {
    const onEntityCreated = vi.fn();
    const reportBusy = vi.fn();
    chatWithRealmWeaver.mockImplementation(async (_history, drafts) => ({
      message: 'A harbourmaster with a secret.',
      suggestions: [],
      draftEntities: [{ id: drafts[0].id, type: 'npc', status: 'draft', data: { name: 'Mira Venn' } }],
    }));

    render(
      <DashboardCreationWorkspaceContext.Provider value={workspace(reportBusy)}>
        <EntityChatGenerator
          entityType="npc"
          onEntityCreated={onEntityCreated}
          renderPreview={data => <p>{data.name}</p>}
          initialData={{ name: 'New NPC' }}
          isMockMode
        />
      </DashboardCreationWorkspaceContext.Provider>,
    );

    const message = await screen.findByRole('textbox', { name: 'Message' });
    fireEvent.change(message, { target: { value: 'Create a harbourmaster' } });
    fireEvent.keyDown(message, { key: 'Enter' });
    await screen.findByText('A harbourmaster with a secret.');

    expect(screen.getByText('Draft — not saved')).toBeTruthy();
    expect(screen.getByText('Mira Venn')).toBeTruthy();
    expect(onEntityCreated).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Create NPC' }));
    expect(onEntityCreated).toHaveBeenCalledWith(expect.objectContaining({ name: 'Mira Venn' }));
    expect(reportBusy).toHaveBeenLastCalledWith(false);
  });
});
