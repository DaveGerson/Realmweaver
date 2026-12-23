// @vitest-environment jsdom
/**
 * A lead can be opened from wherever it is named: the whole App on the fake host. Leads & Lore lists every lead, so
 * asking for one opens its card there, whatever the page's filters say, and Back returns to the page before.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Secret } from '../../types/index';
import type * as AiServiceModule from '../../services/aiService';

vi.mock('../../services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../services/campaignService')>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});
vi.mock('../../services/aiService', async (importOriginal) => ({
  ...await importOriginal<typeof AiServiceModule>(), analyzeWritingStyle: async () => null,
}));
vi.mock('../../data/templates/index', () => ({ getAllTemplateMeta: () => [], loadTemplateData: async () => ({}) }));

import '../../components/layout/ViewRouter';
import { campaign, npc, session } from '../helpers/records';
import { openAppAt } from '../helpers/openApp';
import { setLayoutViewport, restoreViewport } from '../helpers/layoutViewport';
import { TEST_TIMEOUT, WAIT } from '../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

const lead = (id: string, title: string, content: string): Secret => ({
  id, title, content, category: 'clue', linkedEntityIds: ['ilsa'], linkedEntityRefs: ['rec:npcs/ilsa'],
  createdAt: '2026-10-25T20:00:00.000Z',
});

const saltmere = campaign('saltmere', {
  wizardDismissed: true,
  npcs: [
    npc('ilsa', { name: 'Ilsa Marren' }),
    ...Array.from({ length: 60 }, (_, n) => npc(`hand-${n}`, { name: `Dock hand ${n}`, description: 'Carries lamp oil.' })),
  ],
  sessionLogs: [session('s1', {
    title: 'The Dark Lamp', status: 'completed',
    structuredNotes: [{
      id: 'e1', timestamp: '2026-10-25T21:00:00.000Z', content: 'Party learned: The oil was watered', type: 'discovery',
      taggedEntityIds: ['oil'],
    }],
  })],
  secrets: [
    lead('oil', 'The oil was watered', 'Ilsa sold the dark night.'),
    lead('bell', 'The bell is cast from a drowned ship', 'It still rings for its crew.'),
  ],
});

beforeEach(() => {
  localStorage.clear();
  setLayoutViewport('classic');
});
afterEach(() => {
  cleanup();
  restoreViewport();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

const openApp = (page: string) => openAppAt(saltmere, page);

const palette = () => within(screen.getByRole('dialog', { name: 'Command palette' }));
function search(words: string) {
  fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
  fireEvent.change(palette().getByRole('combobox'), { target: { value: words } });
  return palette();
}

/** The lead's own card on Leads & Lore. */
const title = (name: string) => within(screen.getByRole('main')).queryByRole('button', { name });
const isOpen = (name: string) => title(name)?.getAttribute('aria-expanded') === 'true';

describe('a lead asked for by name', () => {
  it('is in Ctrl+K among sixty records that say the same word, and opens on Leads & Lore', async () => {
    await openApp('npcs/ilsa');
    const leads = within(search('oil').getByRole('group', { name: 'Leads' }));
    const [found, ...more] = leads.getAllByRole('option');
    expect(more).toEqual([]);
    expect(found.textContent).toContain('The party knows');
    fireEvent.click(found);

    await waitFor(() => expect(isOpen('The oil was watered')).toBe(true), WAIT);
    expect(window.location.pathname).toBe('/doc/saltmere/secrets');
    expect(document.activeElement).toBe(title('The oil was watered'));
    expect(isOpen('The bell is cast from a drowned ship')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(window.location.pathname).toBe('/doc/saltmere/npcs/ilsa'), WAIT);
  });

  it('opens over filters that hide it, and opens again when asked for again', async () => {
    await openApp('secrets');
    fireEvent.click(await screen.findByRole('button', { name: 'Hide learned' }, WAIT));
    fireEvent.click(screen.getByRole('button', { name: 'Rumors' }));
    expect(title('The oil was watered')).toBeNull();

    fireEvent.click(search('dark night').getByRole('option', { name: /The oil was watered/ }));
    await waitFor(() => expect(isOpen('The oil was watered')).toBe(true), WAIT);
    expect(title('The bell is cast from a drowned ship')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show learned' })).toBeTruthy();

    fireEvent.click(title('The oil was watered')!);
    expect(isOpen('The oil was watered')).toBe(false);
    fireEvent.click(search('dark night').getByRole('option', { name: /The oil was watered/ }));
    await waitFor(() => expect(isOpen('The oil was watered')).toBe(true), WAIT);
  });

  it('opens from the page of a person it names, once the GM has uncovered it', async () => {
    await openApp('npcs/ilsa');
    fireEvent.click(await screen.findByRole('tab', { name: 'Connections' }, WAIT));
    fireEvent.click(await screen.findByRole('button', { name: 'Show 1 the party has not learned' }, WAIT));
    fireEvent.click(screen.getByRole('button', { name: 'Show quick info for The bell is cast from a drowned ship' }));
    const card = within(await screen.findByRole('dialog', { name: /The bell is cast/ }, WAIT));
    expect(card.getByText('Not learned yet')).toBeTruthy();
    fireEvent.click(card.getByRole('button', { name: /^View/ }));
    await waitFor(() => expect(isOpen('The bell is cast from a drowned ship')).toBe(true), WAIT);
  });

  it('names on its card the people it is about, and each opens', async () => {
    await openApp('secrets');
    const [first] = await screen.findAllByRole('button', { name: 'Show quick info for Ilsa Marren' }, WAIT);
    fireEvent.click(first);
    fireEvent.click(await screen.findByRole('button', { name: 'View Ilsa Marren' }, WAIT));
    await waitFor(() => expect(window.location.pathname).toBe('/doc/saltmere/npcs/ilsa'), WAIT);
  });
});
