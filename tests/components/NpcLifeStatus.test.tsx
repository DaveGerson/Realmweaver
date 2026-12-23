// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Campaign, NPC } from '../../types/index';
import { ConfirmDialogProvider } from '../../hooks/useConfirmDialog';
import { NpcDashboard } from '../../components/dashboards/NpcDashboard';
import { NpcEditor } from '../../components/editors/NpcEditor';

afterEach(cleanup);

const npc = {
  id: 'npc-ilsa',
  name: 'Ilsa Marren',
  description: 'Harbourmistress.',
  traits: '',
  motivations: '',
  secrets: '',
  backstory: '',
  stats: '',
  exampleQuote: '',
  knowsPlayerHistory: [],
  relationships: [],
  history: [],
  mentionedEntityIds: [],
} as unknown as NPC;

const campaign = {
  id: 'campaign-one',
  title: 'Grey Coast',
  npcs: [npc],
  locations: [],
  factions: [],
  items: [],
  adventures: [],
  articles: [],
  sessionLogs: [],
  playerCharacters: [],
  plots: [],
  notes: [],
  secrets: [],
} as unknown as Campaign;

describe('NPC document life-status labels', () => {
  it('updates the dashboard badge from the loaded record without losing the selected card', () => {
    const onSelectNpc = vi.fn();
    const props = {
      npcs: [npc],
      onNpcCreated: vi.fn(),
      onSelectNpc,
      isMockMode: true,
    };
    const { rerender } = render(<NpcDashboard {...props} />);

    expect(screen.queryByText('Recorded dead')).toBeNull();
    const card = screen.getByRole('button', { name: /Ilsa Marren/ });

    rerender(<NpcDashboard {...props} npcs={[{ ...npc, lifeStatus: 'dead' }]} />);
    expect(screen.getByText('Recorded dead')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Ilsa Marren/ })).toBe(card);

    rerender(<NpcDashboard {...props} npcs={[{ ...npc, lifeStatus: 'alive' }]} />);
    expect(screen.queryByText('Recorded dead')).toBeNull();
    expect(screen.getByText('Recorded alive')).toBeTruthy();
    fireEvent.click(card);
    expect(onSelectNpc).toHaveBeenCalledWith(npc.id);

    rerender(<NpcDashboard {...props} />);
    expect(screen.queryByText('Recorded alive')).toBeNull();
    rerender(<NpcDashboard {...props} npcs={[{ ...npc, lifeStatus: 'unknown' } as unknown as NPC]} />);
    expect(screen.queryByText('Recorded dead')).toBeNull();
    expect(screen.queryByText('Recorded alive')).toBeNull();
    // Undead is a tracked life (Stage 3), missing the engine's own; anything else reads as absent.
    rerender(<NpcDashboard {...props} npcs={[{ ...npc, lifeStatus: 'undead' }]} />);
    expect(screen.getByText('Recorded undead')).toBeTruthy();
    rerender(<NpcDashboard {...props} npcs={[{ ...npc, lifeStatus: 'missing' }]} />);
    expect(screen.getByText('Recorded missing')).toBeTruthy();
    rerender(<NpcDashboard {...props} npcs={[{ ...npc, lifeStatus: 'zombie' } as unknown as NPC]} />);
    expect(screen.queryByText(/^Recorded /)).toBeNull();
  });

  it('reflects recorded status while preserving an unsaved editor draft', () => {
    const renderEditor = (currentNpc: NPC) => (
      <ConfirmDialogProvider>
        <NpcEditor
          npc={currentNpc}
          factions={[]}
          campaign={campaign}
          onUpdate={vi.fn()}
          onDelete={vi.fn()}
          isMockMode
        />
      </ConfirmDialogProvider>
    );
    const { rerender } = render(renderEditor(npc));
    const description = screen.getByLabelText('Description') as HTMLTextAreaElement;
    fireEvent.change(description, { target: { value: 'An unsaved draft.' } });

    rerender(renderEditor({ ...npc, lifeStatus: 'dead' }));
    expect(screen.getByText('Recorded dead')).toBeTruthy();
    expect((screen.getByLabelText('Description') as HTMLTextAreaElement).value).toBe('An unsaved draft.');

    rerender(renderEditor({ ...npc, lifeStatus: 'alive' }));
    expect(screen.queryByText('Recorded dead')).toBeNull();
    expect(screen.getByText('Recorded alive')).toBeTruthy();
    expect((screen.getByLabelText('Description') as HTMLTextAreaElement).value).toBe('An unsaved draft.');

    rerender(renderEditor(npc));
    expect(screen.queryByText('Recorded alive')).toBeNull();
    rerender(renderEditor({ ...npc, lifeStatus: 'undead' }));
    expect(screen.getByText('Recorded undead')).toBeTruthy();
    expect((screen.getByLabelText('Description') as HTMLTextAreaElement).value).toBe('An unsaved draft.');
    rerender(renderEditor({ ...npc, lifeStatus: 'unknown' } as unknown as NPC));
    expect(screen.queryByText('Recorded dead')).toBeNull();
    expect(screen.queryByText('Recorded alive')).toBeNull();
  });
});
