// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Header } from '../../../components/layout/Header';
import type { Campaign } from '../../../types/index';

const campaign = {
  id: 'header-overflow-campaign', title: 'The Shattered Coast', setting: '', settingType: 'custom',
  npcs: [], locations: [], factions: [], items: [], adventures: [], articles: [],
  sessionLogs: [], playerCharacters: [], plots: [], notes: [], secrets: [],
} as unknown as Campaign;
const noop = () => {};

function renderHeader(overrides: Partial<React.ComponentProps<typeof Header>> = {}) {
  return render(<Header
    activeCampaign={campaign}
    isMockMode
    onToggleMockMode={noop}
    onToggleCoach={noop}
    onToggleWizard={noop}
    onToggleWorldSim={noop}
    onToggleContinuityChecker={noop}
    onSaveCampaign={noop}
    onAllCampaigns={noop}
    onCreateNew={noop}
    onImportCampaign={noop}
    onShowExportModal={noop}
    {...overrides}
  />);
}

function viewport(initialWidth: number) {
  let width = initialWidth;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() { return width < Number(query.match(/([\d.]+)rem/)?.[1]) * 16; },
    media: query,
    addEventListener: (_event: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_event: string, listener: () => void) => listeners.delete(listener),
  }));
  return (nextWidth: number) => {
    width = nextWidth;
    act(() => listeners.forEach(listener => listener()));
  };
}

async function openMenu() {
  const trigger = screen.getByRole('button', { name: campaign.title });
  fireEvent.click(trigger);
  const menu = screen.getByRole('menu', { name: 'Campaign menu' });
  await waitFor(() => expect(document.activeElement).toBe(within(menu).getAllByRole('menuitem')[0]));
  return { trigger, menu };
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Header responsive tool overflow', () => {
  it.each([390, 639, 640, 768, 1023, 1024])('offers exactly the tools hidden at %ipx', async (width) => {
    viewport(width);
    renderHeader();
    const { menu } = await openMenu();
    expect(!!within(menu).queryByRole('menuitem', { name: 'Evocation Wizard' })).toBe(width < 640);
    expect(!!within(menu).queryByRole('menuitem', { name: 'World Simulation' })).toBe(width < 640);
    expect(!!within(menu).queryByRole('group', { name: 'AI tools' })).toBe(width < 640);
  });

  it('opens both phone prep tools from the stable campaign trigger', async () => {
    viewport(390);
    const focusAtOpen: Element[] = [];
    const openWizard = vi.fn(() => { focusAtOpen.push(document.activeElement!); });
    const openWorldSim = vi.fn(() => { focusAtOpen.push(document.activeElement!); });
    renderHeader({ onToggleWizard: openWizard, onToggleWorldSim: openWorldSim });
    const { trigger } = await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Evocation Wizard' }));
    expect(openWizard).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
    await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'World Simulation' }));
    expect(openWorldSim).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(focusAtOpen).toEqual([trigger, trigger]);
  });

  it('includes overflow items in keyboard navigation and restores focus on Escape', async () => {
    viewport(390);
    renderHeader();
    const { trigger, menu } = await openMenu();
    const items = within(menu).getAllByRole('menuitem');
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: 'World Simulation' }));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: 'Evocation Wizard' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[items.length - 1]);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('closes at a breakpoint and keeps keyboard focus when the focused tool disappears', async () => {
    const resize = viewport(390);
    renderHeader();
    const { trigger, menu } = await openMenu();
    within(menu).getByRole('menuitem', { name: 'Evocation Wizard' }).focus();
    resize(768);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    const tablet = await openMenu();
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(document.activeElement).toBe(within(tablet.menu).getByRole('menuitem', { name: 'Export Campaign' }));
  });

  it('does not overwrite keyboard focus moved into the menu before the open animation frame runs', () => {
    viewport(390);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', noop);
    renderHeader();
    const trigger = screen.getByRole('button', { name: campaign.title });
    trigger.focus();
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu', { name: 'Campaign menu' });
    fireEvent.keyDown(trigger, { key: 'End' });
    const last = within(menu).getByRole('menuitem', { name: 'World Simulation' });
    expect(document.activeElement).toBe(last);
    act(() => frames.splice(0).forEach(cb => cb(16)));
    expect(document.activeElement).toBe(last);
  });

  it('declutters the mobile (< 640px) bar into More workspace options while keeping the campaign title visible', async () => {
    viewport(390);
    const openSearch = vi.fn();
    const openContinuity = vi.fn();
    const openCoach = vi.fn();
    renderHeader({
      onOpenCommandPalette: openSearch,
      onToggleContinuityChecker: openContinuity,
      onToggleCoach: openCoach,
      continuityIssueCount: 4,
    });

    const campaignTrigger = screen.getByRole('button', { name: campaign.title });
    const titleSpan = within(campaignTrigger).getByText(campaign.title);
    expect(titleSpan.className).not.toContain('max-sm:sr-only');

    // Inline clutter is removed from the < 640px bar until More workspace options opens.
    expect(screen.queryByRole('button', { name: /Check campaign continuity/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Toggle Session Weaver/ })).toBeNull();
    // Mock Mode remains the first switch on the page for workspace E2Es.
    expect(screen.getByRole('switch', { name: 'Mock Mode' })).toBeTruthy();

    const moreTrigger = screen.getByRole('button', { name: 'More workspace options' });
    expect(moreTrigger.textContent).toContain('4');
    fireEvent.click(moreTrigger);

    const moreMenu = screen.getByRole('menu', { name: 'Workspace options' });
    fireEvent.click(within(moreMenu).getByRole('menuitem', { name: 'Check campaign continuity' }));
    expect(openContinuity).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu', { name: 'Workspace options' })).toBeNull();

    fireEvent.click(moreTrigger);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Toggle Session Weaver' }));
    expect(openCoach).toHaveBeenCalledTimes(1);

    fireEvent.click(moreTrigger);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu', { name: 'Workspace options' })).toBeNull();
    expect(document.activeElement).toBe(moreTrigger);
  });

  it('switches straight to another campaign, and never lists the open one', async () => {
    viewport(1280);
    const onSelectCampaign = vi.fn();
    renderHeader({ campaigns: [campaign, { id: 'other', title: 'Salt and Bone' }], onSelectCampaign });
    const { menu } = await openMenu();
    const group = within(menu).getByRole('group', { name: 'Switch to' });
    expect(within(group).getAllByRole('menuitem')).toHaveLength(1);
    fireEvent.click(within(group).getByRole('menuitem', { name: 'Salt and Bone' }));
    expect(onSelectCampaign).toHaveBeenCalledWith('other');
  });
});
