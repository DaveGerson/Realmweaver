// @vitest-environment jsdom
/**
 * The prep wizard on the real store: it remembers how the GM likes to prep, and people and places can be lined up in
 * a session with no scenes, found by any of their names, and put back after being taken out.
 */
import { useSyncExternalStore } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type * as CampaignServiceModule from '../services/campaignService';
import type { Campaign, SessionLog } from '../types/index';

vi.mock('../services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof CampaignServiceModule>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

import { SessionPrepWizard } from '../components/dialogs/SessionPrepWizard';
import { ConfirmDialogProvider } from '../hooks/useConfirmDialog';
import { ToastProvider } from '../hooks/useToast';
import { campaignService } from '../services/campaignService';
import { createDefaultLocation, createDefaultNpc, createDefaultScene, createDefaultSession } from '../utils/entityUtils';
import { TEST_TIMEOUT } from './helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

const person = (id: string, name: string, aliases?: string[]) => ({ ...createDefaultNpc(), id, name, ...(aliases && { aliases }) });
const crowd = Array.from({ length: 20 }, (_, i) => person(`n${i}`, `Dockhand ${String.fromCharCode(65 + i)}`));
const planned = (over: Partial<SessionLog>): SessionLog => ({ ...createDefaultSession(), id: 'plan', title: 'The heir', status: 'planned', ...over });
const withScene = (npcIds: string[]): Partial<Campaign> => ({
  adventures: [{ id: 'adv', title: 'The Salt Debt', scenes: [{ ...createDefaultScene(), id: 'quay', title: 'The Quay', npcIds }] }] as unknown as Campaign['adventures'],
});

const campaign = () => campaignService.getActiveCampaign()!;
const saved = (id = 'plan') => campaign().sessionLogs.find((log) => log.id === id)!;

function Wizard({ draftSessionId }: { draftSessionId?: string }) {
  const [open] = useSyncExternalStore(campaignService.subscribe, campaignService.getState).campaigns;
  return <SessionPrepWizard campaign={open} draftSessionId={draftSessionId} onComplete={vi.fn()} onClose={vi.fn()} />;
}
const mount = (draftSessionId?: string) =>
  render(<ToastProvider><ConfirmDialogProvider><Wizard draftSessionId={draftSessionId} /></ConfirmDialogProvider></ToastProvider>);

function open(over: Partial<Campaign> = {}, draftSessionId?: string) {
  campaignService._updateState((draft) => {
    draft.campaigns = [{
      id: 'c-prep', title: 'Saltmere', settingType: 'custom', setting: 'A harbour town', npcs: [], locations: [], factions: [], items: [], articles: [],
      adventures: [], plots: [], notes: [], secrets: [], playerCharacters: [], sessionLogs: [], ...over,
    } as unknown as Campaign];
    draft.activeCampaignId = 'c-prep';
    draft.appStatus = 'editing';
  });
  mount(draftSessionId);
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const lazy = () => screen.getByRole('button', { name: /^Lazy prep: / });
const step = (name: RegExp) => fireEvent.click(within(screen.getByRole('navigation', { name: 'Wizard steps' })).getByRole('button', { name }));
const search = (label: RegExp, value: string) => fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value } });

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('Lazy prep', () => {
  it('stays the way the GM left it for the next session', () => {
    open();
    expect(lazy().getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(lazy());
    cleanup();
    mount();
    expect(lazy().getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(lazy());
    cleanup();
    mount();
    expect(lazy().getAttribute('aria-pressed')).toBe('false');
  });

  it('follows the session being resumed, whatever was last chosen', () => {
    open({ sessionLogs: [planned({})] });
    fireEvent.click(lazy());
    cleanup();
    mount('plan');
    expect(lazy().getAttribute('aria-pressed')).toBe('false');
  });

  it('works where the browser keeps nothing', () => {
    const blocked = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    open();
    fireEvent.click(lazy());
    expect(lazy().getAttribute('aria-pressed')).toBe('true');
    blocked.mockRestore();
    full.mockRestore();
  });

  it('is the first choice on the first step', () => {
    open({ sessionLogs: [planned({})] });
    const resume = screen.getByRole('button', { name: 'Keep prepping The heir' });
    expect(lazy().compareDocumentPosition(resume) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('people and places in a session with no scenes', () => {
  it.each(['off', 'on'])('can be chosen from the last step with lazy prep %s', (choice) => {
    open({ npcs: [person('heir', 'Ilsa Marren')], locations: [{ ...createDefaultLocation(), id: 'tower', name: 'The Tower' }] });
    if (choice === 'on') fireEvent.click(lazy());
    step(/^Go Live/);
    press(/^NPCs.*Choose who might turn up/);
    press('Ilsa Marren');
    step(/^Go Live/);
    press(/^Locations.*Choose where it might go/);
    press('The Tower');
    step(/^Go Live/);
    expect(screen.getByRole('button', { name: /^NPCs(?! &)/ }).textContent).toContain('1');
    press('Save draft');
    expect(campaign().sessionLogs[0]).toMatchObject({ plannedNpcIds: ['heir'], plannedLocationIds: ['tower'] });
  });

  it('can be reached from the checklist too', () => {
    open({ npcs: [person('heir', 'Ilsa Marren')] });
    step(/^Go Live/);
    press(/Lazy DM checklist/);
    press(/^Important NPCs/);
    expect(screen.getByRole('button', { name: 'Ilsa Marren' })).toBeTruthy();
  });

  it('have their step at hand again when the session is resumed', () => {
    open({ npcs: [person('heir', 'Ilsa Marren')], sessionLogs: [planned({ plannedNpcIds: ['heir'], plannedLocationIds: [] })] }, 'plan');
    step(/^NPCs & Locations/);
    expect(screen.getByRole('button', { name: 'Remove from session: Ilsa Marren' })).toBeTruthy();
  });

  it('are not asked about otherwise', () => {
    open({ npcs: crowd });
    expect(within(screen.getByRole('navigation', { name: 'Wizard steps' })).queryByRole('button', { name: /NPCs/ })).toBeNull();
  });
});

describe('the add list', () => {
  const openCast = (npcs = crowd) => {
    open({ npcs });
    step(/^Go Live/);
    press(/^NPCs(?! &)/);
  };

  it('waits for a name when there are many, and says how many there are', () => {
    openCast();
    expect(screen.queryByRole('button', { name: /^Dockhand/ })).toBeNull();
    expect(screen.getByText(/\b20\b/)).toBeTruthy();
    search(/search NPCs/i, 'Dockhand C');
    expect(screen.getAllByRole('button', { name: /^Dockhand/ }).map((row) => row.textContent)).toEqual(['Dockhand C']);
  });

  it('finds a person by another of their names', () => {
    openCast([...crowd, person('heir', 'Ilsa Marren', ['The Heir of Salt'])]);
    search(/search NPCs/i, 'heir of');
    press('Ilsa Marren');
    expect(screen.getByRole('button', { name: 'Remove from session: Ilsa Marren' })).toBeTruthy();
  });
});

describe('someone taken out of a scene', () => {
  it('stays on the step, faded, until the GM puts them back', () => {
    open({ npcs: [person('ilsa', 'Ilsa Marren'), person('bram', 'Bram Holt')], ...withScene(['ilsa', 'bram']) });
    press(/The Salt Debt/);
    step(/^NPCs & Locations/);
    press('Remove from session: Bram Holt');
    step(/^Go Live/);
    expect(screen.getByRole('button', { name: /^NPCs(?! &)/ }).textContent).toContain('1');
    press('Save draft');
    const { id } = campaign().sessionLogs[0];
    expect(saved(id).plannedNpcIds).toEqual(['ilsa']);
    cleanup();

    mount(id);
    step(/^NPCs & Locations/);
    press('Add back to session: Bram Holt');
    press('Save draft');
    expect([...saved(id).plannedNpcIds!].sort()).toEqual(['bram', 'ilsa']);
  });
});

describe('someone added to a scene after the session was prepared', () => {
  it('is expected tonight, not taken out', () => {
    open({
      npcs: [person('ilsa', 'Ilsa Marren'), person('bram', 'Bram Holt'), person('odo', 'Odo Fenn')], ...withScene(['ilsa', 'odo']),
      locations: [{ ...createDefaultLocation(), id: 'tower', name: 'The Tower' }],
      sessionLogs: [
        planned({ adventureId: 'adv', plannedSceneIds: ['quay'], plannedNpcIds: ['ilsa'], plannedLocationIds: [] }),
        planned({ id: 'played', status: 'completed', adventureId: 'adv', plannedSceneIds: ['quay'], plannedNpcIds: ['ilsa'], plannedLocationIds: [] }),
        planned({ id: 'other', plannedSceneIds: ['elsewhere'], plannedNpcIds: [], plannedLocationIds: [] }),
        planned({ id: 'unlisted', plannedSceneIds: ['quay'] }),
      ],
    });
    cleanup();
    campaignService.updateScene('adv', 'quay', { npcIds: ['ilsa', 'odo', 'bram'], locationId: 'tower' });
    expect(saved()).toMatchObject({ plannedNpcIds: ['ilsa', 'bram'], plannedLocationIds: ['tower'] });
    expect(saved('played').plannedNpcIds).toEqual(['ilsa']);
    expect(saved('other').plannedNpcIds).toEqual([]);
    expect(saved('unlisted').plannedNpcIds).toBeUndefined();

    mount('plan');
    step(/^NPCs & Locations/);
    expect(screen.getByRole('button', { name: 'Remove from session: Bram Holt' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add back to session: Odo Fenn' })).toBeTruthy();
  });
});
