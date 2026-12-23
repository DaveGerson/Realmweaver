// @vitest-environment jsdom
/** A faction's headquarters is chosen on Overview, beside the places it already holds, and only by a press. */
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Faction, Location } from '../../../types/index';
import { location } from '../../helpers/records';
import { ConfirmDialogProvider } from '../../../hooks/useConfirmDialog';
import { FactionEditor } from '../../../components/editors/FactionEditor';

const WATCH: Faction = { id: 'watch', name: 'Lantern Watch', description: '', goals: '', memberIds: [] };
const held = (id: string, name: string, by = 'watch'): Location => location(id, { name, controllingFactionId: by });

const onUpdate = vi.fn<(id: string, changes: Partial<Faction>) => void>();
function Page({ start = WATCH, places }: { start?: Faction; places: Location[] }) {
  const [faction, setFaction] = useState(start);
  return (
    <ConfirmDialogProvider>
      <FactionEditor
        faction={faction} allNpcs={[]} allLocations={places} onDelete={vi.fn()} isMockMode
        onUpdate={(id, changes) => { onUpdate(id, changes); setFaction(was => ({ ...was, ...changes })); }}
      />
    </ConfirmDialogProvider>
  );
}

const seat = () => screen.getByLabelText<HTMLSelectElement>('Headquarters');
const offers = () => screen.queryAllByRole('button', { name: /make it their headquarters/i });

afterEach(() => {
  cleanup();
  onUpdate.mockClear();
});

describe("a faction's headquarters on Overview", () => {
  it('offers a place it holds, and is set only when pressed', () => {
    render(<Page places={[held('tower', 'Vantreil Tower'), held('gate', 'The Gate', 'guild')]} />);
    expect(seat().value).toBe('');
    expect(offers()).toHaveLength(1);
    expect(screen.getByText(/they hold vantreil tower/i)).toBeTruthy();
    expect(onUpdate).not.toHaveBeenCalled();

    fireEvent.click(offers()[0]);
    expect(onUpdate.mock.calls).toEqual([['watch', { headquartersLocationId: 'tower' }]]);
    expect(seat().value).toBe('tower');
    expect(offers()).toHaveLength(0);
    expect(document.activeElement).toBe(seat());
  });

  it('says nothing more when it has one, or holds nothing, and offers a few at most', () => {
    const many = ['a', 'b', 'c', 'd', 'e'].map(id => held(id, `Hold ${id}`));
    const { unmount } = render(<Page start={{ ...WATCH, headquartersLocationId: 'a' }} places={many} />);
    expect(offers()).toHaveLength(0);
    unmount();
    const none = render(<Page places={[held('gate', 'The Gate', 'guild')]} />);
    expect(offers()).toHaveLength(0);
    none.unmount();
    render(<Page places={many} />);
    expect(offers()).toHaveLength(3);
  });
});
