// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SceneSmartLinkBar } from '@/components/common/SceneSmartLinkBar';
import type { EntityCandidate } from '@/services/linking/matchingEngine';

afterEach(cleanup);

describe('SceneSmartLinkBar UI', () => {
  it('labels each chip with its link action, disambiguates shared names, and links only the clicked entity', () => {
    const onAddNpc = vi.fn();
    const onSetLocation = vi.fn();
    const allNpcs: EntityCandidate[] = [
      { id: 'npc-rena', name: 'Rena', type: 'npc' },
      { id: 'npc-m1', name: 'Marcus', type: 'npc' },
      { id: 'npc-m2', name: 'Marcus', type: 'npc' },
    ];
    const allLocations: EntityCandidate[] = [
      { id: 'loc-quay', name: 'Old Quay', type: 'location' },
    ];

    render(
      <SceneSmartLinkBar
        readAloudText="Rena meets Marcus at Old Quay."
        gmNotes=""
        currentNpcIds={[]}
        currentLocationId={null}
        allNpcs={allNpcs}
        allLocations={allLocations}
        onAddNpc={onAddNpc}
        onSetLocation={onSetLocation}
      />,
    );

    const renaBtn = screen.getByRole('button', { name: 'Add NPC: Rena' });
    const marcus1Btn = screen.getByRole('button', { name: /Add NPC: Marcus #1 \(ambiguous/ });
    const marcus2Btn = screen.getByRole('button', { name: /Add NPC: Marcus #2 \(ambiguous/ });
    const quayBtn = screen.getByRole('button', { name: 'Set location: Old Quay' });

    expect(screen.getByText(/Shared names need a manual pick/i)).toBeTruthy();

    fireEvent.click(renaBtn);
    expect(onAddNpc).toHaveBeenCalledWith('npc-rena');

    fireEvent.click(marcus2Btn);
    expect(onAddNpc).toHaveBeenCalledWith('npc-m2');
    expect(onAddNpc).not.toHaveBeenCalledWith('npc-m1');

    fireEvent.click(quayBtn);
    expect(onSetLocation).toHaveBeenCalledWith('loc-quay');
    expect(marcus1Btn).toBeTruthy();
  });

  it('renders nothing when all mentioned entities are already linked', () => {
    const { container } = render(
      <SceneSmartLinkBar
        readAloudText="Rena stands at Old Quay."
        gmNotes=""
        currentNpcIds={['npc-rena']}
        currentLocationId="loc-quay"
        allNpcs={[{ id: 'npc-rena', name: 'Rena', type: 'npc' }]}
        allLocations={[{ id: 'loc-quay', name: 'Old Quay', type: 'location' }]}
        onAddNpc={vi.fn()}
        onSetLocation={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('keeps a shared name’s number after the other one is linked', () => {
    const bar = (currentNpcIds: string[], currentLocationId: string | null) => (
      <SceneSmartLinkBar
        readAloudText="Marcus walks from Stoneford."
        gmNotes=""
        currentNpcIds={currentNpcIds}
        currentLocationId={currentLocationId}
        allNpcs={['m1', 'm2'].map(id => ({ id, name: 'Marcus', type: 'npc' }))}
        allLocations={['f1', 'f2'].map(id => ({ id, name: 'Stoneford', type: 'location' }))}
        onAddNpc={vi.fn()}
        onSetLocation={vi.fn()}
      />
    );
    const { rerender } = render(bar([], null));
    expect(screen.getByRole('button', { name: /Add NPC: Marcus #1/ })).toBeTruthy();
    rerender(bar(['m1'], 'f1'));
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Add NPC: Marcus #2/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Set location: Stoneford #2/ })).toBeTruthy();
  });
});
