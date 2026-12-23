// @vitest-environment jsdom
/**
 * The session wrap-up on the real store: last time's loose ends stay open until the GM unticks them, the AI's
 * loose ends are offers, and the recap is written from the GM's notes and Scratchpad.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type * as CampaignServiceModule from '../services/campaignService';
import type * as AiServiceModule from '../services/aiService';
import type { Campaign, SessionLog, SessionLogEntry } from '../types/index';

vi.mock('../services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof CampaignServiceModule>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});
vi.mock('../services/aiService', async (importOriginal) => ({
  ...await importOriginal<typeof AiServiceModule>(),
  generateSessionRecap: vi.fn(),
}));

import { SessionEndWizard } from '../components/dialogs/SessionEndWizard';
import { ConfirmDialogProvider } from '../hooks/useConfirmDialog';
import { ToastProvider } from '../hooks/useToast';
import { generateSessionRecap } from '../services/aiService';
import { campaignService } from '../services/campaignService';
import { createDefaultNpc, createDefaultScene, createDefaultSession } from '../utils/entityUtils';
import { computeContinuityThreads } from '../utils/continuityThreads';
import { stillOpen } from '../utils/sessionFacts';
import { TEST_TIMEOUT } from './helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

const SAIL = 'We owe Sal a mended sail';
const BELL = '- Who rang the bell on the drowned chapel, and why did nobody in the harbour want to talk about it?';

const night = (id: string, over: Partial<SessionLog>): SessionLog => ({ ...createDefaultSession(), id, title: `Session ${id}`, ...over });
const entry = (content: string, type?: SessionLogEntry['type']): SessionLogEntry =>
  ({ id: `e-${content}`, timestamp: '2026-02-01T20:00:00Z', content, taggedEntityIds: [], type });

function open(tonight: Partial<SessionLog> = {}, before: SessionLog[] = [
  night('1', { status: 'completed', sessionDate: '2026-01-01', recap: 'They sailed.', looseEnds: `${SAIL}\n${BELL}` }),
], over: Partial<Campaign> = {}) {
  const campaign = {
    id: 'c-wrap', title: 'Saltmere', settingType: 'custom', setting: 'A harbour town', npcs: [], locations: [], factions: [], items: [],
    articles: [], adventures: [], plots: [], notes: [], secrets: [], playerCharacters: [], activeSessionId: 'live',
    sessionLogs: [...before, night('live', { status: 'active', sessionDate: '2026-02-01', ...tonight })],
    ...over,
  } as unknown as Campaign;
  campaignService._updateState((draft) => {
    draft.campaigns = [campaign];
    draft.activeCampaignId = campaign.id;
    draft.appStatus = 'editing';
  });
  const onComplete = vi.fn();
  render(
    <ToastProvider><ConfirmDialogProvider>
      <SessionEndWizard
        campaign={campaign} sessionLog={campaign.sessionLogs.at(-1)!} isMockMode={false} onComplete={onComplete} onCancel={vi.fn()}
      />
    </ConfirmDialogProvider></ToastProvider>,
  );
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const step = (name: RegExp) => press(name);
const box = () => screen.getByLabelText<HTMLTextAreaElement>('Loose ends');
const saved = () => campaignService.getActiveCampaign()!.sessionLogs.find((log) => log.id === 'live')!;
const pressThrough = () => {
  while (!screen.queryByRole('button', { name: 'End Session' })) press('Next');
  press('End Session');
};

beforeEach(() => {
  vi.mocked(generateSessionRecap).mockReset().mockResolvedValue({
    recap: 'They found the key.', looseEnds: ['Who sank the ferry?', 'The tide clock'], playerFacingRecap: 'You found a key.',
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('last time’s loose ends', () => {
  it('stay open when the GM only presses Next, word for word and after tonight’s', () => {
    open({ looseEnds: 'Dana keeps the lantern' });
    pressThrough();
    expect(saved().looseEnds).toBe(`Dana keeps the lantern\n${SAIL}\n${BELL.slice(2)}`);
    expect(saved().looseEndsLetGo).toBeUndefined();
    expect(computeContinuityThreads(campaignService.getActiveCampaign()!).slice(0, 3).map((thread) => [thread.lastTouchedSessionId, thread.summary]))
      .toEqual([['live', 'From "Session live"'], ['live', 'From "Session 1"'], ['live', 'From "Session 1"']]);
  });

  it('are let go one at a time', () => {
    open();
    step(/Loose Ends/);
    const list = screen.getByRole('group', { name: 'Still open from last time' });
    expect(within(list).getAllByRole<HTMLInputElement>('checkbox').map((line) => line.checked)).toEqual([true, true]);
    expect(within(list).getByRole('checkbox', { name: BELL.slice(2) })).toBeTruthy();
    fireEvent.click(within(list).getByRole('checkbox', { name: SAIL }));
    pressThrough();
    expect(saved().looseEnds).toBe(BELL.slice(2));
    expect(saved().looseEndsLetGo).toEqual([SAIL]);
  });

  it('do not come back when the GM lets every one go and writes nothing else', () => {
    open();
    step(/Loose Ends/);
    screen.getAllByRole('checkbox').forEach((line) => fireEvent.click(line));
    pressThrough();
    expect(saved()).toMatchObject({ recap: '', looseEnds: '', looseEndsLetGo: [SAIL, BELL.slice(2)] });
    expect(stillOpen(campaignService.getActiveCampaign()!.sessionLogs)).toEqual([]);
  });

  it('take the line still being typed when the GM ends the session', () => {
    open({}, []);
    step(/Loose Ends/);
    fireEvent.change(screen.getByLabelText('Add a loose end'), { target: { value: SAIL } });
    pressThrough();
    expect(saved().looseEnds).toBe(SAIL);
  });

  it('are not let go when the GM unticks one and writes it again', () => {
    open();
    step(/Loose Ends/);
    fireEvent.click(screen.getByRole('checkbox', { name: SAIL }));
    fireEvent.change(box(), { target: { value: `* ${SAIL.toUpperCase()}` } });
    pressThrough();
    expect(saved().looseEndsLetGo).toBeUndefined();
  });

  it('are offered ticked, and kept once, when tonight already has loose ends of its own', () => {
    open({ recap: 'Written already.', looseEnds: `${SAIL}\nA new thread` });
    pressThrough();
    expect(saved().looseEnds).toBe(`${SAIL}\nA new thread\n${BELL.slice(2)}`);
  });

  it('leave tonight’s box too when the GM unticks one that is written there', () => {
    open({ looseEnds: `${SAIL}\nA new thread` });
    step(/Loose Ends/);
    fireEvent.click(screen.getByRole('checkbox', { name: SAIL }));
    expect(box().value).toBe('A new thread');
    pressThrough();
    expect(saved().looseEnds).toBe(`A new thread\n${BELL.slice(2)}`);
  });

  it('are all named before the session ends', () => {
    open({ looseEnds: 'Dana keeps the lantern' });
    step(/Save & End/);
    for (const line of ['Dana keeps the lantern', SAIL, BELL.slice(2)]) expect(document.body.textContent).toContain(line);
  });

  it('have no list on the first session, and none that was written up is hidden by a blank one', () => {
    open({}, []);
    step(/Loose Ends/);
    expect(screen.queryByRole('group', { name: 'Still open from last time' })).toBeNull();
    cleanup();
    open({}, [
      night('1', { status: 'completed', sessionDate: '2026-01-01', looseEnds: SAIL }),
      night('2', { status: 'completed', sessionDate: '2026-01-08' }),
    ]);
    pressThrough();
    expect(saved().looseEnds).toBe(SAIL);
  });
});

describe('Who appeared?', () => {
  it('finds someone by another name they answer to', () => {
    open({}, [], { npcs: [
      { ...createDefaultNpc(), id: 'vesk', name: 'Vesk Tarrow', aliases: ['Old Ash'] },
      { ...createDefaultNpc(), id: 'bram', name: 'Bram' },
    ] });
    step(/Save & End/);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find an NPC who appeared' }), { target: { value: 'old ash' } });
    expect(screen.getAllByRole('checkbox')).toEqual([screen.getByRole('checkbox', { name: 'Vesk Tarrow' })]);
  });

  it('suggests the scene’s people, but not someone taken out of it in prep', () => {
    const person = (id: string, name: string) => ({ ...createDefaultNpc(), id, name });
    open({ plannedSceneIds: ['quay'], plannedNpcIds: ['ilsa'], plannedLocationIds: [] }, [], {
      npcs: [person('ilsa', 'Ilsa'), person('bram', 'Bram')],
      adventures: [{ id: 'a', title: 'The Salt Debt', scenes: [{ ...createDefaultScene(), id: 'quay', npcIds: ['ilsa', 'bram'] }] }] as unknown as Campaign['adventures'],
      activeSceneId: 'quay',
    });
    step(/Save & End/);
    expect(screen.getByRole('checkbox', { name: 'Ilsa' })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Bram' })).toBeNull();
  });
});

describe('the AI’s loose ends', () => {
  const generate = async () => {
    press('Generate AI Recap');
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
  };

  it('are not saved unless the GM adds them', async () => {
    open({ looseEnds: 'My own promise' }, []);
    await generate();
    pressThrough();
    expect(saved().recap).toBe('They found the key.');
    expect(saved().looseEnds).toBe('My own promise');
  });

  it('are taken one at a time, or all at once, once each', async () => {
    open({ looseEnds: 'My own promise' }, []);
    await generate();
    step(/Loose Ends/);
    press(/^Add: Who sank the ferry\?$/);
    expect(box().value).toBe('My own promise\nWho sank the ferry?');
    expect(screen.getByText('Added')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Add: Who sank the ferry\?$/ })).toBeNull();
    press('Add all');
    pressThrough();
    expect(saved().looseEnds).toBe('My own promise\nWho sank the ferry?\nThe tide clock');
  });

  it('never replace the players’ recap the GM wrote before opening the wrap-up', async () => {
    open({ playerRecap: 'My own words.' }, []);
    await generate();
    pressThrough();
    expect(saved()).toMatchObject({ recap: 'They found the key.', playerRecap: 'My own words.' });
  });

  const recapBox = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Session recap' });
  const regenerate = (recap = 'They found the key.') => {
    vi.mocked(generateSessionRecap).mockResolvedValue({ recap, looseEnds: [], playerFacingRecap: '' });
    return act(async () => press('Regenerate'));
  };

  it('puts the GM’s recap back at a press when Regenerate takes its place, however late and however often', async () => {
    vi.useFakeTimers();
    open({ recap: 'Mine: the lamp went out.' });
    await regenerate();
    act(() => vi.advanceTimersByTime(30_000));
    await regenerate('They lost the key.');
    expect(recapBox().value).toBe('They lost the key.');
    press('Put mine back');
    expect(recapBox().value).toBe('Mine: the lamp went out.');
    expect(document.activeElement).toBe(recapBox());
    expect(screen.queryByRole('button', { name: 'Put mine back' })).toBeNull();
    pressThrough();
    expect(saved().recap).toBe('Mine: the lamp went out.');
  });

  it('offers the GM’s recap in the wrap-up itself, where Tab reaches it after the box', async () => {
    open({ recap: 'Mine: the lamp went out.' });
    await regenerate();
    const stops = [...screen.getByRole('dialog').querySelectorAll<HTMLElement>('button:not([disabled]), textarea:not([disabled])')];
    const mine = stops[stops.indexOf(recapBox()) + 1];
    expect(mine).toBe(screen.getByRole('button', { name: 'Put mine back' }));
    expect(mine.closest('[role="status"]')?.textContent).toContain('The draft replaced what you wrote.');
    for (const stop of [recapBox(), mine]) {
      stop.focus();
      expect(fireEvent.keyDown(stop, { key: 'Tab' })).toBe(true); // the dialog does not turn it round
    }
  });

  it('puts the recap back and unlocks its box while another draft is being written', async () => {
    open({ recap: 'Mine: the lamp went out.' });
    await regenerate();
    vi.mocked(generateSessionRecap).mockReturnValue(new Promise(() => {}));
    press('Regenerate');
    expect(recapBox().disabled).toBe(true);
    press('Put mine back');
    expect(recapBox().value).toBe('Mine: the lamp went out.');
    expect(document.activeElement).toBe(recapBox());
  });

  it('offers nothing back for a first draft, which takes nothing’s place', async () => {
    open({ runningNotes: 'They found a key.' });
    press(/Generate/);
    await screen.findByDisplayValue('They found the key.');
    expect(screen.queryByRole('button', { name: 'Put mine back' })).toBeNull();
  });

  it('are replaced by a new recap, but the lines the GM took stay', async () => {
    open({}, []);
    await generate();
    step(/Loose Ends/);
    press(/^Add: The tide clock$/);
    step(/AI Recap/);
    vi.mocked(generateSessionRecap).mockResolvedValue({ recap: 'Shorter.', looseEnds: ['The locked door'], playerFacingRecap: 'You left.' });
    await act(async () => press('Regenerate'));
    step(/Loose Ends/);
    expect(box().value).toBe('The tide clock');
    expect(screen.getByRole('button', { name: /^Add: The locked door$/ })).toBeTruthy();
    expect(screen.queryByText('Who sank the ferry?')).toBeNull();
  });
});

describe('what the recap is written from', () => {
  const heard = () => {
    const [notes] = vi.mocked(generateSessionRecap).mock.calls[0];
    return { gm: notes };
  };

  it('sends the log and the Scratchpad to the recap', async () => {
    open({ structuredNotes: [entry('Dana opened the vault', 'manual')], runningNotes: 'Sam: the mayor is the smuggler' }, []);
    await act(async () => press('Generate AI Recap'));
    expect(heard().gm).toContain('Dana opened the vault');
    expect(heard().gm).toContain('Sam: the mayor is the smuggler');
  });

  it.each<[string, Partial<SessionLog>, RegExp]>([
    ['one note', { structuredNotes: [entry('Session started', 'scene-transition'), entry('Dana opened the vault', 'manual')] }, /your 1 note\./],
    ['notes and the Scratchpad', { structuredNotes: [entry('a'), entry('b', 'manual')], runningNotes: 'x' }, /your 2 notes and your Scratchpad/],
    ['only the Scratchpad', { structuredNotes: [entry('Session started', 'scene-transition')], runningNotes: 'x' }, /^Written from your Scratchpad/],
    ['only automatic lines', { structuredNotes: [entry('Session started', 'scene-transition')] }, /automatic log only/],
    ['nothing', {}, /^No notes from this session/],
  ])('says so with %s', (_name, tonight, words) => {
    open(tonight, []);
    expect(screen.getByText(words)).toBeTruthy();
  });

  it('sends a three-hour transcript whole', async () => {
    const transcript = Array.from({ length: 5000 }, (_, i) => `Dana: line ${i}, and then we argued about the boat again`).join('\n');
    open({ runningNotes: transcript }, []);
    await act(async () => press('Generate AI Recap'));
    expect(heard().gm).toContain('line 0,');
    expect(heard().gm).toContain('line 4999,');
  });
});
