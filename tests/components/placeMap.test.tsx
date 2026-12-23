// @vitest-environment jsdom
/**
 * SPEC: a lazy GM opens "Region maps" in the World Graph and sees who holds what, how the places join, whose lair one
 * is and where the party has been. Each layer is off until it is switched on, reads the records as they are now, and
 * says in the list all that the map shows. Nothing is written on the picture.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Campaign, Location } from '@/types/index';
import { pictureUrl } from '../helpers/records';

vi.mock('@/services/aiService', () => ({}));
const { WorldGraphView } = await import('@/components/visualizers/WorldGraphView');

afterEach(cleanup);

const pin = (id: string, type: string, x = 10, label = '') => ({ id: `p-${id}`, label, x, y: 20, playersMaySee: false, target: { type, id } });
const map = (id: string, caption: string | undefined, ...pins: unknown[]) => ({ id, kind: 'region-map', url: pictureUrl(id), caption, pins });
const way = (to: string) => ({ id: `w-${to}`, targetLocationId: to, description: '' });
const place = (id: string, name: string, more: object = {}) => ({ id, name, description: '', secrets: '', history: [], subLocationIds: [], ...more }) as Location;
const moved = (...ids: string[]) => ids.map((id) => ({ id: `m-${id}`, type: 'scene-transition', stageEvent: 'move', timestamp: '', content: '', taggedEntityIds: [id] }));
const session = (id: string, title: string, sessionDate: string, structuredNotes: object[], status = 'completed') => ({ id, title, status, sessionDate, structuredNotes, encounterLog: [] });

const coast = map('coast', 'The Saltmere coast',
  pin('harbour', 'location', 10), pin('keep', 'location', 40), pin('marsh', 'location', 70, 'The reeds'), pin('odo', 'npc', 90), pin('burnt', 'location', 95, 'The mill'));
const campaign = {
  id: 'salt', title: 'The Salt Debt',
  npcs: [{ id: 'odo', name: 'Odo Pell', relationships: [] }, { id: 'widow', name: 'The Reed Widow', relationships: [] }],
  factions: [{ id: 'wardens', name: 'The Lamp Wardens', memberIds: [] }, { id: 'runners', name: 'The Tide Runners', memberIds: [] }],
  locations: [
    place('harbour', 'The Harbour', { controllingFactionId: 'wardens', connections: [way('keep'), way('far')], pictures: [coast] }),
    place('keep', 'Carrow Keep', { controllingFactionId: 'disbanded' }),
    place('marsh', 'The Reed Marsh', { connections: [way('keep')], lair: { of: 'widow' } }),
    place('far', 'Farreach'),
  ],
  sessionLogs: [
    session('two', 'Session 2', '2026-02-08', moved('marsh')),
    session('one', 'Session 1', '2026-02-01', moved('harbour', 'far', 'marsh')),
    session('three', 'Session 3', '2026-02-15', moved('keep'), 'planned'),
  ],
  items: [], adventures: [], articles: [], plots: [], notes: [], playerCharacters: [], secrets: [],
} as unknown as Campaign;

function openMaps(shown: Campaign = campaign, onNodeSelect = vi.fn()) {
  const view = render(<WorldGraphView campaign={shown} onNodeSelect={onNodeSelect} />);
  fireEvent.click(screen.getByRole('button', { name: 'Region maps' }));
  return { ...view, onNodeSelect };
}
const flip = (layer: string) => fireEvent.click(screen.getByRole('checkbox', { name: layer }));
const rows = () => within(screen.getByRole('list')).getAllByRole('button').map((row) => row.querySelector('span:last-child')?.textContent);
const row = (name: string) => within(screen.getByRole('list')).getByRole('button', { name: new RegExp(`^${name}`) });
const onMap = (name: string) => screen.getByRole('button', { name: new RegExp(`^Pin \\d+: ${name}`) });
const lines = (layer: string) => document.querySelectorAll(`[data-layer="${layer}"] line`).length / 2;

describe('the layers over a region map', () => {
  it('are off until the GM switches them on, and the pins are there without them', () => {
    openMaps();
    expect(screen.getByRole('heading', { name: 'The Saltmere coast' })).toBeTruthy();
    expect(screen.getAllByRole('checkbox').filter((box) => (box as HTMLInputElement).checked)).toEqual([]);
    expect(rows()).toEqual(['The Harbour', 'Carrow Keep', 'The reeds', 'Odo Pell', 'The mill']);
    expect([lines('ways'), lines('visits')]).toEqual([0, 0]);
  });

  it('say who holds each place, and follow the record when the harbour changes hands', () => {
    const { rerender } = openMaps();
    flip('Who holds each place');
    expect(row('The Harbour').textContent).toContain('Held by the Lamp Wardens');
    // A faction that is gone holds nothing. What is no place of the campaign says nothing of a holder.
    expect(row('Carrow Keep').textContent).toContain('No holder written');
    expect([row('Odo Pell').textContent, row('The mill').textContent].join()).not.toMatch(/holder|Held/);

    const taken = { ...campaign, locations: campaign.locations.map((at) => (at.id === 'harbour' ? { ...at, controllingFactionId: 'runners' } : at)) };
    rerender(<WorldGraphView campaign={taken} onNodeSelect={vi.fn()} />);
    expect(row('The Harbour').textContent).toContain('Held by the Tide Runners');
    expect(onMap('The Harbour').getAttribute('aria-label')).toContain('Held by the Tide Runners');
    expect(taken.locations[0].pictures).toEqual(campaign.locations[0].pictures);
  });

  it('say every way a place has, draw the ones whose both ends are on the map, and hear of one from its other end', () => {
    openMaps();
    flip('Ways between places');
    expect(row('The Harbour').textContent).toContain('Ways to Carrow Keep and Farreach');
    expect(row('Carrow Keep').textContent).toContain('Reached from the Harbour and the Reed Marsh');
    expect(lines('ways')).toBe(2);
  });

  it('say whose lair a place is', () => {
    openMaps();
    flip('Lairs');
    expect(rows()).toEqual(['The Harbour', 'Carrow Keep', 'The reedsLair of the Reed Widow', 'Odo Pell', 'The mill']);
  });

  it('say the played sessions the party came to a place in, oldest first, and join the places in that order', () => {
    openMaps();
    flip('Where the party has been');
    expect(rows()).toEqual(['The HarbourThe party came here in Session 1', 'Carrow Keep', 'The reedsThe party came here in Session 1 and Session 2', 'Odo Pell', 'The mill']);
    expect(lines('visits')).toBe(1);
  });
});

describe('a pin on a region map', () => {
  it('is picked out on the map and in the list from either, and opens the record it marks', () => {
    const { onNodeSelect } = openMaps();
    flip('Lairs');
    fireEvent.click(row('The reeds'));
    expect(onMap('The reeds').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('status').textContent).toBe('The reeds. Lair of the Reed Widow.');
    fireEvent.click(onMap('Odo Pell'));
    expect([row('Odo Pell').getAttribute('aria-pressed'), row('The reeds').getAttribute('aria-pressed')]).toEqual(['true', 'false']);
    fireEvent.click(screen.getByRole('button', { name: 'Open Odo Pell' }));
    expect(onNodeSelect).toHaveBeenLastCalledWith('npc', 'odo');
    fireEvent.click(screen.getByRole('button', { name: 'Edit pins on its page' }));
    expect(onNodeSelect).toHaveBeenLastCalledWith('location', 'harbour');
  });

  it('that marks something gone has nothing to open', () => {
    openMaps();
    fireEvent.click(row('The mill'));
    expect(screen.queryByRole('button', { name: /^Open / })).toBeNull();
  });
});

describe('which map', () => {
  it('is the GM\'s choice among the region maps, and keeps the layers that are on', () => {
    const second = place('far', 'Farreach', { controllingFactionId: 'runners', pictures: [{ ...map('plan', 'The inner ward'), kind: 'zone-map' }, map('north', undefined, pin('far', 'location'))] });
    openMaps({ ...campaign, locations: [...campaign.locations.slice(0, 3), second] });
    flip('Who holds each place');
    const choice = screen.getByRole('combobox', { name: 'Which map?' });
    expect(within(choice).getAllByRole('option').map(({ textContent }) => textContent)).toEqual(['The Saltmere coast', 'Region map of Farreach']);
    fireEvent.change(choice, { target: { value: within(choice).getByRole<HTMLOptionElement>('option', { name: 'Region map of Farreach' }).value } });
    expect(rows()).toEqual(['FarreachHeld by the Tide Runners']);
  });

  it('is asked for where there is none', () => {
    openMaps({ ...campaign, locations: [place('far', 'Farreach')] });
    expect(screen.getByText(/No place has a region map yet/)).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});
