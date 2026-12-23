// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PlayerCharacterImporter } from '@/components/generators/PlayerCharacterImporter';
import { readBuild } from '@/utils/build5e/readBuild';
import { readNativeSheet } from '@/utils/nativeSheet';

afterEach(cleanup);
function open() {
  const create = vi.fn();
  render(<PlayerCharacterImporter isMockMode onImport={vi.fn()} onPlayerCharacterCreated={create} />);
  return create;
}
it('creates a playable 2024 sheet explicitly from the SRD form', async () => {
  const create = open();
  fireEvent.click(screen.getByRole('tab', { name: 'New sheet' }));
  fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Vale' } });
  fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'Wizard' } });
  fireEvent.change(screen.getByLabelText('Level'), { target: { value: '5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create character' }));
  await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  expect(readBuild(create.mock.calls[0][0].mechanicalBuild)?.slots.map((s) => s.max)).toEqual([4, 3, 2]);
});
it.each(['blades-in-the-dark', 'kids-on-bikes', 'draw-steel'])(
  'starts %s directly without adding D&D mechanics',
  async (system) => {
    const create = open();
    fireEvent.click(screen.getByRole('tab', { name: 'New sheet' }));
    fireEvent.change(screen.getByLabelText('Game system'), { target: { value: system } });
    fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Alba' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create character' }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const pc = create.mock.calls[0][0];
    expect(pc.mechanicalBuild).toBeUndefined();
    expect(readNativeSheet(pc.nativeSheets[system])?.system).toBe(system);
  },
);

const publicSheet = {
  id: 1234,
  name: 'Juniper',
  classes: [{ level: 3, definition: { name: 'Wizard', hitDice: 6 } }],
  stats: [8, 14, 13, 16, 11, 10].map((value, index) => ({ id: index + 1, value })),
  baseHitPoints: 14,
  notes: { backstory: 'Winter voyage' },
};
afterEach(() => vi.unstubAllGlobals());

it('invalidates a local preview immediately when its source changes', async () => {
  const create = open();
  fireEvent.click(screen.getByRole('tab', { name: 'D&D Beyond' }));
  const input = screen.getByLabelText('Paste character JSON');
  fireEvent.change(input, { target: { value: JSON.stringify(publicSheet) } });
  fireEvent.click(screen.getByText('Preview JSON'));
  const save = await screen.findByRole('button', { name: 'Create from D&D Beyond' });
  fireEvent.change(input, { target: { value: '{}' } });
  expect(save.isConnected).toBe(false);
  expect(create).not.toHaveBeenCalled();
});
