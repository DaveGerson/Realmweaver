// @vitest-environment jsdom
/** An item opens on what it is and what it hides; its 5.5e rules are folded until it has some. */
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Item } from '../../../types/index';
import { ConfirmDialogProvider } from '../../../hooks/useConfirmDialog';
import { ItemEditor } from '../../../components/editors/ItemEditor';
import { WAIT } from '../../helpers/waits';

const lens = (over: Partial<Item> = {}): Item => ({
  id: 'lens', name: 'The Storm Lens', description: 'A cracked lens.', rarity: 'rare', attunement: false, properties: '', ...over,
});
const CHARGED = { mechanics: { format: 'rw.item-5e/1', chargesMax: 7 } } as const;

function Page({ start }: { start: Item }) {
  const [item, setItem] = useState(start);
  return (
    <ConfirmDialogProvider>
      <ItemEditor item={item} onUpdate={(_, changes) => setItem(was => ({ ...was, ...changes }))} onDelete={vi.fn()} isMockMode />
      <button type="button" onClick={() => setItem(lens({ id: 'rope', name: 'Rope' }))}>Another item</button>
    </ConfirmDialogProvider>
  );
}

const charges = () => screen.queryByLabelText<HTMLInputElement>(/max charges/i);
const rules = () => within(screen.getByRole('region', { name: '5.5e Item Mechanics' }));
const fold = () => rules().getByRole('button', { name: /5\.5e Item Mechanics/ });

afterEach(cleanup);

describe('an item page', () => {
  it('has what the item is and hides before its rarity, and its empty rules folded', () => {
    const { container } = render(<Page start={lens()} />);
    const names = [...container.querySelectorAll('[name]')].map(field => field.getAttribute('name'));
    expect(names).toEqual(['name', 'description', 'hidden', 'properties', 'rarity', 'weight', 'value']);
    expect(charges()).toBeNull();
    expect(fold().textContent).toContain('Nothing set yet');
    fireEvent.click(fold());
    expect(charges()).toBeTruthy();
  });

  it('opens on rules it has, keeps them open when the last is cleared, and starts afresh on another item', () => {
    render(<Page start={lens(CHARGED)} />);
    expect(charges()!.value).toBe('7');
    fireEvent.change(charges()!, { target: { value: '' } });
    fireEvent.blur(charges()!);
    expect(fold().textContent).toContain('Nothing set yet');
    expect(charges()!.value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Another item' }));
    expect(charges()).toBeNull();
  });

  it('opens by itself when the AI fill brings rules', async () => {
    render(<Page start={lens({ properties: '7 charges, regains 1d6+1 expended charges daily at dawn.' })} />);
    expect(charges()).toBeNull();
    fireEvent.click(rules().getByRole('button', { name: /fill mechanics/i }));
    await waitFor(() => expect(charges()?.value).toBe('7'), WAIT);
  });
});
