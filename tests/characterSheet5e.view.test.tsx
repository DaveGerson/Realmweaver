// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { PlayerCharacter } from '../types/index';
import type { MechanicalBuild } from '../types/MechanicalBuild';
import { sheetPc } from './fixtures/build5e/sheetBuild';

const storeState = {
  campaigns: [],
  activeCampaignId: null,
  saveStatus: 'idle',
  lastSavedAt: null,
  appStatus: 'editing',
};

vi.mock('@/services/campaignService', () => ({
  campaignService: {
    subscribe: () => () => {},
    getState: () => storeState,
    getActiveCampaign: () => undefined,
  },
}));

const { CharacterSheet5e } = await import('../components/editors/characterSheet/CharacterSheet5e');
const { ConfirmDialogProvider } = await import('../hooks/useConfirmDialog');

afterEach(cleanup);

function renderSheet(
  pc: PlayerCharacter = sheetPc(),
  build: MechanicalBuild = pc.mechanicalBuild as MechanicalBuild,
  props: Partial<React.ComponentProps<typeof CharacterSheet5e>> = {},
) {
  const onUpdate = vi.fn();
  const onDelete = vi.fn();
  return render(
    <ConfirmDialogProvider>
      <CharacterSheet5e pc={pc} build={build} onUpdate={onUpdate} onDelete={onDelete} {...props} />
    </ConfirmDialogProvider>,
  );
}

describe('CharacterSheet5e — Combat vitals strip and responsive tab state', () => {
  it('does not invent a movement speed when the imported sheet has none', () => {
    const pc = sheetPc();
    const build = { ...(pc.mechanicalBuild as MechanicalBuild), speed: '' };
    renderSheet(pc, build);
    const strip = screen.getByRole('group', { name: 'Combat vitals' });
    expect(within(strip).queryByText('Speed 30 ft.')).toBeNull();
    expect(within(strip).getByText('Speed not recorded')).toBeTruthy();
  });

  it('treats whitespace-only speed as not recorded in embedded buildOnly live-sheet mode and updates when edited', () => {
    const pc = sheetPc();
    const build = { ...(pc.mechanicalBuild as MechanicalBuild), speed: '   ' };
    renderSheet(pc, build, { embedded: true, buildOnly: true });
    const strip = screen.getByRole('group', { name: 'Combat vitals' });
    expect(within(strip).queryByText('Speed 30 ft.')).toBeNull();
    expect(within(strip).getByText('Speed not recorded')).toBeTruthy();

    const speedInput = screen.getByLabelText('Speed');
    fireEvent.change(speedInput, { target: { value: '35 ft.' } });
    fireEvent.blur(speedInput);
    expect(within(strip).getByText('Speed 35 ft.')).toBeTruthy();
    expect(within(strip).queryByText('Speed not recorded')).toBeNull();
  });

  it('renders the top Combat vitals summary strip above the tab bar so AC, Initiative, Speed, and HP remain visible on Spells and Inventory tabs', () => {
    renderSheet();

    const vitalsStrip = screen.getByRole('group', { name: 'Combat vitals' });
    const tablist = screen.getByRole('tablist', { name: 'Character sheet sections' });

    // Vitals strip precedes the tab bar in document order
    expect(
      vitalsStrip.compareDocumentPosition(tablist) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const assertVitalsVisible = () => {
      const strip = screen.getByRole('group', { name: 'Combat vitals' });
      expect(within(strip).getByText('AC 12')).toBeTruthy();
      expect(within(strip).getByText('22 HP')).toBeTruthy();
      expect(within(strip).getByText('Init +2')).toBeTruthy();
      expect(within(strip).getByText('Prof +2')).toBeTruthy();
      expect(within(strip).getByText('Speed 30 ft.')).toBeTruthy();
    };

    assertVitalsVisible();

    // Switch to Spells tab — Combat vitals remain mounted and visible above the tab bar
    fireEvent.click(within(tablist).getByRole('tab', { name: 'Spells' }));
    expect(within(tablist).getByRole('tab', { name: 'Spells' }).getAttribute('aria-selected')).toBe('true');
    assertVitalsVisible();

    // Switch to Inventory tab — Combat vitals remain mounted and visible above the tab bar
    fireEvent.click(within(tablist).getByRole('tab', { name: 'Inventory' }));
    expect(within(tablist).getByRole('tab', { name: 'Inventory' }).getAttribute('aria-selected')).toBe('true');
    assertVitalsVisible();
  });

  it('preserves active tab and filter state across <48rem <-> >=48rem media query transitions', () => {
    let matchesDesktop = false;
    const listeners = new Set<(e: MediaQueryListEvent) => void>();
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('48rem') || query.includes('768px') ? matchesDesktop : false,
      media: query,
      onchange: null,
      addListener: (cb: (e: MediaQueryListEvent) => void) => listeners.add(cb),
      removeListener: (cb: (e: MediaQueryListEvent) => void) => listeners.delete(cb),
      addEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) => listeners.add(cb),
      removeEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) => listeners.delete(cb),
      dispatchEvent: () => true,
    }));

    const triggerViewportTransition = (desktop: boolean) => {
      matchesDesktop = desktop;
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: desktop ? 1440 : 390 });
      for (const listener of listeners) {
        listener({ matches: desktop, media: '(min-width: 48rem)' } as MediaQueryListEvent);
      }
      fireEvent(window, new Event('resize'));
    };

    try {
      triggerViewportTransition(false); // <48rem (390px)
      renderSheet();

      const tablist = screen.getByRole('tablist', { name: 'Character sheet sections' });
      fireEvent.click(within(tablist).getByRole('tab', { name: 'Spells' }));
      expect(within(tablist).getByRole('tab', { name: 'Spells' }).getAttribute('aria-selected')).toBe('true');

      const preparedToggle = screen.getByRole('button', { name: 'Prepared only' });
      fireEvent.click(preparedToggle);
      expect(preparedToggle.getAttribute('aria-pressed')).toBe('true');

      // Transition <48rem -> >=48rem -> <48rem
      triggerViewportTransition(true);
      expect(within(tablist).getByRole('tab', { name: 'Spells' }).getAttribute('aria-selected')).toBe('true');
      expect(screen.getByRole('button', { name: 'Prepared only' }).getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByRole('group', { name: 'Combat vitals' }).textContent).toContain('AC 12');

      triggerViewportTransition(false);
      expect(within(tablist).getByRole('tab', { name: 'Spells' }).getAttribute('aria-selected')).toBe('true');
      expect(screen.getByRole('button', { name: 'Prepared only' }).getAttribute('aria-pressed')).toBe('true');
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
