// @vitest-environment jsdom
/**
 * Plan S8, editor routing: `PlayerCharacterEditor` opens the 5.5e sheet when the PC's
 * `mechanicalBuild` reads, the legacy editor when the PC has no build, and a notice (never the
 * legacy editor) when a build is stored but cannot be read. A PC with an unreadable build can
 * still be deleted from the notice.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { PlayerCharacter } from '../../../types/index';
import { sheetPc } from '../../fixtures/build5e/sheetBuild';

const storeState = { campaigns: [], activeCampaignId: null, saveStatus: 'idle', lastSavedAt: null, appStatus: 'editing' };
vi.mock('@/services/campaignService', () => ({
  campaignService: {
    subscribe: () => () => {},
    getState: () => storeState,
    getActiveCampaign: () => undefined,
  },
}));

const { PlayerCharacterEditor } = await import('../../../components/editors/PlayerCharacterEditor');
const { ConfirmDialogProvider } = await import('../../../hooks/useConfirmDialog');

afterEach(cleanup);

function renderEditor(pc: PlayerCharacter, handlers: { onUpdate?: () => void; onDelete?: (id: string) => void } = {}) {
  return render(
    <ConfirmDialogProvider>
      <PlayerCharacterEditor pc={pc} onUpdate={handlers.onUpdate ?? (() => {})} onDelete={handlers.onDelete ?? (() => {})} />
    </ConfirmDialogProvider>,
  );
}

describe('PlayerCharacterEditor routing', () => {
  it('opens the 5.5e sheet for a PC whose build reads', () => {
    renderEditor(sheetPc());
    expect(screen.getByRole('tablist', { name: 'Character sheet sections' })).toBeTruthy();
    expect(screen.queryByText('Social Traits')).toBeNull();
  });

  it('keeps the legacy editor for a PC with no build', () => {
    renderEditor(sheetPc(null));
    expect(screen.getByText('Social Traits')).toBeTruthy();
    expect(screen.queryByRole('tablist', { name: 'Character sheet sections' })).toBeNull();
  });

  it('treats a null build as no build', () => {
    const pc = { ...sheetPc(null), mechanicalBuild: null } as unknown as PlayerCharacter;
    renderEditor(pc);
    expect(screen.getByText('Social Traits')).toBeTruthy();
  });

  it('shows a notice, not the legacy editor, when a stored build cannot be read', () => {
    const pc = { ...sheetPc(null), mechanicalBuild: { format: 'rw.pc-build-5e/9' } } as unknown as PlayerCharacter;
    renderEditor(pc);
    expect(screen.getByRole('alert').textContent).toMatch(/5\.5e sheet/);
    expect(screen.getByRole('alert').textContent).toMatch(/has not been changed or deleted/i);
    expect(screen.queryByText('Social Traits')).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('shows the same notice for a build that is not even an object', () => {
    const pc = { ...sheetPc(null), mechanicalBuild: 'garbage' } as unknown as PlayerCharacter;
    renderEditor(pc);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText('Social Traits')).toBeNull();
  });

  it('still lets the owner delete a character whose build cannot be read', async () => {
    const onDelete = vi.fn();
    const pc = { ...sheetPc(null), mechanicalBuild: { format: 'nope' } } as unknown as PlayerCharacter;
    renderEditor(pc, { onDelete });
    fireEvent.click(screen.getByRole('button', { name: /Delete Character/ }));
    expect(await screen.findByText('Are you sure you want to delete Test Wizard?')).toBeTruthy();
    fireEvent.click(screen.getByText('Confirm'));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith('pc-sheet-1'));
  });

  it('opens another character\'s sheet fresh when the same editor is given a new PC', () => {
    const { rerender } = renderEditor(sheetPc());
    fireEvent.click(screen.getByRole('tab', { name: 'Spells' }));
    expect(screen.getByRole('tab', { name: 'Spells' }).getAttribute('aria-selected')).toBe('true');
    rerender(
      <ConfirmDialogProvider>
        <PlayerCharacterEditor pc={{ ...sheetPc(), id: 'pc-other' }} onUpdate={() => {}} onDelete={() => {}} />
      </ConfirmDialogProvider>,
    );
    expect(screen.getByRole('tab', { name: 'Sheet' }).getAttribute('aria-selected')).toBe('true');
  });
});
