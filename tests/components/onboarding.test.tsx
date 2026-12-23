// @vitest-environment jsdom
/**
 * L8 New-DM Onboarding — the title page's first run and way back,
 * and CampaignCreator seed-question scaffolding for the Custom World textarea.
 */

import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent, act, within } from '@testing-library/react';

const templateData = {
  title: 'The Sunken Vault',
  setting: 'A frontier village above imperial ruins.',
  npcs: [{ id: 'n1', name: 'Lich' }],
};

const loadTemplateData = vi.fn(async (_id: string) => templateData);

vi.mock('../../data/templates/index', () => ({
  getAllTemplateMeta: () => ([
    {
      id: 'dungeon-crawl',
      title: 'The Sunken Vault',
      subtitle: 'Classic Dungeon Crawl',
      description: 'Delve into imperial ruins.',
      theme: 'Dungeon',
      playstyle: 'Combat & Exploration',
      entityCounts: { npcs: 3, locations: 3, factions: 0, adventures: 1, scenes: 4, plots: 0 },
      fileName: 'dungeon-crawl.json',
    },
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
  ]),
  loadTemplateData: (id: string) => loadTemplateData(id),
}));

import { restoreViewport, setLayoutViewport } from '../helpers/layoutViewport';
import { WelcomeScreen } from '../../components/views/WelcomeScreen';
import {
  CampaignCreator,
  SEED_QUESTIONS,
  appendSeedQuestion,
} from '../../components/views/CampaignCreator';

afterEach(() => {
  cleanup();
  loadTemplateData.mockClear();
});

const flush = async () => {
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
};

describe('WelcomeScreen first run', () => {
  it('has a main landmark, the app\'s name and one clear campaign action', () => {
    const onStart = vi.fn();
    render(<WelcomeScreen onStart={onStart} />);
    expect(screen.getByRole('main')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'RealmWeaver' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Build and run a campaign' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('sits in the still tavern: decoration nobody reaches', () => {
    render(<WelcomeScreen onStart={() => {}} />);
    const room = document.querySelector('img[src="/art/tavern.webp"]')?.parentElement;
    expect(room?.getAttribute('aria-hidden')).toBe('true');
    expect(room?.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')).toHaveLength(0);
  });

  it('keeps templates, import and quick prep in one closed disclosure', () => {
    const onStartFromTemplate = vi.fn();
    const onStartLazy = vi.fn();
    render(<WelcomeScreen onStart={() => {}} onStartFromTemplate={onStartFromTemplate} onStartLazy={onStartLazy} onImportCampaign={() => {}} />);
    const more = screen.getByRole('button', { name: 'More ways to build' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    fireEvent.click(screen.getByRole('button', { name: /start from template: the festival of shadows/i }));
    expect(onStartFromTemplate).toHaveBeenCalledWith('one-shot');
    expect(screen.getByRole('button', { name: 'Import campaign' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quick prep and play' }));
    expect(onStartLazy).toHaveBeenCalledTimes(1);
  });

  it('shows the mock-mode note only in mock mode', () => {
    const { rerender } = render(<WelcomeScreen onStart={() => {}} isMockMode={false} />);
    expect(screen.queryByText(/mock mode is on/i)).toBeNull();
    rerender(<WelcomeScreen onStart={() => {}} isMockMode />);
    expect(screen.getByText(/mock mode is on/i)).toBeTruthy();
  });
});

describe('WelcomeScreen for a returning GM (a new browser session)', () => {
  const CAMPAIGN = 'The Long Night Under the Salt Marshes of Old Varrow, Where the Bells Still Ring';
  const backDoor = () => screen.getByRole('button', { name: `Back to “${CAMPAIGN}”` });
  const libraryDoor = () => screen.getByRole('button', { name: 'All Campaigns' });
  const precedes = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  afterEach(() => restoreViewport());

  it.each(['classic', 'illustrated'] as const)('%s: the open campaign leads by its whole name, then the library, then a new one', (layout) => {
    setLayoutViewport(layout);
    const onOpen = vi.fn();
    const onOpenLibrary = vi.fn();
    render(<WelcomeScreen onStart={() => {}} returning={{ back: { title: CAMPAIGN, onOpen }, onOpenLibrary }} />);
    expect(precedes(backDoor(), libraryDoor())).toBe(true);
    expect(precedes(libraryDoor(), screen.getByRole('button', { name: 'Start a new campaign' }))).toBe(true);
    fireEvent.click(backDoor());
    expect(onOpen).toHaveBeenCalledTimes(1);
    fireEvent.click(libraryDoor());
    expect(onOpenLibrary).toHaveBeenCalledTimes(1);
  });

  it('with no campaign open, the library is the one way back', () => {
    render(<WelcomeScreen onStart={() => {}} returning={{ onOpenLibrary: () => {} }} />);
    expect(screen.queryByRole('button', { name: /^Back to / })).toBeNull();
    expect(libraryDoor()).toBeTruthy();
  });

  it('keeps one gilded button', () => {
    render(<WelcomeScreen onStart={() => {}} returning={{ back: { title: CAMPAIGN, onOpen: () => {} }, onOpenLibrary: () => {} }} />);
    expect(screen.getAllByRole('button').filter((b) => /\bbg-gilded\b/.test(b.className))).toEqual([backDoor()]);
  });
});

describe('CampaignCreator initialTemplateId', () => {
  it('auto-loads the template picked on the Welcome screen and lands on the form', async () => {
    const onTemplateSelected = vi.fn();
    render(
      <CampaignCreator
        onCreateCampaign={() => {}}
        onTemplateSelected={onTemplateSelected}
        initialTemplateId="dungeon-crawl"
      />
    );
    await flush();
    expect(loadTemplateData).toHaveBeenCalledTimes(1);
    expect(loadTemplateData).toHaveBeenCalledWith('dungeon-crawl');
    expect(onTemplateSelected).toHaveBeenCalledWith(templateData);
    expect(screen.getByRole('heading', { name: 'Create Your Campaign' })).toBeTruthy();
    expect((screen.getByPlaceholderText('The Sundered Crown') as HTMLInputElement).value).toBe('The Sunken Vault');
  });

  it('starts on the template picker without an initial template', () => {
    render(<CampaignCreator onCreateCampaign={() => {}} />);
    expect(screen.getByRole('heading', { name: /start with a template/i })).toBeTruthy();
    expect(loadTemplateData).not.toHaveBeenCalled();
  });
});

describe('CampaignCreator seed questions', () => {
  const openCustomForm = () => {
    render(<CampaignCreator onCreateCampaign={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /start from scratch/i }));
    fireEvent.click(screen.getByRole('radio', { name: /custom world/i }));
    return screen.getByLabelText(/world setting description/i) as HTMLTextAreaElement;
  };

  it('appendSeedQuestion puts each stub on its own line', () => {
    expect(appendSeedQuestion('', "What's the tone?")).toBe("What's the tone? ");
    expect(appendSeedQuestion('Grim.  \n', "What's the tone?")).toBe("Grim.\nWhat's the tone? ");
  });

  it('is hidden for official settings and shown for Custom World', () => {
    render(<CampaignCreator onCreateCampaign={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /start from scratch/i }));
    expect(screen.queryByRole('group', { name: /seed questions/i })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /custom world/i }));
    const group = screen.getByRole('group', { name: /seed questions/i });
    expect(within(group).getAllByRole('button')).toHaveLength(SEED_QUESTIONS.length);
  });

  it('inserts question stubs into the textarea', () => {
    const textarea = openCustomForm();
    fireEvent.click(screen.getByRole('button', { name: /central conflict/i }));
    expect(textarea.value).toBe("What's the central conflict? ");
    fireEvent.change(textarea, { target: { value: textarea.value + 'A shattered crown.' } });
    fireEvent.click(screen.getByRole('button', { name: /what's the tone/i }));
    expect(textarea.value).toBe("What's the central conflict? A shattered crown.\nWhat's the tone? ");
  });

  it('shows a live character count and a quality nudge that improves with length', () => {
    const textarea = openCustomForm();
    expect(screen.getByTestId('setting-char-count').textContent).toBe('0 characters');
    expect(screen.getByTestId('setting-quality-nudge').textContent).toMatch(/seed question/i);
    fireEvent.change(textarea, { target: { value: 'x'.repeat(120) } });
    expect(screen.getByTestId('setting-char-count').textContent).toBe('120 characters');
    expect(screen.getByTestId('setting-quality-nudge').textContent).toMatch(/good start/i);
    fireEvent.change(textarea, { target: { value: 'x'.repeat(400) } });
    expect(screen.getByTestId('setting-quality-nudge').textContent).toMatch(/plenty of detail/i);
  });

  it('offers a collapsible "What good looks like" example', () => {
    openCustomForm();
    const summary = screen.getByText(/what good looks like/i);
    const details = summary.closest('details') as HTMLDetailsElement;
    expect(details).toBeTruthy();
    expect(details.open).toBe(false);
  });

  it('does not change the creation contract', () => {
    const onCreate = vi.fn();
    render(<CampaignCreator onCreateCampaign={onCreate} />);
    fireEvent.click(screen.getByRole('button', { name: /start from scratch/i }));
    fireEvent.change(screen.getByPlaceholderText('The Sundered Crown'), { target: { value: 'Salt Crown' } });
    fireEvent.click(screen.getByRole('radio', { name: /custom world/i }));
    fireEvent.click(screen.getByRole('button', { name: /first adventure hook/i }));
    fireEvent.click(screen.getByRole('button', { name: /weave campaign/i }));
    expect(onCreate).toHaveBeenCalledWith(
      'Salt Crown',
      "What's the first adventure hook? ",
      'custom',
      undefined,
      'standard'
    );
  });
});
