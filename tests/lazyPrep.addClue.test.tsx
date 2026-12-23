// @vitest-environment jsdom
/**
 * Persona story LAZ-J1-S3 (Diana, the Lazy DM): "I want to jot down one more portable clue while I'm looking at
 * tonight's leads, so I keep my place in prep." The prep wizard's Leads for tonight step has one line for a clue
 * linked to nothing, over a real store that saves nothing:
 *
 * - The clue joins "For any scene" at once, from the store, and the GM stays on the step.
 * - With no cast or places gathered, the step shows one list, and the clue joins it.
 * - Her Strong Start and beats are as she left them, and a clue typed but not added survives a change of step.
 * - It is the same record Leads & Lore's New Entry saves: a lead linked to nothing, in the wizard's own campaign.
 * - A blank line saves nothing.
 *
 * What the step lists, and that looking at it writes nothing, is tests/lazyPrep.secretsCheck.test.tsx.
 */

import React, { useSyncExternalStore } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { renderWithConfirm as render } from './helpers/renderWithConfirm';
import type { Adventure, Campaign, Scene, Secret } from '../types/index';
import type * as CampaignServiceModule from '../services/campaignService';
import { TEST_TIMEOUT } from './helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

// A real store that saves nothing: the wizard writes through it, and the test reads it.
vi.mock('@/services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof CampaignServiceModule>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

const { campaignService } = await import('@/services/campaignService');
const { SessionPrepWizard } = await import('../components/dialogs/SessionPrepWizard');

const CLUE = 'Blue dye on the bell rope';
const STRONG_START = 'The bell in the drowned chapel starts ringing by itself.';
const BEAT = 'The sexton lies about the key';
const TIED_LEAD = 'The sexton owes the smugglers';

const SCENE = {
  id: 'scene-bell', title: 'The Drowned Chapel', type: 'social', status: 'planned', readAloudText: '', gmNotes: '',
  skillChecks: [], rewards: '', npcIds: ['npc-sexton'], locationId: 'loc-chapel',
} as unknown as Scene;
const ADVENTURE = { id: 'adv-bell', title: 'The Silent Bell', hook: '', theme: '', scenes: [SCENE] } as unknown as Adventure;

function campaignNamed(id: string, title: string): Campaign {
  return {
    id, title, setting: 'A flooded coast', settingType: 'custom',
    npcs: [{ id: 'npc-sexton', name: 'Sexton Orrin', description: '' }],
    locations: [{ id: 'loc-chapel', name: 'The Drowned Chapel', description: '' }],
    factions: [], items: [], articles: [], playerCharacters: [], plots: [], notes: [], sessionLogs: [],
    adventures: [ADVENTURE],
    secrets: [{
      id: 'sec-tied', title: TIED_LEAD, content: 'He pays in salt.', category: 'secret',
      linkedEntityIds: ['npc-sexton'], createdAt: '2026-01-01T00:00:00.000Z',
    }],
  } as unknown as Campaign;
}

/** Two campaigns, the first one open: the wizard may be open on either (the Play dialog opens it on any). */
function seed(): void {
  campaignService._updateState((draft) => {
    draft.campaigns = [campaignNamed('camp-open', 'Saltmarsh Bells'), campaignNamed('camp-other', 'Another Coast')];
    draft.activeCampaignId = 'camp-open';
    draft.appStatus = 'editing';
  });
}

const secretsOf = (id: string): Secret[] =>
  campaignService.getState().campaigns.find(campaign => campaign.id === id)?.secrets ?? [];

/** The wizard on one campaign, re-rendered from the store as it changes (as its callers do). */
function Wizard({ campaignId }: { campaignId: string }) {
  const state = useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  const campaign = state.campaigns.find(candidate => candidate.id === campaignId)!;
  return <SessionPrepWizard campaign={campaign} onComplete={() => {}} onClose={() => {}} />;
}

const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const valueOf = (el: HTMLElement): string => (el as HTMLInputElement | HTMLTextAreaElement).value;
const gotoStep = (label: RegExp) =>
  fireEvent.click(within(screen.getByRole('navigation', { name: /wizard steps/i })).getByRole('button', { name: label }));
const strongStartField = () => screen.getByRole('textbox', { name: /first thing you['’]ll say when the session starts/i });
const clueField = () => screen.getByRole('textbox', { name: 'Add a clue for any scene' });
const addClueButton = () => screen.getByRole('button', { name: 'Add clue' });

/** Picks the adventure (or none), turns lazy prep on, writes a strong start and one beat, opens Leads for tonight. */
function prepUpToLeads(campaignId: string, withCast: boolean) {
  render(<Wizard campaignId={campaignId} />);
  if (withCast) fireEvent.click(screen.getByRole('button', { name: /The Silent Bell/ }));
  fireEvent.click(screen.getByRole('button', { name: /lazy/i }));
  gotoStep(/^Strong Start/);
  type(strongStartField(), STRONG_START);
  gotoStep(/^Beats/);
  type(screen.getByRole('textbox', { name: /add a beat/i }), BEAT);
  fireEvent.click(screen.getByRole('button', { name: /^Add beat$/i }));
  gotoStep(/^Leads for tonight/);
}

beforeEach(seed);
afterEach(() => {
  cleanup();
  localStorage.clear(); // the wizard remembers Lazy prep here
});

describe('SessionPrepWizard — jotting a clue on Leads for tonight', () => {
  it('lists the clue under "For any scene" at once, keeps the step, and leaves the Strong Start and beats alone', () => {
    prepUpToLeads('camp-open', true);

    type(clueField(), `  ${CLUE}  `);
    fireEvent.keyDown(clueField(), { key: 'Enter' });

    const anyScene = screen.getByRole('region', { name: 'For any scene' });
    expect(within(anyScene).getByText(CLUE)).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Leads for tonight' })).queryByText(CLUE)).toBeNull();
    // Still on the step, with the line cleared for the next clue.
    expect(screen.getByRole('heading', { name: 'Leads for tonight' })).toBeTruthy();
    expect(valueOf(clueField())).toBe('');

    gotoStep(/^Strong Start/);
    expect(valueOf(strongStartField())).toBe(STRONG_START);
    gotoStep(/^Beats/);
    expect(screen.queryAllByRole('textbox', { name: /^Beat \d+$/ }).map(valueOf)).toEqual([BEAT]);
  });

  it('adds the clue to the one list when no cast or places are gathered', () => {
    prepUpToLeads('camp-open', false);

    type(clueField(), CLUE);
    fireEvent.click(addClueButton());

    const leads = screen.getByRole('list', { name: 'Leads for tonight' });
    expect(within(leads).getByText(CLUE)).toBeTruthy();
    expect(within(leads).getByText(TIED_LEAD)).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'For any scene' })).toBeNull();
  });

  it('saves the lead Leads & Lore would: a clue linked to nothing, in the campaign the wizard is open on', () => {
    prepUpToLeads('camp-other', true);

    type(clueField(), CLUE);
    fireEvent.click(addClueButton());

    const added = secretsOf('camp-other').filter(secret => secret.title === CLUE);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ category: 'clue', content: '', linkedEntityIds: [] });
    expect(secretsOf('camp-open').map(secret => secret.title)).toEqual([TIED_LEAD]);
  });

  it('keeps a clue typed but not yet added when the GM goes Next and comes Back', () => {
    prepUpToLeads('camp-open', true);

    type(clueField(), CLUE);
    fireEvent.click(screen.getByRole('button', { name: /^Next/ }));
    expect(screen.queryByRole('textbox', { name: 'Add a clue for any scene' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Back/ }));

    expect(valueOf(clueField())).toBe(CLUE);
    expect(secretsOf('camp-open').map(secret => secret.title)).toEqual([TIED_LEAD]);
  });

  it('saves nothing from a blank line', () => {
    prepUpToLeads('camp-open', true);

    type(clueField(), '   ');
    expect((addClueButton() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(clueField(), { key: 'Enter' });

    expect(secretsOf('camp-open').map(secret => secret.title)).toEqual([TIED_LEAD]);
  });
});
