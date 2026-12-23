// @vitest-environment jsdom
/**
 * SPEC: RecordThreads (components/editors/record/RecordTies.tsx) lists where a record is mentioned:
 * the ties the other records store (`recordMentions`), articles first, then the sessions and notes
 * whose words name it, nobody twice. A promise still open is said whole, before the rest.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { RecordThreads } from '../../../components/editors/record/RecordTies';
import { recordMentions } from '../../../utils/backlinkUtils';
import type { Campaign } from '../../../types/index';
import { pictureUrl } from '../../helpers/records';

afterEach(cleanup);

const campaign = {
  id: 'c', title: 'The Salt Debt',
  npcs: [
    { id: 'ilsa', name: 'Ilsa Marren', relationships: [] },
    { id: 'bram', name: 'Bram Holt', relationships: [{ targetId: 'ilsa', relationType: 'friend' }], mentionedEntityIds: ['ilsa'] },
    { id: 'odo', name: 'Odo', relationships: [{ targetId: 'ilsa', relationType: 'rival' }] },
  ],
  locations: [{ id: 'quay', name: 'The Quay', mentionedEntityIds: ['ilsa'] }],
  factions: [{ id: 'wardens', name: 'Lamp Wardens', memberIds: ['ilsa'], mentionedEntityIds: ['ilsa'] }],
  items: [], plots: [], secrets: [], playerCharacters: [], notes: [],
  articles: [
    { id: 'tools', title: 'Ropemaking', relatedEntityIds: ['ilsa'], mentionedEntityIds: ['ilsa'] },
    { id: 'fog', title: 'The Long Fog', relatedEntityIds: ['ilsa'] },
  ],
  adventures: [{ id: 'adv', title: 'Tides', scenes: [
    { id: 's1', title: 'On the quay', npcIds: ['ilsa'] },
    { id: 's2', title: 'The lamp room', npcIds: [], mentionedEntityIds: ['ilsa'] },
  ] }],
  sessionLogs: [{ id: 'log', title: 'Session 1', status: 'completed', recap: 'Ilsa Marren sang.', relatedPlotIds: [], structuredNotes: [] }],
} as unknown as Campaign;

describe('RecordThreads', () => {
  it('names every mention once, and keeps the scenes the record is in apart', () => {
    const { container, getByRole } = render(<RecordThreads campaign={campaign} recordId="ilsa" recordType="npc" />);
    const words = (tie: string) => container.querySelector(`[data-tie="${tie}"]`)?.textContent;
    expect(words('mentions')).toBe('Mentioned in Ropemaking, The Long Fog, The lamp room, Bram Holt, the Quay, Lamp Wardens and 1 more.');
    fireEvent.click(getByRole('button', { name: 'and 1 more' }));
    expect(words('mentions')).toContain('the Quay, Lamp Wardens and Session 1');
    expect(words('scenes')).toBe('Appears in the scene On the quay.');
  });

  it('lists what recordMentions lists', () => {
    const { container } = render(<RecordThreads campaign={campaign} recordId="ilsa" recordType="npc" />);
    const sentence = container.querySelector('[data-tie="mentions"]')?.textContent?.toLowerCase() ?? '';
    for (const entry of recordMentions(campaign, 'ilsa', 'npc')) expect(sentence).toContain(entry.name.toLowerCase());
  });

  it('says each promise still open to a person first, the sessions they were met in, and the notes on them', () => {
    const met = { id: 'e', type: 'npc-appearance', timestamp: '', content: 'Odo came.', taggedEntityIds: ['odo'] };
    const played = {
      ...campaign,
      sessionLogs: [
        { id: 'one', title: 'Session 1', status: 'completed', sessionDate: '2026-01-01', relatedPlotIds: [], structuredNotes: [met], looseEnds: 'Pay Odo Pell for the boat' },
        { id: 'two', title: 'Session 2', status: 'completed', sessionDate: '2026-01-08', relatedPlotIds: [], structuredNotes: [met], looseEnds: 'Pay Odo Pell for the boat' },
      ],
      npcs: campaign.npcs.map((npc) => (npc.id === 'odo' ? { ...npc, name: 'Odo Pell' } : npc)),
      notes: [{ id: 'n', title: 'The ferry', content: 'Odo Pell rows it.', tags: [] }],
    } as unknown as Campaign;
    const { container } = render(<RecordThreads campaign={played} recordId="odo" recordType="npc" />);
    expect([...container.querySelectorAll('p')].map((line) => line.textContent)).toEqual([
      'Still open from Session 1: Pay Odo Pell for the boat', 'Met in Session 2 and Session 1.', 'Mentioned in The ferry.',
    ]);
  });

  it('says which note a record was made from, apart from the notes that name it', () => {
    const notes = [
      { id: 'n1', title: 'Old module text', content: 'The lighthouse keeper sells oil.', madeRecordIds: ['bram'] },
      { id: 'n2', title: 'Who owes whom', content: 'Bram Holt owes the inn.' },
    ];
    const { container } = render(<RecordThreads campaign={{ ...campaign, notes } as unknown as Campaign} recordId="bram" recordType="npc" />);
    expect(container.querySelector('[data-tie="made-from"]')?.textContent).toBe('Made from the note Old module text.');
    expect(container.querySelector('[data-tie="mentions"]')?.textContent).toBe('Mentioned in Who owes whom.');
  });

  it('names the maps and the pictures the record is shown on, each in its own sentence', () => {
    const pins = [{ id: 'p', label: 'Where she sings', x: 4, y: 5, playersMaySee: false, target: { type: 'npc', id: 'ilsa' } }];
    const picture = (id: string, kind: string) => ({ id, kind, url: pictureUrl(id), pins });
    const locations = [
      { id: 'quay', name: 'The Quay', pictures: [picture('a', 'region-map')] },
      { id: 'coast', name: 'Saltmere', pictures: [picture('b', 'zone-map'), picture('c', 'view')] },
    ];
    const { container } = render(<RecordThreads campaign={{ ...campaign, locations } as unknown as Campaign} recordId="ilsa" recordType="npc" />);
    expect([...container.querySelectorAll('[data-tie="shown"]')].map((line) => line.textContent)).toEqual([
      'Shown on a map of Saltmere and the Quay.', 'Shown on a picture of Saltmere.',
    ]);
    expect(container.textContent).not.toContain('Where she sings');
  });

  it('says nothing for a record nobody mentions', () => {
    const { container } = render(<RecordThreads campaign={campaign} recordId="odo" recordType="npc" />);
    expect(container.querySelector('[data-tie="mentions"]')).toBeNull();
  });
});
