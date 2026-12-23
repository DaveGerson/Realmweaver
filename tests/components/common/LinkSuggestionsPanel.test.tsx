// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LinkSuggestionsPanel } from '@/components/common/LinkSuggestionsPanel';
import type { EntityCandidate } from '@/services/linking/matchingEngine';

afterEach(cleanup);

describe('LinkSuggestionsPanel UI', () => {
  it('flags ambiguous shared names clearly, disambiguates them, and fires accept/dismiss per entity', () => {
    const onAccept = vi.fn();
    const onDismiss = vi.fn();
    const candidates: EntityCandidate[] = [
      { id: 'npc-rena', name: 'Rena', type: 'npc' },
      { id: 'npc-m1', name: 'Marcus', type: 'npc' },
      { id: 'npc-m2', name: 'Marcus', type: 'npc' },
      { id: 'loc-quay', name: 'Old Quay', type: 'location' },
    ];

    render(
      <LinkSuggestionsPanel
        textFields={['Rena waits for Marcus at Old Quay.']}
        allCandidates={candidates}
        onAccept={onAccept}
        onDismiss={onDismiss}
      />,
    );

    const toggle = screen.getByRole('button', { name: /Link Suggestions/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBeNull();
    expect(screen.getByText(/Check shared names/i)).toBeTruthy();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const bodyId = toggle.getAttribute('aria-controls');
    expect(bodyId).toBeTruthy();
    expect(document.getElementById(bodyId!)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Add NPC: Rena' }));
    expect(onAccept).toHaveBeenCalledWith('npc-rena', 'Add NPC');

    fireEvent.click(screen.getByRole('button', { name: /Add NPC: Marcus #2 \(2 entities share this name\)/ }));
    expect(onAccept).toHaveBeenCalledWith('npc-m2', 'Add NPC');

    fireEvent.click(screen.getByRole('button', { name: /Dismiss suggestion: Marcus #1 \(2 entities share this name\)/ }));
    expect(onDismiss).toHaveBeenCalledWith('npc-m1');
  });

  it('assigns distinct aria-controls IDs when two panels are mounted together', () => {
    const candidates: EntityCandidate[] = [{ id: 'npc-rena', name: 'Rena', type: 'npc' }];
    render(
      <>
        <LinkSuggestionsPanel textFields={['Rena arrives.']} allCandidates={candidates} onAccept={vi.fn()} />
        <LinkSuggestionsPanel textFields={['Rena leaves.']} allCandidates={candidates} onAccept={vi.fn()} />
      </>,
    );

    const toggles = screen.getAllByRole('button', { name: /Link Suggestions/i });
    fireEvent.click(toggles[0]);
    fireEvent.click(toggles[1]);

    const firstId = toggles[0].getAttribute('aria-controls');
    const secondId = toggles[1].getAttribute('aria-controls');
    expect(firstId).toBeTruthy();
    expect(secondId).toBeTruthy();
    expect(firstId).not.toBe(secondId);
  });

  it('keeps each shared name’s number after another with that name is added or dismissed', () => {
    const candidates: EntityCandidate[] = ['m1', 'm2', 'm3'].map(id => ({ id, name: 'Marcus', type: 'npc' }));
    const panel = (props: Partial<React.ComponentProps<typeof LinkSuggestionsPanel>>) => (
      <LinkSuggestionsPanel textFields={['Marcus waits.']} allCandidates={candidates} onAccept={onAccept} {...props} />
    );
    const onAccept = vi.fn();
    const { rerender } = render(panel({}));
    fireEvent.click(screen.getByRole('button', { name: /Link Suggestions/i }));

    rerender(panel({ linkedNpcIds: ['m1'] }));
    expect(screen.queryByRole('button', { name: /Add NPC: Marcus #1/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Add NPC: Marcus #3/ }));
    expect(onAccept).toHaveBeenCalledWith('m3', 'Add NPC');

    // One left: it is still the third Marcus, not a bare name.
    rerender(panel({ linkedNpcIds: ['m1'], dismissedIds: new Set(['m2']) }));
    expect(screen.getByRole('button', { name: /Add NPC: Marcus #3/ })).toBeTruthy();
  });
});
