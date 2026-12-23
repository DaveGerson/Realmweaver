// @vitest-environment jsdom
/**
 * Tonight's Table, five minutes before the game: the session the GM prepared and its Run button, the way back to a
 * live one, and what is still open above a recap that folds.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Campaign, SessionLog } from '../types/index';
import { ConfirmDialogProvider } from '../hooks/useConfirmDialog';
import { ToastProvider } from '../hooks/useToast';
import { createDefaultSession } from '../utils/entityUtils';
import { nextPlannedSession } from '../utils/preparedSessions';
import { sessionDateWords } from '../utils/sessionDates';
import { composeStrongStartPrepNotes } from '../utils/strongStartFormat';
import { TEST_TIMEOUT, WAIT } from './helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

const h = vi.hoisted(() => ({ wizardProps: [] as { draftSessionId?: string }[] }));
vi.mock('@/components/dialogs/SessionPrepWizard', () => ({
  SessionPrepWizard: (props: { draftSessionId?: string }) => {
    h.wizardProps.push(props);
    return <div role="dialog" aria-label="Prep">{props.draftSessionId ?? 'a new session'}</div>;
  },
}));

import { TonightsTable } from '../components/views/TonightsTable';

const night = (id: string, over: Partial<SessionLog>): SessionLog =>
  ({ ...createDefaultSession(), id, title: `Session ${id}`, status: 'planned', sessionDate: '2026-05-01', ...over });

function open(sessionLogs: SessionLog[], over: Partial<Campaign> = {}) {
  const campaign = {
    id: 'camp', title: 'Saltmere', setting: '', settingType: 'custom', npcs: [], locations: [], factions: [], items: [], adventures: [],
    articles: [], playerCharacters: [], plots: [], notes: [], secrets: [], sessionLogs, ...over,
  } as unknown as Campaign;
  const on = { goLive: vi.fn(), quickStart: vi.fn(), navigate: vi.fn() };
  render(
    <ToastProvider><ConfirmDialogProvider>
      <TonightsTable campaign={campaign} onNavigate={on.navigate} onGoLive={on.goLive} onQuickStart={on.quickStart} />
    </ConfirmDialogProvider></ToastProvider>,
  );
  return on;
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const ready = () => within(screen.getByRole('region', { name: 'Ready to run' }));
const gilded = () => screen.getAllByRole('button').filter((button) => /\bbg-gilded\b/.test(button.className));

beforeEach(() => { h.wizardProps.length = 0; });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

describe('a prepared session', () => {
  const beats = ['Bells', 'Boats', 'Blood'].map((title) => ({ id: title, title, isCompleted: false }));
  const prepared = night('prepared', {
    title: 'The Bell Below', beats, plannedSceneIds: ['one', 'two'], prepNotes: composeStrongStartPrepNotes('The bell rings under the water.', 'Mira is lying'),
  });

  it('is named with its opening and what it holds, and runs in one press', () => {
    const on = open([prepared]);
    const row = ready();
    expect(row.getByText('The Bell Below')).toBeTruthy();
    expect(row.getByText('The bell rings under the water.')).toBeTruthy();
    expect(row.getByText(/3 beats, 2 scenes/)).toBeTruthy();
    expect(document.body.textContent).not.toContain('=== ');
    press('Run this session');
    expect(on.goLive).toHaveBeenCalledWith('prepared');
    expect(gilded()).toHaveLength(1);
  });

  it('counts only what it has', () => {
    open([night('bare', { plannedSceneIds: ['one'] })]);
    expect(ready().getByText(/\b1 scene\b/)).toBeTruthy();
    expect(ready().queryByText(/beat/)).toBeNull();
  });

  it('goes back to its own prep, and leaves room to prep another or to start with none', async () => {
    const on = open([prepared]);
    press('Keep prepping');
    expect((await screen.findByRole('dialog', {}, WAIT)).textContent).toBe('prepared');
    press('Prep another session');
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toBe('a new session'), WAIT);
    press('Start without prep');
    expect(on.quickStart).toHaveBeenCalledOnce();
  });

  it('shows the newest first and the rest on request, when none has a day set for it', () => {
    const made = { sessionDate: '2026-05-01T09:00:00.000Z' };
    const on = open([night('old', { ...made, title: 'An old plan' }), night('older', { ...made, title: 'An older plan' }), { ...prepared, ...made }]);
    expect(ready().queryByText('An old plan')).toBeNull();
    expect(ready().getByText('3 beats, 2 scenes'), 'nor the day it was made').toBeTruthy();
    const more = ready().getByRole('button', { name: 'Show 2 more' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(ready().getByRole('button', { name: 'Show fewer' }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(ready().getByRole('button', { name: /Run.*An old plan/ }));
    expect(on.goLive).toHaveBeenCalledWith('old');
    expect(gilded()).toHaveLength(1);
  });

  it('leads with the earliest day the GM set, the session a game with the AI DM starts at, and names each day', () => {
    const plans = [
      night('later', { title: 'The Drowned Stair', sessionDate: '2026-05-22' }),
      night('sooner', { title: 'The Tide Key', sessionDate: '2026-05-15' }),
      night('undated', { title: 'Someday', sessionDate: '2026-05-01T09:00:00.000Z' }),
    ];
    const on = open([...plans, night('played', { status: 'completed', sessionDate: '2026-05-08' })]);
    expect(ready().getByText('The Tide Key')).toBeTruthy();
    expect(ready().getByText(sessionDateWords('2026-05-15')!)).toBeTruthy();
    press('Run this session');
    expect(on.goLive).toHaveBeenCalledWith('sooner');
    expect(nextPlannedSession({ sessionLogs: plans } as Campaign)?.id).toBe('sooner');
    press('Show 2 more');
    expect(ready().getAllByRole('listitem').map((row) => within(row).getAllByText(/./)[0].textContent)).toEqual(['The Drowned Stair', 'Someday']);
  });

  it('is led by a plan still to come, not by one whose day a played session has passed', () => {
    open([
      night('tonight', { title: 'The Tide Key', sessionDate: '2026-05-15' }),
      night('missed', { title: 'The Missed Night', sessionDate: '2026-05-01' }),
      night('played', { status: 'completed', sessionDate: '2026-05-08' }),
    ]);
    expect(ready().getByText('The Tide Key')).toBeTruthy();
    expect(ready().queryByText('The Missed Night')).toBeNull();
  });

  it('is still ready the evening before, west of Greenwich, and later on a day already played', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    const undated = night('undated', { title: 'Someday', sessionDate: '' });
    open([night('tomorrow', { title: 'The Tide Key', sessionDate: '2026-12-23' }), undated, night('tonight', { status: 'completed', sessionDate: '2026-12-22T20:33:18.072-08:00' })]);
    expect(ready().getByText('The Tide Key')).toBeTruthy();
    cleanup();
    open([night('again', { title: 'The Late Show', sessionDate: '2026-12-22' }), undated, night('matinee', { status: 'completed', sessionDate: '2026-12-22T14:00:00.000-08:00' })]);
    expect(ready().getByText('The Late Show')).toBeTruthy();
  });

  it('says when it is already under way, because another session took its place', () => {
    const on = open([night('half', { title: 'Half played', startedAt: '2026-05-01T19:00:00Z' })]);
    expect(ready().getByText(/Already started/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Run this session' })).toBeNull();
    press('Pick up this session');
    expect(on.goLive).toHaveBeenCalledWith('half');
  });

  it('steps back when a later session was played after the day the GM planned it for', () => {
    const on = open([prepared, night('played', { status: 'completed', sessionDate: '2026-05-08T19:00:00.000Z' })]);
    expect(screen.queryByRole('region', { name: 'Ready to run' })).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Prepared earlier, not played' })).getByText('The Bell Below')).toBeTruthy();
    expect(gilded().map((button) => button.textContent?.trim())).toEqual(["Prep tonight's session"]);
    press('Run this session');
    expect(on.goLive).toHaveBeenCalledWith('prepared');
  });

  it('still leads when it was only written before the last session, with no day set for it', () => {
    open([{ ...prepared, sessionDate: '2026-05-01T09:00:00.000Z' }, night('played', { status: 'completed', sessionDate: '2026-05-08T19:00:00.000Z' })]);
    expect(ready().getByText('The Bell Below')).toBeTruthy();
  });

  it('changes nothing in the header when there is none', () => {
    open([]);
    expect(screen.queryByRole('region', { name: 'Ready to run' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Start a live session' })).toBeTruthy();
    expect(gilded().map((button) => button.textContent?.trim())).toEqual(["Prep tonight's session"]);
  });
});

describe('while a session is live', () => {
  it('offers the way back to it, and no button that does nothing', () => {
    const on = open([night('next', {}), night('live', { status: 'active' })], { activeSessionId: 'live' });
    press('Continue Session');
    expect(on.goLive).toHaveBeenCalledWith('live');
    expect(screen.queryByRole('region', { name: 'Ready to run' })).toBeNull();
    expect(screen.getAllByRole<HTMLButtonElement>('button').filter((button) => button.disabled)).toEqual([]);
    expect(gilded()).toHaveLength(1);
  });
});

describe('Previously on', () => {
  const played = (id: string, over: Partial<SessionLog>) => night(id, { status: 'completed', ...over });
  const panel = () => screen.getByRole('region', { name: 'Previously on' });
  const LONG = `${'The party rowed out at dusk. '.repeat(12)}\n\nThe bell rang.\n\nNobody slept.`;

  it('lists what is still open first, then the recap, which opens on request', () => {
    open([played('one', { recap: LONG, looseEnds: '- Who rang the bell?\nSal wants her sail' })]);
    const items = within(panel()).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['Who rang the bell?', 'Sal wants her sail']);
    const recap = within(panel()).getByText(/Nobody slept/);
    expect(items[1].compareDocumentPosition(recap) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const more = within(panel()).getByRole('button', { name: 'Read the whole recap' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(within(panel()).getByRole('button', { name: 'Show less' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('never folds a short recap', () => {
    open([played('one', { recap: 'They burned the ledger.' })]);
    expect(within(panel()).queryByRole('button')).toBeNull();
    expect(within(panel()).queryByRole('list')).toBeNull();
  });

  it('keeps the last recap when the wrap-up after it only carried on what is open', () => {
    open([
      played('one', { title: 'The Ledger', sessionDate: '2026-04-01', recap: 'They burned the ledger.', looseEnds: 'Sal wants her sail' }),
      played('two', { title: 'The Rain', sessionDate: '2026-04-08', looseEnds: 'Sal wants her sail' }),
    ]);
    expect(panel().textContent).toContain('They burned the ledger.');
    expect(panel().textContent).toContain('The Rain has no recap yet.');
    expect(within(panel()).getAllByRole('listitem')).toHaveLength(1);
  });

  it('keeps the last recap when a newer session ended with nothing written, and says which', () => {
    const on = open([
      played('one', { title: 'The Ledger', sessionDate: '2026-04-01', recap: 'They burned the ledger.' }),
      played('two', { title: 'The Rain', sessionDate: '2026-04-08' }),
    ]);
    expect(panel().textContent).toContain('They burned the ledger.');
    fireEvent.click(within(panel()).getByRole('button', { name: 'The Rain' }));
    expect(on.navigate).toHaveBeenCalledWith('session-log', 'two');
    expect(panel().textContent).toMatch(/The Rain has no recap yet\..*The Ledger.*They burned the ledger\./);
  });

  it('says which recap is missing when only the players’ was written', () => {
    open([
      played('one', { title: 'The Ledger', sessionDate: '2026-04-01', recap: 'They burned the ledger.' }),
      played('two', { title: 'The Rain', sessionDate: '2026-04-08', playerRecap: 'It rained.' }),
    ]);
    expect(panel().textContent).toContain('The Rain has no GM recap yet.');
  });
});
