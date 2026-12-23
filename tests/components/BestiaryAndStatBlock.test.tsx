// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '@/hooks/useToast';
import { ConfirmDialogProvider } from '@/hooks/useConfirmDialog';
import { StatBlockEditor } from '@/components/editors/StatBlockEditor';
import { NpcDashboard } from '@/components/dashboards/NpcDashboard';
import { combatantDataFromNpc } from '@/utils/plannedFight';
import { NpcEditor } from '@/components/editors/NpcEditor';
import { createDefaultNpc } from '@/utils/entityUtils';
import { STAT_BLOCK_FORMAT } from '@/utils/statBlock5e/readStatBlock';
import { setLayoutViewport, restoreViewport } from '@/tests/helpers/layoutViewport';
import type { Campaign, NPC } from '@/types/index';

afterEach(() => {
  restoreViewport();
  cleanup();
});

function wrap(node: React.ReactElement) {
  return (
    <ToastProvider>
      <ConfirmDialogProvider>{node}</ConfirmDialogProvider>
    </ToastProvider>
  );
}

const sampleCampaign = {
  id: 'doc-1',
  title: 'Test World',
  npcs: [],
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

function makeNpc(overrides: Partial<NPC> = {}): NPC {
  return {
    ...createDefaultNpc(),
    id: 'npc-1',
    name: 'Ash Hound',
    ...overrides,
  };
}

describe('Bestiary & StatBlock5e core upgrades', () => {
  it('creates a blank 5.5e stat block and upgrades legacy blobs in StatBlockEditor', () => {
    const onUpdate = vi.fn();
    const { rerender } = render(
      wrap(<StatBlockEditor npc={makeNpc()} campaign={sampleCampaign} onUpdate={onUpdate} />),
    );

    fireEvent.click(screen.getByRole('button', { name: /create blank 5\.5e stat block/i }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    const created = onUpdate.mock.calls[0][1].statBlock;
    expect(created.format).toBe(STAT_BLOCK_FORMAT);
    expect(created.name).toBe('Ash Hound');

    const legacyNpc = makeNpc({
      id: 'npc-legacy',
      name: 'Salt Drake',
      statBlock: { ac: 15, hp: 52, cr: '3', creatureType: 'Dragon' } as unknown as NPC['statBlock'],
    });
    const onUpgrade = vi.fn();
    rerender(wrap(<StatBlockEditor npc={legacyNpc} campaign={sampleCampaign} onUpdate={onUpgrade} />));
    fireEvent.click(screen.getByRole('button', { name: /upgrade to editable 5\.5e stat block/i }));
    expect(onUpgrade).toHaveBeenCalledTimes(1);
    const upgraded = onUpgrade.mock.calls[0][1].statBlock;
    expect(upgraded.format).toBe(STAT_BLOCK_FORMAT);
    expect(upgraded.ac).toEqual({ value: 15 });
    expect(upgraded.hp).toEqual({ average: 52 });

    const onEditFeatures = vi.fn();
    rerender(
      wrap(
        <StatBlockEditor
          npc={makeNpc({ id: 'npc-upgraded', name: 'Salt Drake', statBlock: upgraded })}
          campaign={sampleCampaign}
          onUpdate={onEditFeatures}
        />,
      ),
    );
    fireEvent.change(screen.getByLabelText('Senses'), { target: { value: 'Darkvision 60 ft.' } });
    fireEvent.click(screen.getByRole('button', { name: /add action/i }));
    expect(screen.getByLabelText('Actions 1 name')).toBeTruthy();
  });

  it('derives structured HP, AC, CR, and npcId for the combat tracker', () => {
    const monster = makeNpc({
      id: 'npc-drake',
      name: 'Salt Drake',
      kind: 'creature',
      statBlock: {
        format: STAT_BLOCK_FORMAT,
        name: 'Salt Drake',
        cr: '3',
        ac: { value: 16 },
        hp: { average: 60 },
      },
    });
    expect(combatantDataFromNpc(monster)).toEqual({
      npcId: 'npc-drake',
      name: 'Salt Drake',
      type: 'monster',
      hp: 60,
      initiative: 0,
      ac: 16,
      cr: '3',
    });
  });

  it('shows Creature and combat stat pills on NpcDashboard and creates new creatures when Bestiary is active', () => {
    const created: Array<Omit<NPC, 'id'>> = [];
    const drake = makeNpc({
      id: 'npc-drake',
      name: 'Salt Drake',
      kind: 'creature',
      statBlock: {
        format: STAT_BLOCK_FORMAT,
        name: 'Salt Drake',
        cr: '3',
        ac: { value: 16 },
        hp: { average: 60 },
      },
    });
    render(
      wrap(
        <NpcDashboard
          npcs={[drake]}
          onNpcCreated={(data) => created.push(data)}
          onSelectNpc={vi.fn()}
          isMockMode={true}
          bestiaryOnly={true}
        />,
      ),
    );

    const heading = screen.getByRole('heading', { level: 3, name: 'Salt Drake' });
    expect(heading.textContent).toBe('Salt Drake');
    expect(screen.getByText('Creature')).toBeTruthy();
    expect(screen.getByText('CR 3')).toBeTruthy();
    expect(screen.getByText('AC 16')).toBeTruthy();
    expect(screen.getByText('HP 60')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /new creature/i }));
    expect(created).toHaveLength(1);
    expect(created[0].kind).toBe('creature');
    expect((created[0].statBlock as { format?: string }).format).toBe(STAT_BLOCK_FORMAT);
  });

  it('promotes a table-sync stat block to authored when edited in StatBlockEditor', () => {
    const onUpdate = vi.fn();
    const syncedBlock: NPC['statBlock'] = {
      format: STAT_BLOCK_FORMAT,
      name: 'Ilsa Marren',
      ac: { value: 14 },
      hp: { average: 32 },
      source: { kind: 'imported', ref: 'table-sync' },
    };
    const { unmount } = render(
      wrap(
        <StatBlockEditor
          npc={makeNpc({ id: 'npc-synced', name: 'Ilsa Marren', statBlock: syncedBlock })}
          campaign={sampleCampaign}
          onUpdate={onUpdate}
        />,
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: /add action/i }));
    unmount();
    expect(onUpdate).toHaveBeenCalled();
    const updated = onUpdate.mock.calls.at(-1)?.[1]?.statBlock;
    expect(updated?.source).toEqual({ kind: 'authored' });
  });
});
