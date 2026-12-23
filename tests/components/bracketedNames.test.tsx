// @vitest-environment jsdom
/**
 * A name in double brackets, as notes from another app write it, is a link in every read view of a record's words:
 * under a form's box, on a record's page, and where a session's text is read for the records it names. Brackets that
 * lead nowhere are shown as they were written, and names outside brackets are read as before.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({ state: { campaigns: [] as unknown[], activeCampaignId: 'saltmere' } }));
vi.mock('@/services/campaignService', () => ({
  campaignService: {
    subscribe: () => () => {}, getState: () => h.state, getActiveCampaign: () => h.state.campaigns[0], isPinned: () => false,
  },
}));

import { LinkedTextWell } from '@/components/common/LinkedTextWell';
import { RecordLinkedText } from '@/components/editors/record/RecordLink';
import { sessionsNaming } from '@/components/common/textMentions';
import type { Campaign } from '@/types';
import { createDefaultNpc } from '@/utils/entityUtils';

const campaign = {
  id: 'saltmere', title: 'Saltmere', adventures: [], plots: [], items: [],
  factions: [{ id: 'wardens', name: 'The Lamp Wardens', aliases: ['Keepers’ Guild'], memberIds: [] }, { id: 'order', name: 'The Order', memberIds: [] }],
  npcs: [['order-he', 'Order'], ['jon-a', 'Jon'], ['jon-b', 'Jon'], ['al', 'Al']].map(([id, name]) => ({ ...createDefaultNpc(), id, name })),
  locations: [{ id: 'bell', name: 'The Bell' }, { id: 'bell-too', name: 'Bell House', aliases: ['the bell'] }],
  articles: [],
  sessionLogs: [{ id: 's1', title: 'Session 1', status: 'completed', sessionDate: '2026-08-01', recap: 'The [[lamp wardens]] came.' }],
} as unknown as Campaign;
h.state.campaigns = [campaign];

afterEach(cleanup);

const views = {
  'under a form’s box': (text: string, onNavigate = vi.fn()) => <LinkedTextWell text={text} onNavigate={onNavigate} />,
  'on a record’s page': (text: string, onNavigate = vi.fn()) => <p><RecordLinkedText text={text} onNavigate={onNavigate} /></p>,
};
const shown = () => screen.queryAllByRole('paragraph').at(-1)?.textContent ?? null;
const links = () => screen.queryAllByRole('button').map((link) => link.textContent);

describe.each(Object.entries(views))('%s', (_where, view) => {
  it('a bracketed name opens its record and loses its brackets', () => {
    const onNavigate = vi.fn();
    render(view('[[Lamp Wardens]] keep the light, and Al keeps [[lamp   wardens|their]] books.', onNavigate));
    expect(shown()).toBe('Lamp Wardens keep the light, and Al keeps their books.');
    expect(links()).toEqual(['Lamp Wardens', 'their']);
    fireEvent.click(screen.getByRole('button', { name: 'Show quick info for Lamp Wardens' }));
    fireEvent.click(screen.getByRole('button', { name: /^View / }));
    expect(onNavigate).toHaveBeenCalledWith('faction', 'wardens');
  });

  it.each([
    ['an other name, with a straight quote', "Ask the [[Keepers' Guild]].", ["Keepers' Guild"]],
    ['a name of two letters', 'Ask [[Al]].', ['Al']],
    ['a "The" the record does not have', 'Ask [[The Bell House]].', ['The Bell House']],
  ])('%s', (_what, text, expected) => {
    render(view(text));
    expect(links()).toEqual(expected);
    expect(shown()).not.toContain('[');
  });

  it('the name as written wins over one that differs by "The"', () => {
    const onNavigate = vi.fn();
    render(view('[[Order]] serves [[The Order]].', onNavigate));
    for (const link of links()) {
      fireEvent.click(screen.getByRole('button', { name: `Show quick info for ${link}` }));
      fireEvent.click(screen.getByRole('button', { name: /^View / }));
    }
    expect(onNavigate.mock.calls).toEqual([['npc', 'order-he'], ['faction', 'order']]);
  });

  it('brackets that name nothing, or two records, stay as written', () => {
    const text = 'The Lamp Wardens fear [[Nobody Known]], [[Jon]], [[the bell]], [[ | ]] and [[an open bracket.';
    render(view(text));
    expect(shown()).toBe(text);
    expect(links()).not.toContain('Nobody Known');
  });
});

it('nothing outside brackets starts linking, and a text with no link has no Linked view', () => {
  render(views['under a form’s box']('The lamp wardens keep the light; so do lamp wardens in order.'));
  // "The Lamp Wardens" in full and the person called Order, as before; the bare "lamp wardens" does not.
  expect(links()).toEqual(['The lamp wardens', 'order']);
  cleanup();
  const { container } = render(views['under a form’s box']('[[Nobody Known]] and lamp wardens.'));
  expect(container.innerHTML).toBe('');
});

it('a session whose recap names a record in brackets is on that record’s page', () => {
  expect(sessionsNaming(campaign, 'wardens', 'faction').map(({ id }) => id)).toEqual(['s1']);
  expect(sessionsNaming(campaign, 'order', 'faction')).toEqual([]);
});
