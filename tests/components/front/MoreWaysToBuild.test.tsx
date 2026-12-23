// @vitest-environment jsdom
/**
 * "More ways to build" (`MoreWaysToBuild`, the title’s fold beside the Build button):
 * the starter templates, Import and Quick prep and play; Escape closes it and gives focus back to
 * its summary; with no other way to build it is not there at all. A template's playstyle is said
 * once, in the card's words: its small cover has no room for a chip.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const templates = vi.hoisted(() => ({
  list: [
    {
      id: 'one-shot',
      title: 'The Festival of Shadows',
      subtitle: 'One-Shot Adventure',
      description: 'A harvest festival turns sinister.',
      theme: 'Folk Horror',
      playstyle: 'One-Shot',
      entityCounts: { npcs: 3, locations: 2, factions: 0, adventures: 1, scenes: 5, plots: 0 },
      fileName: 'one-shot.json',
    },
  ] as unknown[],
}));
vi.mock('../../../data/templates/index', () => ({ getAllTemplateMeta: () => templates.list }));

import { MoreWaysToBuild } from '../../../components/views/front/MoreWaysToBuild';

const FESTIVAL = templates.list[0];

afterEach(() => {
  cleanup();
  templates.list = [FESTIVAL];
});

describe('MoreWaysToBuild', () => {
  it('Escape closes the fold and gives focus back to its summary', () => {
    render(<MoreWaysToBuild onStart={() => {}} onStartLazy={() => {}} />);
    const summary = screen.getByRole('button', { name: 'More ways to build' });
    fireEvent.click(summary);
    expect(summary.getAttribute('aria-expanded')).toBe('true');
    const quick = screen.getByRole('button', { name: 'Quick prep and play' });
    quick.focus();

    fireEvent.keyDown(quick, { key: 'Escape' });
    expect(summary.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(summary);
    // Any other key leaves it as it is.
    fireEvent.click(summary);
    fireEvent.keyDown(summary, { key: 'Enter' });
    expect(summary.getAttribute('aria-expanded')).toBe('true');
  });

  it('a template opens the creator on it, or the Build door when no template path is wired', () => {
    const onStart = vi.fn();
    const onStartFromTemplate = vi.fn();
    const { rerender } = render(<MoreWaysToBuild onStart={onStart} onStartFromTemplate={onStartFromTemplate} />);
    fireEvent.click(screen.getByRole('button', { name: 'More ways to build' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start from template: The Festival of Shadows' }));
    expect(onStartFromTemplate).toHaveBeenCalledWith('one-shot');
    expect(onStart).not.toHaveBeenCalled();

    rerender(<MoreWaysToBuild onStart={onStart} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start from template: The Festival of Shadows' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("says a template's playstyle once, in the card's words, and its small cover draws no chip", () => {
    render(<MoreWaysToBuild onStart={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'More ways to build' }));
    // Both phrases, with a pause between them (the two would otherwise run together as one).
    const card = screen.getByRole('button', {
      name: 'Start from template: The Festival of Shadows',
      description: /^One-Shot Adventure\p{P}\s*One-Shot$/u,
    });

    const playstyle = within(card).getAllByText('One-Shot');
    expect(playstyle).toHaveLength(1);
    expect(playstyle[0].closest('[aria-hidden="true"]')).toBeNull();
    const cover = card.querySelector('[aria-hidden="true"]');
    expect(cover).not.toBeNull();
    expect(cover!.textContent).toBe('');
  });

  it('Import hands over the chosen file, and the picker is cleared for the next one', () => {
    const onImportCampaign = vi.fn();
    render(<MoreWaysToBuild onStart={() => {}} onImportCampaign={onImportCampaign} />);
    fireEvent.click(screen.getByRole('button', { name: 'More ways to build' }));
    expect(screen.getByRole('button', { name: 'Import campaign' })).toBeTruthy();
    const picker = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(['{}'], 'campaign.json', { type: 'application/json' });
    fireEvent.change(picker, { target: { files: [file] } });
    expect(onImportCampaign).toHaveBeenCalledWith(file);
    expect(picker.value).toBe('');
    fireEvent.change(picker, { target: { files: [] } });
    expect(onImportCampaign).toHaveBeenCalledTimes(1);
  });

  it('is not there when there is no other way to build', () => {
    templates.list = [];
    const { container, rerender } = render(<MoreWaysToBuild onStart={() => {}} />);
    expect(container.innerHTML).toBe('');
    rerender(<MoreWaysToBuild onStart={() => {}} onStartLazy={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'More ways to build' }));
    expect(screen.getByRole('button', { name: 'Quick prep and play' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Start from template/ })).toBeNull();
  });
});
