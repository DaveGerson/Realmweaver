// @vitest-environment jsdom
/**
 * Each template has one action named "Use this template: <title>". Its accessible description
 * includes the line under the title, the playstyle (drawn only as the
 * cover's chip, which is hidden from assistive tech) and the description, each once, with a pause
 * between them.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('../../data/templates/index', () => ({
  getAllTemplateMeta: () => [
    {
      id: 'sunken-stair',
      title: 'The Sunken Stair',
      subtitle: 'Classic Delve',
      description: 'A flooded stair under the old mill.',
      theme: 'Exploration',
      playstyle: 'Combat & Exploration',
      entityCounts: { npcs: 2, locations: 1, factions: 0, adventures: 1, scenes: 0, plots: 0 },
      fileName: 'sunken-stair.json',
    },
  ],
  loadTemplateData: async () => ({}),
}));

import { CampaignCreator } from '../../components/views/CampaignCreator';
import { TEST_TIMEOUT } from '../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

afterEach(cleanup);

describe('CampaignCreator template cards', () => {
  it('a screen reader hears the line under the title, the playstyle and the description, once each', () => {
    render(<CampaignCreator onCreateCampaign={() => {}} />);
    const phrases = ['Classic Delve', 'Combat & Exploration', 'A flooded stair under the old mill.'];
    const heard = (description: string) =>
      phrases.every((phrase) => description.split(phrase).length === 2) &&
      // A pause between the line under the title and the playstyle: they never run together.
      /Classic Delve\p{P}\s*Combat & Exploration/u.test(description);
    const card = screen.getByRole('button', { name: 'Use this template: The Sunken Stair', description: heard });
    // The chip on the cover is still the only place the playstyle is drawn, and it stays hidden.
    expect(card.closest('li')?.querySelector('[aria-hidden="true"]')?.textContent).toBe('Combat & Exploration');
  });
});
