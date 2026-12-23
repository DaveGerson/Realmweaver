// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SceneLinkReview } from '@/components/common/SceneLinkReview';
import { createDefaultScene } from '@/utils/entityUtils';

afterEach(cleanup);

it('finds an off-page name by alias and preserves unrelated mentions when adding cast', () => {
  const onChange = vi.fn();
  const roster = {
    npcs: [{ id: 'bard', name: 'Rena', aliases: ['Redcap'] }],
    locations: Array.from({ length: 12 }, (_, n) => ({ id: 'dock' + n, name: 'Jetty ' + n })),
    plots: [{ id: 'toll', title: 'Missing toll' }],
  };
  const scene = {
    ...createDefaultScene(), locationId: 'dock3', mentionedEntityIds: ['toll', 'other'],
  };
  render(<SceneLinkReview scene={scene} roster={roster} onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: /Scene links/ }));
  expect(screen.queryByText('Rena')).toBeNull();
  const plot = screen.getByRole('combobox', { name: /Missing toll/ });
  expect(within(plot).getAllByRole('option').map(o => o.textContent)).toEqual(['No link', 'Mention only']);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'redcap' } });
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole('combobox', { name: /Rena/ }), { target: { value: 'cast' } });
  expect(onChange).toHaveBeenCalledWith({
    npcIds: ['bard'], locationId: 'dock3', mentionedEntityIds: ['toll', 'other'],
  });
});

it('keeps the cast and place independent when imported records share an ID', () => {
  const onChange = vi.fn();
  const roster = {
    npcs: [{ id: 'one', name: 'Rena' }],
    locations: [{ id: 'one', name: 'Old Quay' }],
  };
  const scene = { ...createDefaultScene(), npcIds: ['one'], locationId: 'one' };
  render(<SceneLinkReview scene={scene} roster={roster} onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: /Scene links/ }));
  expect(screen.queryByRole('option', { name: 'Mention only' })).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: /Rena/ }), { target: { value: 'none' } });
  expect(onChange).toHaveBeenLastCalledWith({ npcIds: [], locationId: 'one', mentionedEntityIds: undefined });
  fireEvent.change(screen.getByRole('combobox', { name: /Old Quay/ }), { target: { value: 'none' } });
  expect(onChange).toHaveBeenLastCalledWith({ npcIds: ['one'], locationId: undefined, mentionedEntityIds: undefined });
});

/** The scene as the GM's page holds it: every change the review makes comes back as the scene. */
function LiveReview({ start, roster }: {
  start: Partial<ReturnType<typeof createDefaultScene>>;
  roster: React.ComponentProps<typeof SceneLinkReview>['roster'];
}) {
  const [scene, setScene] = React.useState({ ...createDefaultScene(), ...start });
  return (
    <SceneLinkReview
      scene={scene}
      roster={roster}
      onChange={links => setScene(prev => ({ ...prev, ...links }))}
    />
  );
}

const openReview = () => fireEvent.click(screen.getByRole('button', { name: /Scene links/ }));
const bulkButton = () => screen.queryByRole('button', { name: /^Link \d+ clear names? as (a mention|mentions)$/ });

it('links clear names as mentions only, and keeps shared names separate and unlinked', () => {
  const onChange = vi.fn();
  const roster = {
    npcs: [
      { id: 'npc-rena', name: 'Rena' },
      { id: 'npc-marcus-1', name: 'Marcus', description: 'Harbor watchman' },
      { id: 'npc-marcus-2', name: 'Marcus', description: 'Smuggler captain' },
    ],
    locations: [{ id: 'loc-quay', name: 'Old Quay' }],
    factions: [{ id: 'fac-iron', name: 'Iron Circle' }],
  };
  const scene = {
    ...createDefaultScene(),
    title: 'Midnight handoff',
    readAloudText: 'Rena waits at Old Quay with a coded note from the Iron Circle. Marcus watches from the pier.',
    npcIds: [],
    locationId: undefined,
    mentionedEntityIds: ['existing-mention'],
  };

  render(<SceneLinkReview scene={scene} roster={roster} onChange={onChange} />);
  openReview();

  const sharedGroup = screen.getByRole('group', { name: /Shared names/i });
  expect(within(sharedGroup).getByRole('combobox', { name: /Marcus #1/ })).toHaveProperty('value', 'none');
  expect(within(sharedGroup).getByRole('combobox', { name: /Marcus #2/ })).toHaveProperty('value', 'none');
  expect(within(sharedGroup).queryByRole('combobox', { name: /Rena/ })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Link 3 clear names as mentions' }));
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledWith({
    npcIds: [],
    locationId: undefined,
    mentionedEntityIds: ['existing-mention', 'npc-rena', 'loc-quay', 'fac-iron'],
  });
});

it('leaves ordinary words that happen to be names out of the bulk action, for the GM to pick', () => {
  const onChange = vi.fn();
  const roster = {
    npcs: [{ id: 'hope', name: 'Hope' }, { id: 'dawn', name: 'Dawn' }, { id: 'rena', name: 'Rena' }],
    locations: [],
  };
  const words = 'The villagers hope the keep will hold until dawn.';
  const { rerender } = render(
    <SceneLinkReview scene={{ ...createDefaultScene(), readAloudText: words }} roster={roster} onChange={onChange} />,
  );
  openReview();
  expect(bulkButton()).toBeNull();
  expect(screen.getByRole('combobox', { name: /Hope/ })).toHaveProperty('value', 'none');

  rerender(
    <SceneLinkReview
      scene={{ ...createDefaultScene(), readAloudText: `${words} Rena keeps watch.` }}
      roster={roster} onChange={onChange}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Link 1 clear name as a mention' }));
  expect(onChange).toHaveBeenCalledWith({ npcIds: [], locationId: undefined, mentionedEntityIds: ['rena'] });
});

it('never puts someone on stage or picks the place, even when only the departure town is clear', () => {
  const onChange = vi.fn();
  const roster = {
    npcs: [{ id: 'king', name: 'King Aldous' }],
    locations: [
      { id: 'departure', name: 'Westmarch' },
      { id: 'ford-1', name: 'Stoneford' },
      { id: 'ford-2', name: 'Stoneford' },
    ],
  };
  const scene = {
    ...createDefaultScene(),
    readAloudText: 'The party leaves Westmarch and reaches Stoneford, where King Aldous was buried a century ago.',
  };
  render(<SceneLinkReview scene={scene} roster={roster} onChange={onChange} />);
  openReview();
  fireEvent.click(screen.getByRole('button', { name: 'Link 2 clear names as mentions' }));
  expect(onChange).toHaveBeenCalledWith({
    npcIds: [], locationId: undefined, mentionedEntityIds: ['king', 'departure'],
  });
});

it('offers no bulk action when only ambiguous shared-name suggestions exist', () => {
  const onChange = vi.fn();
  const roster = {
    npcs: [
      { id: 'npc-marcus-1', name: 'Marcus', description: 'Harbor watchman' },
      { id: 'npc-marcus-2', name: 'Marcus', description: 'Smuggler captain' },
    ],
    locations: [],
  };
  const scene = {
    ...createDefaultScene(),
    readAloudText: 'Marcus steps out of the fog.',
  };

  render(<SceneLinkReview scene={scene} roster={roster} onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: /Scene links/ }));

  expect(bulkButton()).toBeNull();
  const sharedGroup = screen.getByRole('group', { name: /Shared names/i });
  expect(within(sharedGroup).getAllByRole('combobox')).toHaveLength(2);
  expect(onChange).not.toHaveBeenCalled();
});

it('keeps the cast and the place the GM already chose when linking mentions', () => {
  const onChange = vi.fn();
  const roster = {
    npcs: [{ id: 'npc-rena', name: 'Rena' }, { id: 'npc-ilse', name: 'Ilse' }],
    locations: [{ id: 'loc-tavern', name: 'Rust Lantern' }, { id: 'loc-quay', name: 'Old Quay' }],
  };
  const scene = {
    ...createDefaultScene(),
    npcIds: ['npc-ilse'],
    locationId: 'loc-tavern',
    readAloudText: 'Rena tells Ilse about the ambush at Old Quay.',
  };
  render(<SceneLinkReview scene={scene} roster={roster} onChange={onChange} />);
  openReview();
  fireEvent.click(screen.getByRole('button', { name: 'Link 2 clear names as mentions' }));
  expect(onChange).toHaveBeenCalledWith({
    npcIds: ['npc-ilse'], locationId: 'loc-tavern', mentionedEntityIds: ['npc-rena', 'loc-quay'],
  });
});

it('casting, choosing the place and picking a shared name stay per-row choices after the bulk action', () => {
  const roster = {
    npcs: [
      { id: 'npc-rena', name: 'Rena' },
      { id: 'npc-marcus-1', name: 'Marcus', description: 'Harbor watchman' },
      { id: 'npc-marcus-2', name: 'Marcus', description: 'Smuggler captain' },
    ],
    locations: [{ id: 'loc-quay', name: 'Old Quay' }],
  };
  render(<LiveReview roster={roster} start={{ title: 'Pier parley', readAloudText: 'Rena meets Marcus at Old Quay.' }} />);
  openReview();

  fireEvent.click(screen.getByRole('button', { name: 'Link 2 clear names as mentions' }));
  expect(screen.getByRole('combobox', { name: /Rena/ })).toHaveProperty('value', 'mention');
  expect(screen.getByRole('combobox', { name: /Old Quay/ })).toHaveProperty('value', 'mention');
  expect(screen.getByRole('combobox', { name: /Marcus #1/ })).toHaveProperty('value', 'none');
  expect(screen.getByRole('combobox', { name: /Marcus #2/ })).toHaveProperty('value', 'none');

  fireEvent.change(screen.getByRole('combobox', { name: /Rena/ }), { target: { value: 'cast' } });
  fireEvent.change(screen.getByRole('combobox', { name: /Old Quay/ }), { target: { value: 'location' } });
  fireEvent.change(screen.getByRole('combobox', { name: /Marcus #2/ }), { target: { value: 'cast' } });

  expect(screen.getByRole('combobox', { name: /Rena/ })).toHaveProperty('value', 'cast');
  expect(screen.getByRole('combobox', { name: /Old Quay/ })).toHaveProperty('value', 'location');
  expect(screen.getByRole('combobox', { name: /Marcus #2/ })).toHaveProperty('value', 'cast');
  expect(screen.getByRole('combobox', { name: /Marcus #1/ })).toHaveProperty('value', 'none');
  // Marcus #1 still shares his name, so nothing is left for the bulk action.
  expect(bulkButton()).toBeNull();
});

it('does not offer a name again after the GM sets it back to No link, while the panel is open', () => {
  const roster = {
    npcs: [{ id: 'npc-rena', name: 'Rena' }],
    locations: [{ id: 'loc-quay', name: 'Old Quay' }],
  };
  render(<LiveReview roster={roster} start={{ readAloudText: 'Rena waits at Old Quay.' }} />);
  openReview();
  fireEvent.click(screen.getByRole('button', { name: 'Link 2 clear names as mentions' }));
  fireEvent.change(screen.getByRole('combobox', { name: /Rena/ }), { target: { value: 'none' } });
  expect(bulkButton()).toBeNull();

  // Picking a link again and undoing it is the same answer.
  fireEvent.change(screen.getByRole('combobox', { name: /Rena/ }), { target: { value: 'cast' } });
  fireEvent.change(screen.getByRole('combobox', { name: /Rena/ }), { target: { value: 'none' } });
  expect(bulkButton()).toBeNull();

  // Closing the panel ends it: a fresh look starts over.
  openReview();
  openReview();
  expect(screen.getByRole('button', { name: 'Link 1 clear name as a mention' })).toBeTruthy();
});

it('clears the search box on Escape without consuming Escape when already empty', () => {
  const roster = {
    npcs: [{ id: 'bard', name: 'Rena', aliases: ['Redcap'] }],
    locations: Array.from({ length: 12 }, (_, n) => ({ id: 'dock' + n, name: 'Jetty ' + n })),
  };
  const scene = createDefaultScene();

  render(<SceneLinkReview scene={scene} roster={roster} onChange={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /Scene links/ }));

  const searchbox = screen.getByRole('searchbox', { name: /Find another name/i });
  fireEvent.change(searchbox, { target: { value: 'redcap' } });
  expect(searchbox).toHaveProperty('value', 'redcap');

  const clearEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  fireEvent(searchbox, clearEvent);
  expect(clearEvent.defaultPrevented).toBe(true);
  expect(searchbox).toHaveProperty('value', '');

  const bubbleEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  fireEvent(searchbox, bubbleEvent);
  expect(bubbleEvent.defaultPrevented).toBe(false);
});

it('leaves a record out of the bulk action when a mention cannot tell it from another with its ID', () => {
  const roster = {
    npcs: [{ id: 'shared-1', name: 'Rena' }],
    locations: [{ id: 'shared-1', name: 'Old Quay' }],
    factions: [{ id: 'fac-iron', name: 'Iron Circle' }],
  };
  const onChange = vi.fn();
  const scene = { ...createDefaultScene(), readAloudText: 'Rena talks about Old Quay and the Iron Circle.' };
  render(<SceneLinkReview scene={scene} roster={roster} onChange={onChange} />);
  openReview();
  fireEvent.click(screen.getByRole('button', { name: 'Link 1 clear name as a mention' }));
  expect(onChange).toHaveBeenCalledWith({ npcIds: [], locationId: undefined, mentionedEntityIds: ['fac-iron'] });
});
