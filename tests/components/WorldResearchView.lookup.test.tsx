// @vitest-environment jsdom
/**
 * Look up lore, in the live session: a player asks "what was that about the blue dye?" and the GM finds what they
 * wrote and what came up in play, names first, and reads it without leaving the table.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ campaign: null as unknown }));
vi.mock('@/services/campaignService', () => ({ campaignService: { getActiveCampaign: () => h.campaign, isPinned: () => false } }));
vi.mock('@/services/recordResearchClient', async (original) => ({ ...(await original<object>()), recordResearchClient: {} }));

import { DialogShell } from '@/components/common/DialogShell';
import { WorldResearchView } from '@/components/views/session/WorldResearchView';
import type { Campaign, SessionLog } from '@/types';
import {
  createDefaultAdventure, createDefaultArticle, createDefaultItem, createDefaultLocation, createDefaultNote, createDefaultNpc, createDefaultPlot, createDefaultScene,
  createDefaultSecret, createDefaultSession,
} from '@/utils/entityUtils';

const npc = (id: string, name: string, over = {}) => ({ ...createDefaultNpc(), id, name, ...over });
const session = (id: string, day: string, over: Partial<SessionLog>): SessionLog =>
  ({ ...createDefaultSession(), id, title: id, status: 'completed', sessionDate: day, ...over });
const line = (id: string, content: string, over = {}) => ({ id, content, timestamp: '2026-09-08T19:04:00', taggedEntityIds: [], ...over });

const LAST_WORDS = 'He never says who paid him.';

const campaign = (over: Partial<Campaign> = {}): Campaign => ({
  id: 'saltmere', title: 'Saltmere', articles: [], factions: [], npcs: [], locations: [], items: [], secrets: [], sessionLogs: [], plots: [], notes: [], adventures: [],
  playerCharacters: [], ...over,
} as unknown as Campaign);

const open = (over: Partial<Campaign>, onNavigate = vi.fn()) => {
  h.campaign = campaign(over);
  render(<WorldResearchView campaign={h.campaign as Campaign} onNavigate={onNavigate} />);
};
const box = () => screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search campaign lore' });
const type = (words: string) => fireEvent.change(box(), { target: { value: words } });
const rows = () => within(screen.getByRole('list', { name: 'Campaign lore matches' })).getAllByRole('button', { expanded: false });
const row = (name: RegExp) => screen.getByRole('button', { name });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('what it finds', () => {
  it('finds a saved lead, and says whether the party knows it', () => {
    const lead = (id: string, title: string, content: string) => ({ ...createDefaultSecret(), id, title, content });
    open({
      secrets: [
        lead('dye', 'The dyer’s hands', 'Blue dye under the nails.'), lead('vat', 'The blue dye vat', 'Behind the tannery.'), lead('cloth', 'Cloth', 'Blue dye, still wet.'),
      ],
      playerCharacters: [{ id: 'bryn', characterSocial: { characterName: 'Bryn' } }] as unknown as Campaign['playerCharacters'],
      sessionLogs: [session('One', '2026-09-01', {
        structuredNotes: [
          line('a', 'Told them.', { type: 'discovery', taggedEntityIds: ['vat'] }), line('b', 'Bryn alone saw it.', { type: 'discovery-alone', taggedEntityIds: ['cloth', 'bryn'] }),
        ],
      })],
    });
    type('blue dye');
    expect(rows()[0].textContent).toContain('The blue dye vat');
    expect(row(/dyer’s hands.*not yet learned/)).toBeTruthy();
    expect(row(/dye vat.*party knows/)).toBeTruthy();
    expect(row(/Cloth.*only some characters/)).toBeTruthy();
    fireEvent.click(row(/dye vat/));
    fireEvent.click(screen.getByRole('button', { name: 'Show quick info for The blue dye vat' }));
    expect(screen.getByRole('dialog', { name: 'Quick info: The blue dye vat' })).toBeTruthy();
  });

  it('puts a name typed first, then names that hold it, then the texts', () => {
    open({
      articles: [{ ...createDefaultArticle(), id: 'art', title: 'Harbours', content: 'Saltmere is the oldest.' }],
      npcs: [npc('ilsa', 'Ilsa', { description: 'Born in Saltmere.' }), npc('vesk', 'Vesk', { aliases: ['Old Salt'] }), npc('sal', 'Sal')],
      locations: [{ ...createDefaultLocation(), id: 'town', name: 'Saltmere' }],
    });
    type('Sal');
    expect(rows().map((each) => each.querySelector('span span')?.textContent)).toEqual(['Sal', 'Vesk', 'Saltmere', 'Harbours', 'Ilsa']);
    type('OLD SALT');
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('Vesk');
  });

  it('finds what came up in play, the newest session first, and nothing that was taken back', () => {
    open({
      sessionLogs: [
        session('The Quay', '2026-09-01', { structuredNotes: [line('a', 'A gull stole the seal.')], recap: 'The gull got away.' }),
        session('The Rope Walk', '2026-09-08', {
          structuredNotes: [line('b', 'The gull came back.'), line('c', 'Party learned: the gull is a spy.', { type: 'discovery-withdrawn' })], looseEnds: 'Who feeds the gull?',
        }),
        session('The Lamp', '2026-09-15', { status: 'planned', prepNotes: 'A gull at the window.' }),
      ],
    });
    type('gull');
    expect(rows().map((each) => each.textContent)).toEqual([
      expect.stringMatching(/The Rope Walk.*Session note.*7:04.*The gull came back/),
      expect.stringMatching(/The Rope Walk.*Recap.*Loose ends: Who feeds the gull/),
      expect.stringMatching(/The Quay.*Session note.*The gull stole|The Quay.*Session note.*A gull stole/),
      expect.stringMatching(/The Quay.*Recap.*The gull got away/),
      expect.stringMatching(/The Lamp.*Prep notes.*A gull at the window/),
    ]);
  });

  it('finds what was learned outside a session, who fought and what was noted of them, a place only typed, and a tag', () => {
    open({
      sessionLogs: [
        session('Outside a session', '', {
          status: 'outside-session',
          structuredNotes: [
            line('a', 'Party learned: the gull tattoo is a smuggler mark.', { type: 'discovery' }),
            line('b', 'Party learned: the lamp is a signal.', { type: 'discovery-withdrawn', tags: ['Beacon'] }),
          ],
        }),
        session('The Quay', '2026-09-01', {
          structuredNotes: [line('c', 'Forty silver under the boards.', { tags: ['Loot'] })],
          stage: { place: 'Gallowglass', npcIds: [] },
          encounterLog: [{ id: 'f', round: 2, turnIndex: 0, combatants: [{ id: 'x', name: 'Threnody', type: 'npc', initiative: 9, hp: 0, maxHp: 11, notes: 'blue sash' }] }],
        }),
        session('The Drowned Bell', '2026-09-08', {}),
      ],
    });
    for (const [words, answer] of [
      ['gull tattoo', /Outside a session.*Sep 8.*smuggler mark/], ['threnody', /The Quay.*Fight.*Threnody/], ['blue sash', /The Quay.*Fight.*blue sash/],
      ['gallowglass', /The Quay.*Stage.*Gallowglass/], ['loot', /The Quay.*Loot.*Forty silver/], ['drowned bell', /The Drowned Bell/],
    ] as const) {
      type(words);
      expect(rows().map((each) => each.textContent)).toEqual([expect.stringMatching(answer)]);
    }
    fireEvent.change(box(), { target: { value: 'blue sash' } });
    fireEvent.click(rows()[0]);
    expect(screen.getByText('Threnody: blue sash')).toBeTruthy();
    for (const takenBack of ['the lamp is a signal', 'beacon']) {
      type(takenBack);
      expect(screen.getByText(/Nothing here matches/)).toBeTruthy();
    }
  });

  it('finds plots, notes, scenes, adventures and a place by its zone', () => {
    open({
      plots: [{ ...createDefaultPlot(), id: 'p', title: 'The Long Tide', ifIgnored: 'The lantern goes out.' }],
      notes: [{ ...createDefaultNote(), id: 'n', title: 'Ideas', content: 'A lantern that lies.' }],
      adventures: [{ ...createDefaultAdventure(), id: 'a', title: 'Dark Water', hook: 'A lantern at sea.', scenes: [{ ...createDefaultScene(), id: 's', title: 'The Pier', gmNotes: 'Lantern is cracked.' }] }],
      locations: [{ ...createDefaultLocation(), id: 'l', name: 'The Light', zones: [{ id: 'z', label: 'Lantern room' }] }] as unknown as Campaign['locations'],
    });
    type('lantern');
    for (const name of [/The Long Tide.*Plot/, /Ideas.*Note/, /The Pier.*Scene/, /Dark Water.*Adventure/, /The Light.*Zone: Lantern room/]) expect(row(name)).toBeTruthy();
  });

  it('counts every match, and shows the rest at a press', () => {
    open({ items: Array.from({ length: 30 }, (_, index) => ({ ...createDefaultItem(), id: `i${index}`, name: `Coin ${index}` })) });
    type('coin');
    expect(rows()).toHaveLength(12);
    expect(screen.getByText(/12 of 30/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /show more/i }));
    expect(rows()).toHaveLength(24);
  });
});

describe('reading an answer', () => {
  const people = {
    npcs: [npc('fen', 'Fen', { description: `${'He keeps the rope walk and says little. '.repeat(20)}\n\n${LAST_WORDS}`, secrets: 'Sold the blue dye.' })],
    articles: [{ ...createDefaultArticle(), id: 'art', title: 'The Rope War', content: 'It began on the quay.', relatedEntityIds: ['fen'] }],
  };

  it('opens the row where it is, to its last sentence and the words that were typed', () => {
    open(people);
    type('blue dye');
    const fen = row(/Fen/);
    expect(fen.textContent).toContain('Secrets: Sold the blue dye.');
    expect(screen.queryByText(new RegExp(LAST_WORDS))).toBeNull();
    fen.focus();
    fireEvent.click(fen);
    expect(screen.getByText(new RegExp(LAST_WORDS))).toBeTruthy();
    expect(screen.getByText('Secrets: Sold the blue dye.')).toBeTruthy();
    expect(document.activeElement).toBe(fen);
    fireEvent.click(fen);
    expect(screen.queryByText(new RegExp(LAST_WORDS))).toBeNull();
  });

  it('looks up a record that mentions this one, and lands on it', () => {
    open(people);
    type('fen');
    fireEvent.click(row(/Fen/));
    fireEvent.click(screen.getByRole('button', { name: 'The Rope War' }));
    expect(box().value).toBe('The Rope War');
    expect(document.activeElement?.textContent).toContain('It began on the quay.');
  });

  const openInDialog = () => {
    h.campaign = campaign(people);
    const onClose = vi.fn();
    render(<DialogShell isOpen onClose={onClose} ariaLabel="Look up lore"><WorldResearchView campaign={h.campaign as Campaign} onNavigate={vi.fn()} /></DialogShell>);
    type('fen');
    fireEvent.click(row(/Fen/));
    return { onClose, link: screen.getByRole('button', { name: 'Show quick info for Fen' }) };
  };
  const card = () => screen.queryByRole('dialog', { name: 'Quick info: Fen' });
  const press = (key: string, over = {}) => fireEvent.keyDown(document.activeElement!, { key, ...over });

  it('shows the record’s card over the lookup, and gives it the focus until it closes', () => {
    const { onClose, link } = openInDialog();
    link.focus();
    fireEvent.click(link);
    const layer = (node: Element) => Number(/z-\[?(\d+)/.exec(node.className)?.[1]);
    expect(layer(card()!)).toBeGreaterThan(layer(screen.getByRole('dialog', { name: 'Look up lore' }).parentElement!));
    const buttons = within(card()!).getAllByRole('button');
    expect(document.activeElement).toBe(buttons[0]);
    press('Tab', { shiftKey: true });
    expect(document.activeElement).toBe(buttons.at(-1));
    press('Tab');
    expect(document.activeElement).toBe(buttons[0]);
    fireEvent.click(within(card()!).getByRole('button', { name: 'Close' }));
    expect(card()).toBeNull();
    expect(document.activeElement).toBe(link);
    fireEvent.click(link);
    press('Escape');
    expect(card()).toBeNull();
    expect(document.activeElement).toBe(link);
    expect(onClose).not.toHaveBeenCalled();
    press('Escape');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each([['the search box', () => box()], ['the open row', () => screen.getAllByRole('button', { name: /Fen/ })[0]]])(
    'puts away only a card the mouse opened when Escape is pressed in %s', (_, place) => {
      vi.useFakeTimers();
      const { onClose, link } = openInDialog();
      place().focus();
      fireEvent.pointerEnter(link, { pointerType: 'mouse' });
      act(() => { vi.advanceTimersByTime(250); });
      expect(card()).not.toBeNull();
      expect(document.activeElement).toBe(place());
      press('Escape');
      expect(card()).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
      expect(box().value).toBe('fen');
      expect(document.activeElement).toBe(place());
      press('Escape');
      expect(onClose).toHaveBeenCalledOnce();
    });
});

