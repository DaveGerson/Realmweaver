// @vitest-environment jsdom
/**
 * The words a GM wrote outlast an AI draft: when a draft takes the place of a recap on a session's page, or of an
 * opening in prep, the line under the box offers them until the GM takes them back.
 */
import { useSyncExternalStore } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type * as CampaignServiceModule from '../services/campaignService';
import type * as AiServiceModule from '../services/aiService';
import type { Campaign, SessionLog } from '../types/index';

vi.mock('../services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof CampaignServiceModule>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});
vi.mock('../services/aiService', async (importOriginal) => ({
  ...await importOriginal<typeof AiServiceModule>(),
  generateSessionRecap: vi.fn(),
  generateColdOpen: vi.fn(),
}));

import { SessionPrepWizard } from '../components/dialogs/SessionPrepWizard';
import { SessionLogEditor } from '../components/editors/SessionLogEditor';
import { ConfirmDialogProvider } from '../hooks/useConfirmDialog';
import { ToastProvider } from '../hooks/useToast';
import { generateColdOpen, generateSessionRecap } from '../services/aiService';
import { campaignService } from '../services/campaignService';
import { createDefaultSession } from '../utils/entityUtils';
import { composeStrongStartPrepNotes } from '../utils/strongStartFormat';
import { TEST_TIMEOUT, WAIT } from './helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

const MINE = 'Tolly fell, and the lamp went out.';
const night = (id: string, over: Partial<SessionLog> = {}): SessionLog =>
  ({ ...createDefaultSession(), id, title: `Session ${id}`, status: 'completed', ...over });

/** What is on screen: one session's page, prep for the next one, or neither. */
type Shown = { page: string } | { prep: string } | null;

function Table({ shown }: { shown: Shown }) {
  const [campaign] = useSyncExternalStore(campaignService.subscribe, campaignService.getState).campaigns;
  if (!shown) return null;
  if ('prep' in shown) {
    return <SessionPrepWizard campaign={campaign} draftSessionId={shown.prep} onComplete={vi.fn()} onClose={vi.fn()} />;
  }
  return (
    <SessionLogEditor
      log={campaign.sessionLogs.find((log) => log.id === shown.page)!} campaign={campaign}
      onUpdate={campaignService.updateSessionLog} onDelete={vi.fn()} isMockMode={false}
    />
  );
}

let campaigns = 0;

/** Opens a campaign of its own on one page, and returns how to go to another. */
function open(shown: Shown, logs: SessionLog[]) {
  const campaign = {
    id: `c-words-${++campaigns}`, title: 'Saltmere', settingType: 'custom', setting: 'A harbour town', npcs: [], locations: [], factions: [], items: [],
    articles: [], adventures: [], plots: [], notes: [], secrets: [], playerCharacters: [], sessionLogs: logs,
  } as unknown as Campaign;
  campaignService._updateState((draft) => {
    draft.campaigns = [campaign];
    draft.activeCampaignId = campaign.id;
    draft.appStatus = 'editing';
  });
  const page = (now: Shown) => <ToastProvider><ConfirmDialogProvider><Table shown={now} /></ConfirmDialogProvider></ToastProvider>;
  const view = render(page(shown));
  return (now: Shown) => view.rerender(page(now));
}

const box = (name: string | RegExp) => screen.getByRole<HTMLTextAreaElement>('textbox', { name });
const type = (name: string | RegExp, value: string) => {
  fireEvent.change(box(name), { target: { value } });
  fireEvent.blur(box(name));
};
const offers = () => screen.queryAllByRole('button', { name: 'Put mine back' });
const putMineBack = () => fireEvent.click(screen.getByRole('button', { name: 'Put mine back' }));
const HALF_A_MINUTE = 30_000;
/** What Tab stops at in the open dialog, in order. */
const tabStops = () =>
  [...screen.getByRole('dialog').querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled])')];
const saved = (id: string) => campaignService.getActiveCampaign()!.sessionLogs.find((log) => log.id === id)!;

afterEach(() => {
  cleanup();
  localStorage.clear(); // the wizard remembers Lazy prep here
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('a recap the GM typed on the session’s page', () => {
  const DRAFT = 'The session began at the ancient ruins.';
  /** Presses the recap's own Generate, and lets the draft arrive. */
  const draftRecap = (reply = DRAFT) => {
    vi.mocked(generateSessionRecap).mockResolvedValue({ recap: reply, looseEnds: [], playerFacingRecap: '' });
    const field = box('GM recap').closest('div')!.parentElement!;
    return act(async () => { fireEvent.click(within(field).getByRole('button', { name: /generate/i })); });
  };

  it('comes back at a press, however long the GM read the draft that took its place', async () => {
    vi.useFakeTimers();
    open({ page: 'one' }, [night('one')]);
    type('GM recap', MINE);
    await draftRecap();
    expect(saved('one').recap).toBe(DRAFT);
    expect(screen.getByRole('status').textContent).toContain('The draft replaced what you wrote.');
    act(() => vi.advanceTimersByTime(HALF_A_MINUTE));
    putMineBack();
    expect([box('GM recap').value, saved('one').recap]).toEqual([MINE, MINE]);
    expect(document.activeElement).toBe(box('GM recap'));
    expect(offers()).toHaveLength(0);
  });

  it('is offered on its own session only, and again when the GM comes back to it', async () => {
    const show = open({ page: 'one' }, [night('one', { recap: MINE }), night('two', { recap: 'Another night.' })]);
    await draftRecap();
    show({ page: 'two' });
    expect(offers()).toHaveLength(0);
    show({ page: 'one' });
    putMineBack();
    expect([saved('one').recap, saved('two').recap]).toEqual([MINE, 'Another night.']);
    expect(box('GM recap').value).toBe(MINE);
  });

  it('is not offered to the same session in another campaign', async () => {
    open({ page: 'one' }, [night('one', { recap: MINE })]);
    await draftRecap();
    expect(offers()).toHaveLength(1);
    cleanup();
    open({ page: 'one' }, [night('one', { recap: 'The copy’s own recap.' })]);
    expect(offers()).toHaveLength(0);
  });

  it('is still what comes back after a second draft, with what the GM wrote over the first above it', async () => {
    open({ page: 'one' }, [night('one', { recap: MINE })]);
    await draftRecap();
    await draftRecap('A second draft.');
    expect(box('GM recap').value).toBe('A second draft.');
    putMineBack();
    expect(saved('one').recap).toBe(MINE);

    await draftRecap();
    type('GM recap', 'It was the bell that did it.');
    await draftRecap('A second draft.');
    putMineBack();
    expect(saved('one').recap).toBe(`It was the bell that did it.\n\n${MINE}`);
  });

  it('comes back below what the GM wrote over the draft, also when they left the page and returned', async () => {
    const show = open({ page: 'one' }, [night('one', { recap: MINE })]);
    await draftRecap();
    show(null);
    show({ page: 'one' });
    type('GM recap', 'It was the bell that did it.');
    putMineBack();
    const both = `It was the bell that did it.\n\n${MINE}`;
    expect([box('GM recap').value, saved('one').recap]).toEqual([both, both]);
  });

  it('needs no offer when the box was empty or held only a draft, or when the draft went below it', async () => {
    open({ page: 'one' }, [night('one')]);
    await draftRecap();
    expect(offers()).toHaveLength(0);
    await draftRecap('Another draft.');
    expect(box('GM recap').value).toBe('Another draft.');
    expect(offers()).toHaveLength(0);

    let arrive = () => {};
    vi.mocked(generateSessionRecap).mockReturnValue(new Promise((resolve) => {
      arrive = () => resolve({ recap: 'A second draft.', looseEnds: [], playerFacingRecap: '' });
    }));
    const field = box('GM recap').closest('div')!.parentElement!;
    fireEvent.click(within(field).getByRole('button', { name: /generate/i }));
    type('GM recap', MINE);
    await act(async () => arrive());
    expect(saved('one').recap).toBe(`${MINE}\n\nA second draft.`);
    expect(offers()).toHaveLength(0);
  });

  it('needs no offer when the draft says what the box already held', async () => {
    open({ page: 'one' }, [night('one', { recap: DRAFT })]);
    await draftRecap();
    expect(offers()).toHaveLength(0);
  });
});

describe('an opening the GM wrote in prep', () => {
  const DRAFT = 'Previously, the bell rang under the water.';
  const step = (name: RegExp) =>
    fireEvent.click(within(screen.getByRole('navigation', { name: /wizard steps/i })).getByRole('button', { name }));
  const draftOpening = async (reply = DRAFT) => {
    vi.mocked(generateColdOpen).mockResolvedValue(reply);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Draft it from last session' })); });
  };
  const past = night('past', { recap: 'They heard the bell.' });
  const planned = (id: string, opening = '') => night(id, { status: 'planned', prepNotes: composeStrongStartPrepNotes(opening, 'Bring the map.') });

  /** Each place an opening is written, and how the GM gets there. */
  const PLACES: [string, RegExp, () => void][] = [
    ['the Strong Start step', /first thing you['’]ll say/i, () => {
      fireEvent.click(screen.getByRole('button', { name: /^lazy prep/i }));
      step(/^Strong Start/);
    }],
    ['the Go Live step', /read this to open the session/i, () => step(/^Go Live/)],
  ];

  it.each(PLACES)('comes back at a press on %s, also after half a minute and a second draft', async (_place, field, go) => {
    vi.useFakeTimers();
    open({ prep: 'next' }, [past, planned('next')]);
    go();
    await draftOpening();
    expect(offers()).toHaveLength(0);
    fireEvent.change(box(field), { target: { value: MINE } });
    await draftOpening('Another way in.');
    expect(box(field).value).toBe('Another way in.');
    act(() => vi.advanceTimersByTime(HALF_A_MINUTE));
    await draftOpening('A third way in.');
    putMineBack();
    expect(box(field).value).toBe(MINE);
    expect(document.activeElement).toBe(box(field));
    expect(offers()).toHaveLength(0);
  });

  it.each(PLACES)('is the next stop of Tab after the box on %s', async (_place, field, go) => {
    open({ prep: 'next' }, [past, planned('next', MINE)]);
    go();
    await draftOpening();
    const stops = tabStops();
    const mine = stops[stops.indexOf(box(field)) + 1];
    expect(mine).toBe(offers()[0]);
    expect(mine.closest('[role="status"]')?.textContent).toContain('The draft replaced what you wrote.');
    for (const stop of [box(field), mine]) {
      stop.focus();
      expect(fireEvent.keyDown(stop, { key: 'Tab' })).toBe(true); // the dialog does not turn it round
    }
  });

  it('is still offered when the GM comes back from another step', async () => {
    open({ prep: 'next' }, [past, planned('next', MINE)]);
    step(/^Go Live/);
    await draftOpening();
    step(/^Plot Threads/);
    expect(offers()).toHaveLength(0);
    step(/^Go Live/);
    putMineBack();
    expect(box(/read this to open the session/i).value).toBe(MINE);
  });

  it('comes back below what the GM wrote over the draft, and stops a draft still being written', async () => {
    open({ prep: 'next' }, [past, planned('next', MINE)]);
    step(/^Go Live/);
    const field = /read this to open the session/i;
    await draftOpening();
    fireEvent.change(box(field), { target: { value: 'The rope is cut.' } });
    let arrive = (_words: string) => {};
    vi.mocked(generateColdOpen).mockReturnValue(new Promise((resolve) => { arrive = resolve; }));
    fireEvent.click(screen.getByRole('button', { name: 'Draft it from last session' }));
    putMineBack();
    await act(async () => arrive('Too late.'));
    expect(box(field).value).toBe(`The rope is cut.\n\n${MINE}`);
  });

  it('is not offered to another session, or once prep is closed', async () => {
    const show = open({ prep: 'next' }, [past, planned('next', MINE), planned('later', 'The tide turns.')]);
    step(/^Go Live/);
    await draftOpening();
    expect(offers()).toHaveLength(1);
    show({ prep: 'later' });
    await waitFor(() => expect(offers()).toHaveLength(0), WAIT);
    step(/^Go Live/);
    expect(box(/read this to open the session/i).value).toBe('The tide turns.');
    await draftOpening();
    expect(offers()).toHaveLength(1);
    show(null);
    await waitFor(() => expect(offers()).toHaveLength(0), WAIT);
  });
});

describe('“Draft saved” in prep', () => {
  const step = (name: RegExp) =>
    fireEvent.click(within(screen.getByRole('navigation', { name: /wizard steps/i })).getByRole('button', { name }));
  const saveDraft = () => fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  const note = () => screen.queryByText('Draft saved');

  it('goes once the GM takes their words back, and says so again after the next save', async () => {
    open({ prep: 'next' }, [
      night('past', { recap: 'They heard the bell.' }), night('next', { status: 'planned', prepNotes: composeStrongStartPrepNotes(MINE, '') }),
    ]);
    step(/^Go Live/);
    vi.mocked(generateColdOpen).mockResolvedValue('Previously, the bell rang.');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Draft it from last session' })); });
    saveDraft();
    expect(note()).toBeTruthy();
    putMineBack();
    expect(note()).toBeNull();
    saveDraft();
    expect(note()).toBeTruthy();
    expect(saved('next').prepNotes).toContain(MINE);
  });

  it.each<[string, () => void]>([
    ['prep notes are typed', () => fireEvent.change(box(/prep notes/i), { target: { value: 'Bring the map.' } })],
    ['lazy prep is turned on', () => { step(/^Adventure/); fireEvent.click(screen.getByRole('button', { name: /^lazy prep/i })); }],
  ])('goes when %s, and not when the GM only looks at another step', (_change, make) => {
    open({ prep: 'next' }, [night('next', { status: 'planned' })]);
    step(/^Go Live/);
    saveDraft();
    step(/^Plot Threads/);
    step(/^Go Live/);
    expect(note()).toBeTruthy();
    make();
    expect(note()).toBeNull();
  });
});
