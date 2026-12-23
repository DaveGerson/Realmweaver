// @vitest-environment jsdom
/** A session's date on the screens that show one: the day itself west of Greenwich too, and nothing for a date nobody can read. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NoteDashboard } from '../components/dashboards/NoteDashboard';
import { SessionLogDashboard } from '../components/dashboards/SessionLogDashboard';
import { PlotEditor } from '../components/editors/PlotEditor';
import { CrossCampaignDashboard } from '../components/views/CrossCampaignDashboard';
import { ConfirmDialogProvider } from '../hooks/useConfirmDialog';
import { ToastProvider } from '../hooks/useToast';
import type { Plot, SessionLog } from '../types/index';
import { createDefaultSession } from '../utils/entityUtils';
import { dayWords, sessionDateWords } from '../utils/sessionDates';
import { TEST_TIMEOUT, WAIT } from './helpers/waits';
import { campaign } from './helpers/records';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
beforeEach(() => vi.stubEnv('TZ', 'America/Los_Angeles'));
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const night = (id: string, status: SessionLog['status'], sessionDate: string): SessionLog =>
  ({ ...createDefaultSession(), id, title: `Session ${id}`, status, sessionDate, relatedPlotIds: ['bell'] });
const show = (ui: React.ReactElement) => render(<ToastProvider><ConfirmDialogProvider>{ui}</ConfirmDialogProvider></ToastProvider>);

const showTimeline = (sessionLogs: SessionLog[]) => show(
  <SessionLogDashboard
    campaign={campaign('c', { sessionLogs })} sessionLogs={sessionLogs} isMockMode={false}
    onSessionLogCreated={vi.fn()} onSelectSessionLog={vi.fn()} onGoLive={vi.fn()}
  />,
);

describe('the day on a session', () => {
  it('is the day the GM set on the live, planned and past cards of the Timeline', () => {
    showTimeline([night('live', 'active', '2026-10-05'), night('next', 'planned', '2026-10-12'), night('past', 'completed', '2026-09-28')]);
    for (const day of ['2026-10-05', '2026-10-12', '2026-09-28']) {
      expect(screen.getByText(sessionDateWords(day)!)).toBeTruthy();
    }
  });

  it('is left out of a Timeline card when the date cannot be read', () => {
    showTimeline([night('live', 'active', ''), night('next', 'planned', 'soon'), night('past', 'completed', '')]);
    expect(document.body.textContent).not.toContain('Invalid Date');
  });

  it('leaves out the day a plan was only made, and lists the next session to play first', () => {
    const made = '2026-10-06T21:15:00.000-07:00';
    const plot = { id: 'bell', title: 'The Bell', description: '', status: 'active', relatedEntityIds: [] } as Plot;
    const sessionLogs = [night('someday', 'planned', made), night('dated', 'planned', '2026-10-12'), night('past', 'completed', '2026-09-28')];
    showTimeline(sessionLogs);
    expect(screen.queryByText(sessionDateWords(made)!)).toBeNull();
    expect(screen.getAllByText(/^Session (dated|someday)$/).map(({ textContent }) => textContent)).toEqual(['Session dated', 'Session someday']);
    cleanup();
    show(<PlotEditor plot={plot} campaign={campaign('c', { plots: [plot], sessionLogs })} onUpdate={vi.fn()} onDelete={vi.fn()} isMockMode={false} />);
    expect(screen.getByText('Session someday')).toBeTruthy();
    expect(screen.queryByText(sessionDateWords(made)!)).toBeNull();
  });

  it('is the day it was played beside a plot', () => {
    const plot = { id: 'bell', title: 'The Bell', description: '', status: 'active', relatedEntityIds: [] } as Plot;
    const sessionLogs = [night('past', 'completed', '2026-09-28')];
    show(<PlotEditor plot={plot} campaign={campaign('c', { plots: [plot], sessionLogs })} onUpdate={vi.fn()} onDelete={vi.fn()} isMockMode={false} />);
    expect(screen.getByText(sessionDateWords('2026-09-28')!)).toBeTruthy();
  });

  it('puts a plot’s sessions in the order of their days: an evening game, then the plan for the next day', () => {
    const plot = { id: 'bell', title: 'The Bell', description: '', status: 'active', relatedEntityIds: [] } as Plot;
    const sessionLogs = [night('next', 'planned', '2026-12-23'), night('evening', 'completed', '2026-12-22T20:33:18.072-08:00'), night('first', 'completed', '2026-12-01')];
    show(<PlotEditor plot={plot} campaign={campaign('c', { plots: [plot], sessionLogs })} onUpdate={vi.fn()} onDelete={vi.fn()} isMockMode={false} />);
    expect(screen.getAllByRole('heading', { name: /^Session / }).map(heading => heading.textContent)).toEqual(['Session first', 'Session evening', 'Session next']);
  });

  it.each(['classic', 'illustrated'] as const)('is the day it was played in the %s library, on a device in another time zone too', (style) => {
    vi.stubEnv('TZ', 'UTC');
    // A touch-first device gets the Illustrated layout (`utils/uiStyle.ts`).
    vi.stubGlobal('matchMedia', () => ({ matches: style === 'illustrated', addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const played = campaign('c', { title: 'Saltmere', sessionLogs: [night('evening', 'completed', '2025-12-22T19:30:00.000-08:00'), night('older', 'completed', '2025-12-01')] });
    show(<CrossCampaignDashboard campaigns={[played]} onSwitchCampaign={vi.fn()} onCreateCampaign={vi.fn()} onDuplicateCampaign={vi.fn()} onDeleteCampaign={vi.fn()} onStartTable={vi.fn()} />);
    const words = style === 'classic'
      ? `Last session ${dayWords('2025-12-22', { month: 'short', day: 'numeric' })}`
      : `the last on ${dayWords('2025-12-22', { day: 'numeric', month: 'long', year: 'numeric' })}`;
    expect(document.body.textContent).toContain(words);
  });

  it('is in words in an answer from the notes, in what it cites and in the note it is saved as', async () => {
    const stamp = '2026-12-22T20:33:18.072-08:00';
    const onNoteCreated = vi.fn();
    show(<NoteDashboard notes={[]} sessionLogs={[{ ...night('key', 'completed', stamp), recap: 'They got the key.' }]} onNoteCreated={onNoteCreated} onSelectNote={vi.fn()} isMockMode />);
    fireEvent.change(screen.getByLabelText('Ask session logs and notes'), { target: { value: 'key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    const day = sessionDateWords(stamp)!;
    expect(await screen.findByText(`Session key (${day}): They got the key.`, {}, WAIT)).toBeTruthy();
    expect(screen.getByText(`· ${day}`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save as Note' }));
    expect(onNoteCreated.mock.calls[0][0].content).toContain(`[Session key · ${day}]`);
    expect(document.body.textContent + onNoteCreated.mock.calls[0][0].content).not.toContain('2026-12-22');
  });
});
