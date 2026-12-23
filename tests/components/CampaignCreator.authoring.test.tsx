// @vitest-environment jsdom
/**
 * CampaignCreator authoring ergonomics:
 * - DM Style radio cards follow WAI-ARIA radiogroup keyboard behavior (roving tabIndex + arrow keys).
 * - A template picked on the Welcome screen opens the filled form, also under React.StrictMode (`npm start`).
 * - Skipping to "Start From Scratch" while a slow template load is in flight ignores the late template data.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TEST_TIMEOUT } from '@/tests/helpers/waits';

const templateLoad = vi.hoisted(() => ({
  loader: vi.fn<(id: string) => Promise<Record<string, unknown>>>(),
}));

vi.mock('@/data/templates/index', () => ({
  getAllTemplateMeta: () => [
    {
      id: 'slow-template',
      title: 'The Flooded Spire',
      subtitle: 'Coastal Delve',
      description: 'A tower sinking beneath the bay.',
      theme: 'Exploration',
      playstyle: 'Exploration',
      entityCounts: { npcs: 2, locations: 1, factions: 0, adventures: 1, scenes: 2, plots: 0 },
      fileName: 'slow-template.json',
    },
  ],
  loadTemplateData: (id: string) => templateLoad.loader(id),
}));

import { CampaignCreator } from '@/components/views/CampaignCreator';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

afterEach(() => {
  cleanup();
  templateLoad.loader.mockReset();
});

describe('CampaignCreator keyboard and async authoring flow', () => {
  it('supports arrow-key navigation with roving tabIndex across the DM Style radiogroup', () => {
    const onCreateCampaign = vi.fn();
    render(<CampaignCreator onCreateCampaign={onCreateCampaign} />);
    fireEvent.click(screen.getByRole('button', { name: /start from scratch/i }));

    const guided = screen.getByRole('radio', { name: /i'm new to dming/i });
    const standard = screen.getByRole('radio', { name: /i keep it simple/i });
    const power = screen.getByRole('radio', { name: /give me everything/i });

    expect(standard.tabIndex).toBe(0);
    expect(guided.tabIndex).toBe(-1);
    expect(power.tabIndex).toBe(-1);

    standard.focus();
    fireEvent.keyDown(standard, { key: 'ArrowRight' });
    expect(power.getAttribute('aria-checked')).toBe('true');
    expect(power.tabIndex).toBe(0);
    expect(document.activeElement).toBe(power);

    // Wraps from the last card back to the first.
    fireEvent.keyDown(power, { key: 'ArrowRight' });
    expect(guided.getAttribute('aria-checked')).toBe('true');
    expect(guided.tabIndex).toBe(0);
    expect(document.activeElement).toBe(guided);

    // ArrowLeft wraps back to the last card.
    fireEvent.keyDown(guided, { key: 'ArrowLeft' });
    expect(power.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(power);

    fireEvent.change(screen.getByPlaceholderText('The Sundered Crown'), { target: { value: 'Iron Coast' } });
    fireEvent.click(screen.getByRole('button', { name: /weave campaign/i }));
    expect(onCreateCampaign).toHaveBeenCalledWith('Iron Coast', '', 'official', expect.any(String), 'power');
  });

  it('ignores a slow template load if the GM switches to Start From Scratch before it resolves', async () => {
    let resolveTemplate!: (data: Record<string, unknown>) => void;
    templateLoad.loader.mockImplementation(() => new Promise((resolve) => {
      resolveTemplate = resolve;
    }));
    const onTemplateSelected = vi.fn();
    const onCreateCampaign = vi.fn();

    render(
      <CampaignCreator
        onCreateCampaign={onCreateCampaign}
        onTemplateSelected={onTemplateSelected}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /use this template: the flooded spire/i }));
    fireEvent.click(screen.getByRole('button', { name: /start from scratch/i }));

    const titleInput = screen.getByPlaceholderText('The Sundered Crown') as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: 'My Fresh World' } });

    await act(async () => {
      resolveTemplate({
        title: 'The Flooded Spire',
        setting: 'Stale template prose',
        settingType: 'custom',
        npcs: [{ id: 'stale-npc', name: 'Stale' }],
      });
    });

    expect(titleInput.value).toBe('My Fresh World');
    expect(onTemplateSelected).toHaveBeenLastCalledWith(null);
    fireEvent.click(screen.getByRole('button', { name: /weave campaign/i }));
    expect(onCreateCampaign).toHaveBeenCalledWith('My Fresh World', '', 'official', expect.any(String), 'standard');
  });

  it('opens the form filled from a template picked before the creator mounted, under StrictMode', async () => {
    templateLoad.loader.mockResolvedValue({ title: 'The Flooded Spire', setting: 'A drowned bay.', settingType: 'custom' });
    const onTemplateSelected = vi.fn();

    render(
      <React.StrictMode>
        <CampaignCreator
          onCreateCampaign={vi.fn()}
          onTemplateSelected={onTemplateSelected}
          initialTemplateId="slow-template"
        />
      </React.StrictMode>,
    );

    const titleInput = await screen.findByPlaceholderText('The Sundered Crown') as HTMLInputElement;
    expect(titleInput.value).toBe('The Flooded Spire');
    expect(onTemplateSelected).toHaveBeenCalledTimes(1);
    expect(onTemplateSelected).toHaveBeenCalledWith(expect.objectContaining({ setting: 'A drowned bay.' }));
  });

  it('hands nothing to the app when the creator closes while a template is still loading', async () => {
    let resolveTemplate!: (data: Record<string, unknown>) => void;
    templateLoad.loader.mockImplementation(() => new Promise((resolve) => { resolveTemplate = resolve; }));
    const onTemplateSelected = vi.fn();
    const { unmount } = render(
      <CampaignCreator onCreateCampaign={vi.fn()} onTemplateSelected={onTemplateSelected} initialTemplateId="slow-template" />,
    );
    unmount();
    await act(async () => resolveTemplate({ title: 'The Flooded Spire' }));
    expect(onTemplateSelected).not.toHaveBeenCalled();
  });
});
