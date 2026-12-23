// @vitest-environment jsdom
/**
 * EntityLink: an entity's name on the GM's authoring pages, and the quick card it opens. A mouse
 * hover opens a popover by the link and leaving closes it; a click pins it. Below 768 px the card is
 * a bottom sheet whose backdrop covers the link, so hover never opens or closes it (the same rule as
 * the story's name cards, `useHoverCard`'s `isSheet`). Invented names.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const CAMPAIGN = {
  id: 'c1',
  title: 'Ashfall',
  npcs: [{ id: 'npc-vex', name: 'Captain Vex', description: 'A grizzled dock captain.', relationships: [], history: [] }],
  locations: [], factions: [], items: [], adventures: [], articles: [], plots: [],
  sessionLogs: [], playerCharacters: [], notes: [], scenes: [],
};

vi.mock('@/services/campaignService', () => ({
  campaignService: {
    getActiveCampaign: () => CAMPAIGN,
    isPinned: () => false,
    pinEntity: vi.fn(),
    unpinEntity: vi.fn(),
    updateNpc: vi.fn(),
  },
}));

import { DialogShell } from '@/components/common/DialogShell';
import { EntityLink } from '@/components/common/EntityLink';
import { RecordLink } from '@/components/editors/record/RecordLink';
import { campaignService } from '@/services/campaignService';

const CARD_NAME = 'Quick info: Captain Vex';

function renderLink() {
  render(
    <p>
      The <EntityLink entityType="npc" entityId="npc-vex" label="Captain Vex" onNavigate={vi.fn()} /> waits.
    </p>,
  );
  return screen.getByRole('button', { name: 'Show quick info for Captain Vex' });
}

function atWidth(width: number, run: () => void) {
  const before = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  try {
    run();
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: before });
  }
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('EntityLink', () => {
  it('on a desktop, a mouse hover opens the card and leaving the link closes it again', () => {
    vi.useFakeTimers();
    atWidth(1280, () => {
      const link = renderLink();
      fireEvent.pointerEnter(link, { pointerType: 'mouse' });
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(screen.getByRole('dialog', { name: CARD_NAME }).getAttribute('aria-modal')).toBe('false');
      fireEvent.pointerLeave(link, { pointerType: 'mouse' });
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('on a phone, a mouse resting on the link neither opens the sheet nor opens it again once closed', () => {
    // The sheet's backdrop covers the link, so the browser says the mouse left it as the sheet
    // opens and came back as it closes: hover-driven, the sheet opened again 200 ms after Escape.
    vi.useFakeTimers();
    atWidth(390, () => {
      const link = renderLink();
      fireEvent.pointerEnter(link, { pointerType: 'mouse' });
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(screen.queryByRole('dialog')).toBeNull();
      fireEvent.click(link);
      const sheet = screen.getByRole('dialog', { name: CARD_NAME });
      expect(sheet.getAttribute('aria-modal')).toBe('true');
      fireEvent.pointerLeave(link, { pointerType: 'mouse' });
      fireEvent.keyDown(sheet, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
      fireEvent.pointerEnter(link, { pointerType: 'mouse' });
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('closes at Escape pressed in a field of the page, which keeps its words and the focus', () => {
    vi.useFakeTimers();
    const dropsItsWords = vi.fn();
    render(<input aria-label="A line" onKeyDown={dropsItsWords} />);
    const link = renderLink();
    screen.getByRole('textbox').focus();
    fireEvent.pointerEnter(link, { pointerType: 'mouse' });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(dropsItsWords).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole('textbox'));
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(dropsItsWords).toHaveBeenCalledOnce();
  });

  it('on a page leaves the focus on the link that was pressed, and Escape to a dialog opened over the card', () => {
    const link = renderLink();
    link.focus();
    fireEvent.click(link);
    expect(document.activeElement).toBe(link);
    const onClose = vi.fn();
    const over = render(<DialogShell isOpen onClose={onClose} ariaLabel="Search"><button type="button">Go</button></DialogShell>);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
    over.unmount();
    expect(screen.getByRole('dialog', { name: CARD_NAME })).toBeTruthy();
  });

  it.each([
    [1280, <EntityLink entityType="npc" entityId="npc-vex" label="Captain Vex" onNavigate={vi.fn()} />],
    [390, <EntityLink entityType="npc" entityId="npc-vex" label="Captain Vex" onNavigate={vi.fn()} />],
    [1280, <RecordLink type="npc" id="npc-vex" onNavigate={vi.fn()}>Captain Vex</RecordLink>],
  ])('in a dialog %i px wide, takes the focus when its link is pressed and gives it back', (width, name) => {
    atWidth(width, () => {
      const onClose = vi.fn();
      render(<DialogShell isOpen onClose={onClose} ariaLabel="Look up">{name}</DialogShell>);
      const link = screen.getByRole('button', { name: 'Show quick info for Captain Vex' });
      fireEvent.click(link);
      expect(screen.getByRole('dialog', { name: CARD_NAME }).contains(document.activeElement)).toBe(true);
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      expect(screen.queryByRole('dialog', { name: CARD_NAME })).toBeNull();
      expect(document.activeElement).toBe(link);
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['Escape', (field: Element) => fireEvent.keyDown(field, { key: 'Escape' })],
    ['a press outside', () => fireEvent.pointerDown(document.body)],
  ])('keeps what was typed in the card when %s closes it', (_, leave) => {
    fireEvent.click(renderLink());
    fireEvent.click(screen.getByRole('button', { name: 'Expand quick card' }));
    const field = screen.getByRole('textbox', { name: 'Description' });
    field.focus();
    fireEvent.change(field, { target: { value: 'She sold the dock.' } });
    leave(field);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(campaignService.updateNpc).toHaveBeenCalledWith('npc-vex', { description: 'She sold the dock.' });
    vi.mocked(campaignService.updateNpc).mockClear();
  });
});
