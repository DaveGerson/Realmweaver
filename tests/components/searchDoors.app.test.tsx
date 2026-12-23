// @vitest-environment jsdom
/** The doors a GM reaches from a search box, in the whole App: the page they name is the one that opens. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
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
import { campaign, npc } from '../helpers/records';
import { openAppAt } from '../helpers/openApp';
import { setLayoutViewport, restoreViewport } from '../helpers/layoutViewport';
import { TEST_TIMEOUT, WAIT } from '../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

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

const saltmere = campaign('saltmere', {
  wizardDismissed: true,
  npcs: [
    npc('ilsa', { name: 'Ilsa Marren', secrets: 'She watered the oil.' }),
    npc('reaver', { name: 'Reaver captain', kind: 'creature' }),
  ],
});
const openApp = () => openAppAt(saltmere, 'setting');

const palette = () => within(screen.getByRole('dialog', { name: 'Command palette' }));
function pressCtrlK() {
  fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
  return palette();
}
/** Types in Ctrl+K and takes the first answer. */
function goTo(words: string) {
  const box = pressCtrlK().getByRole('combobox');
  fireEvent.change(box, { target: { value: words } });
  fireEvent.keyDown(box, { key: 'Enter' });
}

describe('Ctrl+K', () => {
  it('answers "stat block" with the NPCs page showing creatures only, at the Bestiary’s own address', async () => {
    await openApp();
    goTo('stat block');
    const main = within(await screen.findByRole('main'));
    expect(await main.findByText('Reaver captain', {}, WAIT)).toBeTruthy();
    expect(main.queryByText('Ilsa Marren')).toBeNull();
    expect(window.location.pathname).toBe('/doc/saltmere/bestiary');
  });
});

describe('the sidebar’s name filter', () => {
  const box = () => palette().getByRole<HTMLInputElement>('combobox');

  it.each(['classic', 'illustrated'] as const)('hands its words to Ctrl+K once, over a shut drawer, on the %s layout', async (layout) => {
    setLayoutViewport(layout);
    await openApp();
    const menu = screen.getByRole('button', { name: /campaign navigation/i });
    fireEvent.click(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    fireEvent.change(screen.getByPlaceholderText(/filter/i), { target: { value: 'oil' } });
    fireEvent.click(await screen.findByRole('button', { name: /everything for .oil/ }));
    expect(box().value).toBe('oil');
    expect(palette().getByRole('option', { name: /Ilsa Marren.*Secrets: She watered the oil/ })).toBeTruthy();
    expect(menu.getAttribute('aria-expanded')).toBe('false');

    fireEvent.keyDown(box(), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull());
    pressCtrlK();
    expect(box().value).toBe('');
  });
});
