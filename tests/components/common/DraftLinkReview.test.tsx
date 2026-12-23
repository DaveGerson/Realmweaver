// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DraftLinkReview, reviewDraftLinks } from '@/components/common/DraftLinkReview';
import type { Campaign } from '@/types';

afterEach(cleanup);

describe('DraftLinkReview', () => {
  it('toggles individual links and bulk-toggles only available choices', () => {
    const onChoice = vi.fn();
    const choices = [
      { key: 'k1', label: 'Rena belongs to Iron Circle', checked: false, available: true },
      { key: 'k2', label: 'Old Quay is controlled by Iron Circle', checked: true, available: true },
      { key: 'k3', label: 'Vex belongs to a record outside your selection', checked: false, available: false },
    ];

    const { rerender } = render(
      <DraftLinkReview choices={choices} warnings={[]} onChoice={onChoice} />,
    );

    const k1Box = screen.getByRole('checkbox', { name: /Rena belongs to Iron Circle/ });
    const k3Box = screen.getByRole('checkbox', { name: /Vex belongs to/ });
    expect(k3Box).toHaveProperty('disabled', true);

    fireEvent.click(k1Box);
    expect(onChoice).toHaveBeenCalledWith('k1', true);

    // Select all only calls onChoice for available unchecked rows (not k2 already checked, not k3 unavailable).
    onChoice.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /Select all/i }));
    expect(onChoice).toHaveBeenCalledTimes(1);
    expect(onChoice).toHaveBeenCalledWith('k1', true);

    // When all available rows are checked, Clear all unchecks only available rows.
    onChoice.mockClear();
    rerender(
      <DraftLinkReview
        choices={choices.map(c => (c.available ? { ...c, checked: true } : c))}
        warnings={[]}
        onChoice={onChoice}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Clear all/i }));
    expect(onChoice).toHaveBeenCalledTimes(2);
    expect(onChoice).toHaveBeenCalledWith('k1', false);
    expect(onChoice).toHaveBeenCalledWith('k2', false);
  });

  it('deduplicates warnings and preserves approved links through reviewDraftLinks', () => {
    const campaign = {
      npcs: [],
      locations: [],
      factions: [{ id: 'fac-1', name: 'Iron Circle' }],
      playerCharacters: [],
    } as unknown as Campaign;

    const drafts = {
      npcs: [{ id: 'npc-1', name: 'Rena', factionId: 'fac-1', relationships: [] }],
      locations: [],
      factions: [],
      items: [],
    } as unknown as Parameters<typeof reviewDraftLinks>[0];

    const kept = reviewDraftLinks(drafts, campaign, () => true);
    expect(kept.data.npcs[0].factionId).toBe('fac-1');

    const dropped = reviewDraftLinks(drafts, campaign, () => false);
    expect(dropped.data.npcs[0].factionId).toBeUndefined();

    render(
      <DraftLinkReview
        choices={kept.choices}
        warnings={['Missing target A', 'Missing target A', 'Missing target B']}
        onChoice={vi.fn()}
      />,
    );
    expect(screen.getAllByText('Missing target A')).toHaveLength(1);
    expect(screen.getByText('Missing target B')).toBeTruthy();
  });
});
