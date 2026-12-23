// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Campaign } from '@/types/index';
import type * as CampaignServiceModule from '@/services/campaignService';
import { CommandPalette } from '@/components/common/CommandPalette';
import { EntityLink } from '@/components/common/EntityLink';
import { SessionPrepWizard } from '@/components/dialogs/SessionPrepWizard';
import { campaignService } from '@/services/campaignService';
import { TEST_TIMEOUT } from '../../helpers/waits';
import { renderWithConfirm } from '../../helpers/renderWithConfirm';

/** Ways out of SessionPrepWizard that are not its own buttons: the browser's Back, a reload, the palette, a record link. */
vi.setConfig({ testTimeout: TEST_TIMEOUT });
vi.mock('@/services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof CampaignServiceModule>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

const CAMPAIGN = {
  id: 'camp-prep', title: 'Saltmarsh Bells', setting: 'A flooded coast', settingType: 'custom',
  npcs: [{ id: 'npc-orrin', name: 'Sexton Orrin', description: '' }],
  locations: [], factions: [], items: [], articles: [], playerCharacters: [], notes: [], secrets: [], plots: [],
  adventures: [], sessionLogs: [],
} as unknown as Campaign;
const HERE = '/doc/camp-prep/tonight';

const onNavigate = vi.fn();
const onOpenCoach = vi.fn();
const appSawBack = vi.fn();
/** Hears every move before the guard can stop the event: added before the guard's module loads. */
const moved = vi.hoisted(() => {
  const heard = vi.fn();
  window.addEventListener('popstate', heard, true);
  return heard;
});

function Screen() {
  const [wizard, setWizard] = useState(true);
  const [palette, setPalette] = useState(true);
  const unused = vi.fn();
  return (
    <>
      {wizard && <SessionPrepWizard campaign={CAMPAIGN} onComplete={unused} onClose={() => setWizard(false)} />}
      <CommandPalette isOpen={palette} onClose={() => setPalette(false)} npcs={CAMPAIGN.npcs} locations={[]} factions={[]}
        items={[]} adventures={[]} articles={[]} sessionLogs={[]} plots={[]} playerCharacters={[]} notes={[]} recentItems={[]}
        onSelectNpc={(id) => onNavigate('npc', id)} onSelectLocation={unused} onSelectFaction={unused} onSelectItem={unused}
        onSelectAdventure={unused} onSelectArticle={unused} onSelectSessionLog={unused} onSelectPlot={unused}
        onSelectPlayerCharacter={unused} onSelectScene={unused} onSelectNote={unused}
        onNavigateTo={onNavigate} onOpenCoach={onOpenCoach} />
      <EntityLink entityType="npc" entityId="npc-orrin" label="Orrin" onNavigate={onNavigate} />
    </>
  );
}

const wizard = () => screen.queryByRole('dialog', { name: 'Session Prep Wizard', hidden: true });
const palette = () => screen.queryByRole('dialog', { name: 'Command palette', hidden: true });
const question = () => screen.queryByText('Discard this prep?');
const settle = () => act(async () => { await Promise.resolve(); });
const answer = async (name: string) => { fireEvent.click(screen.getByRole('button', { name })); await settle(); };
const back = async () => {
  const seen = moved.mock.calls.length;
  await act(async () => { window.history.back(); await vi.waitFor(() => expect(moved.mock.calls.length).toBeGreaterThan(seen)); });
};
const writeNotes = () => {
  const steps = within(wizard()!).getByRole('navigation', { name: /wizard steps/i, hidden: true });
  fireEvent.click(within(steps).getByRole('button', { name: /^Go Live/, hidden: true }));
  fireEvent.change(screen.getByRole('textbox', { name: /prep notes/i, hidden: true }), { target: { value: 'The bell is a lure.' } });
};
const pick = async (label: RegExp) => { fireEvent.click(within(palette()!).getByRole('option', { name: label })); await settle(); };

beforeEach(() => {
  vi.clearAllMocks();
  campaignService._updateState((draft) => {
    draft.campaigns = [structuredClone(CAMPAIGN)];
    draft.activeCampaignId = CAMPAIGN.id;
    draft.appStatus = 'editing';
  });
  window.history.pushState(null, '', '/library');
  window.history.pushState({ entry: 'tonight' }, '', HERE);
  window.addEventListener('popstate', appSawBack);
  renderWithConfirm(<Screen />);
});
afterEach(() => {
  cleanup();
  window.removeEventListener('popstate', appSawBack);
});

describe('leaving SessionPrepWizard by another way than its buttons', () => {
  it('asks on the browser\'s Back and stays on the page, with the words, when the GM keeps working', async () => {
    writeNotes();
    await back();
    expect(question()).toBeTruthy();
    expect(appSawBack).not.toHaveBeenCalled();
    await answer('Keep working');
    expect(window.location.pathname).toBe(HERE);
    expect(window.history.state).toEqual({ entry: 'tonight' });
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: /prep notes/i, hidden: true }).value).toBe('The bell is a lure.');
    await back();
    expect(question()).toBeTruthy();
  });

  it('goes back once the GM agrees to discard', async () => {
    writeNotes();
    await back();
    await answer('Discard');
    await waitFor(() => expect(appSawBack).toHaveBeenCalledTimes(1));
    expect(window.location.pathname).toBe('/library');
    expect(wizard()).toBeNull();
    expect(question()).toBeNull();
  });

  it('goes back at once when nothing would be lost', async () => {
    await back();
    expect(question()).toBeNull();
    expect(appSawBack).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe('/library');
  });

  it('has the browser ask before a reload, only while there is unsaved prep', () => {
    const reload = () => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; };
    expect(reload()).toBe(false);
    writeNotes();
    expect(reload()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Save draft', hidden: true }));
    expect(reload()).toBe(false);
  });

  it('ignores Ctrl+N, which resets the page behind it, while there is unsaved prep', () => {
    const pressed = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'n', ctrlKey: true });
    expect(pressed()).toBe(true);
    writeNotes();
    expect(pressed()).toBe(false);
  });

  it('asks before the palette opens another page, and stays when the GM keeps working', async () => {
    writeNotes();
    await pick(/Browse NPCs/);
    expect(question()).toBeTruthy();
    expect(palette()).toBeNull();
    await answer('Keep working');
    expect(onNavigate).not.toHaveBeenCalled();
    expect(wizard()).toBeTruthy();
  });

  it('opens the page picked in the palette once the GM agrees to discard', async () => {
    writeNotes();
    await pick(/Browse NPCs/);
    await answer('Discard');
    expect(onNavigate).toHaveBeenCalledWith('npcs');
    expect(wizard()).toBeNull();
  });

  it('opens a palette page at once when nothing would be lost', async () => {
    await pick(/Browse NPCs/);
    expect(question()).toBeNull();
    expect(onNavigate).toHaveBeenCalledWith('npcs');
  });

  it('does not ask when the palette picks the page already showing', async () => {
    writeNotes();
    await pick(/Tonight's Table/);
    expect(question()).toBeNull();
    expect(onNavigate).toHaveBeenCalledWith('tonight');
    expect(wizard()).toBeTruthy();
  });

  it('lets go of the page once the wizard is closed', async () => {
    writeNotes();
    fireEvent.click(within(wizard()!).getByRole('button', { name: 'Close', hidden: true }));
    await settle();
    await answer('Discard');
    expect(wizard()).toBeNull();
    await back();
    expect(question()).toBeNull();
    expect(appSawBack).toHaveBeenCalledTimes(1);
  });

  it('does not ask twice when Back lands before the wizard has gone', async () => {
    cleanup();
    renderWithConfirm(<SessionPrepWizard campaign={CAMPAIGN} onComplete={vi.fn()} onClose={vi.fn()} />);
    writeNotes();
    await back();
    await answer('Discard');
    await waitFor(() => expect(appSawBack).toHaveBeenCalledTimes(1));
    expect(question()).toBeNull();
  });

  it('opens the DM Coach over the wizard without asking', async () => {
    writeNotes();
    await pick(/Open DM Coach/);
    expect(question()).toBeNull();
    expect(onOpenCoach).toHaveBeenCalled();
    expect(wizard()).toBeTruthy();
  });

  it('asks before a record link opens its page', async () => {
    writeNotes();
    fireEvent.click(screen.getByRole('button', { name: /quick info for Orrin/i, hidden: true }));
    fireEvent.click(await screen.findByRole('button', { name: 'View Sexton Orrin', hidden: true }));
    await settle();
    expect(question()).toBeTruthy();
    expect(onNavigate).not.toHaveBeenCalled();
    await answer('Discard');
    expect(onNavigate).toHaveBeenCalledWith('npc', 'npc-orrin');
  });
});
