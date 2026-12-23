// @vitest-environment jsdom
/**
 * Where a page says which session something happened in, the session's name opens that session: on a learned lead's
 * card, on an answer from Campaign Notes, and on a plot's timeline. A name that could be two sessions is left as words.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Campaign, SessionLog } from '@/types/index';
import type * as CampaignServiceModule from '@/services/campaignService';
import type { CampaignNotesCitation } from '@/services/ai/notesCopilot';
import { citationTarget } from '@/utils/citationTarget';
import { readSecrets } from '@/utils/secretAdapter';
import { TEST_TIMEOUT, WAIT } from '../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

const h = vi.hoisted(() => ({ state: { campaigns: [] as unknown[], activeCampaignId: 'saltmere' } }));
vi.mock('@/services/campaignService', async (original) => ({
  ...await original<typeof CampaignServiceModule>(),
  campaignService: {
    subscribe: () => () => {}, getState: () => h.state, getActiveCampaign: () => h.state.campaigns[0], isPinned: () => false,
  },
}));

const learned = (id: string, ...tags: string[]) => ({ id, timestamp: '', content: 'The oil was watered', type: 'discovery', taggedEntityIds: tags });
const alone = (id: string, ...tags: string[]) => ({ ...learned(id, ...tags), type: 'discovery-alone' });
const log = (id: string, title: string, sessionDate: string, structuredNotes: unknown[] = [], over: object = {}) => ({
  id, title, sessionDate, status: 'completed', plannedSceneIds: [], prepNotes: '', relatedPlotIds: [], runningNotes: '',
  encounterLog: [], recap: '', notableEvents: '', looseEnds: '', structuredNotes, ...over,
}) as unknown as SessionLog;
const secret = (id: string, title: string) => ({ id, title, content: 'x', category: 'clue', isRevealed: false, linkedEntityIds: [], createdAt: '' });

const campaign = {
  id: 'saltmere', title: 'Saltmere', setting: '', settingType: 'custom', npcs: [], locations: [], factions: [], items: [],
  adventures: [], articles: [],
  playerCharacters: [{ id: 'mira', characterSocial: { characterName: 'Mira' } }, { id: 'tam', characterSocial: { characterName: 'Tam' } }],
  plots: [{ id: 'arc', title: 'The salt debt', status: 'active', description: '', relatedEntityIds: [] }],
  notes: [{ id: 'rules', title: 'Table rules', content: 'Lamp oil costs a copper.', tags: [], createdAt: '', lastModified: '' }],
  sessionLogs: [
    log('s1', 'Session 1', '2026-08-01', [learned('e1', 'oil')], { relatedPlotIds: ['arc'] }),
    log('s13', 'Session 13', '2026-11-01', [learned('e2', 'oil'), alone('e3', 'bell', 'mira')]),
    log('s14', 'Session 14: The Reedmaze', '2026-11-08', [learned('e4', 'oil', 'reeds'), alone('e5', 'bell', 'tam')]),
    log('out', 'Outside a session', '', [learned('e6', 'oil'), learned('e7', 'tide')], { status: 'outside-session' }),
  ],
  secrets: [
    secret('oil', 'The oil was watered'), secret('bell', 'The bell is cast from a drowned ship'), secret('reeds', 'The reeds move'),
    secret('tide', 'The tide is early'),
  ],
} as unknown as Campaign;
h.state.campaigns = [campaign];

const { SecretsTracker } = await import('@/components/tools/SecretsTracker');
const { NoteDashboard } = await import('@/components/dashboards/NoteDashboard');
const { PlotEditor } = await import('@/components/editors/PlotEditor');
const { ConfirmDialogProvider } = await import('@/hooks/useConfirmDialog');

afterEach(cleanup);

const names = (within_: HTMLElement) =>
  within(within_).queryAllByRole('button', { name: /^Show quick info for/ }).map(({ textContent }) => textContent);
/** Opens a name's quick card, and the session from it. */
function open(within_: HTMLElement, name: string) {
  fireEvent.click(within(within_).getByRole('button', { name: `Show quick info for ${name}` }));
  fireEvent.click(screen.getByRole('button', { name: /^View / }));
}

describe('the sessions a lead was learned in', () => {
  const lines = () => [...document.querySelectorAll<HTMLElement>('[data-learned-state]')];
  const show = (props: Partial<React.ComponentProps<typeof SecretsTracker>> = {}, shown = campaign) =>
    render(<ConfirmDialogProvider><SecretsTracker campaign={shown} variant="page" {...props} /></ConfirmDialogProvider>);

  it('open from their names, in the same words', () => {
    const onNavigate = vi.fn();
    show({ onNavigate });
    const [oil, bell, , tide] = lines();
    expect(oil.textContent).toBe('Learned in Session 1, Session 13, Session 14: The Reedmaze; recorded outside a session');
    expect(names(oil)).toEqual(['Session 1', 'Session 13', 'Session 14: The Reedmaze']);
    open(oil, 'Session 1');
    open(oil, 'Session 13');
    expect(onNavigate.mock.calls).toEqual([['session-log', 's1'], ['session-log', 's13']]);

    // Each character's own session, not every session the lead is noted in.
    expect(bell.textContent).toBe('Learned by Mira in Session 13; by Tam in Session 14: The Reedmaze');
    open(bell, 'Session 14: The Reedmaze');
    expect(onNavigate).toHaveBeenLastCalledWith('session-log', 's14');
    // Nobody played the log that is kept for the days between.
    expect(names(tide)).toEqual([]);
  });

  it('are plain words in Quick Tools, which goes nowhere', () => {
    show({ variant: 'panel' });
    expect(lines()[0].textContent).toBe(`L${readSecrets(campaign).provenance.oil.slice(1)}`);
    expect(names(lines()[0])).toEqual([]);
  });
});

describe('the session or note an answer cites', () => {
  it('opens from its name', async () => {
    const onNavigate = vi.fn();
    render(
      <NoteDashboard
        notes={campaign.notes} sessionLogs={campaign.sessionLogs} isMockMode onNoteCreated={() => {}} onSelectNote={() => {}} onNavigate={onNavigate}
      />,
    );
    for (const [question, cited, ...record] of [
      ['oil', 'Session 14: The Reedmaze (discovery)', 'session-log', 's14'],
      ['copper', 'Table rules', 'note', 'rules'],
    ]) {
      fireEvent.change(screen.getByLabelText('Ask session logs and notes'), { target: { value: question } });
      fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
      await screen.findByRole('button', { name: `Show quick info for ${cited}` }, WAIT);
      open(document.body, cited);
      expect(onNavigate).toHaveBeenLastCalledWith(...record);
    }
  });

  const cite = (over: Partial<CampaignNotesCitation>): CampaignNotesCitation => ({ source: 'session-recap', label: '', snippet: '', ...over });
  const twice = [log('a', 'The Reedmaze', '2026-11-08'), log('b', 'The Reedmaze', '2026-11-08'), log('c', 'The Reedmaze', '2026-11-15')];

  it.each([
    ['two sessions with that title and day', cite({ label: 'The Reedmaze', sessionDate: '2026-11-08' }), null],
    ['two sessions with that title, and no day', cite({ label: 'The Reedmaze' }), null],
    ['the one with that title on that day', cite({ label: 'The Reedmaze (npc)', source: 'auto-note', sessionDate: '2026-11-15' }), 'c'],
    ['a day written in words', cite({ label: 'The Reedmaze', sessionDate: '15 November 2026' }), 'c'],
    ['a day nobody played', cite({ label: 'The Reedmaze', sessionDate: '2026-12-01' }), null],
    ['a title only like it', cite({ label: 'The Reedmaze and after', sessionDate: '2026-11-15' }), null],
  ])('%s', (_what, citation, id) => {
    expect(citationTarget(citation, twice, [])?.id ?? null).toBe(id);
  });
});

it('a session on a plot’s timeline opens from its title', () => {
  const onNavigate = vi.fn();
  render(
    <ConfirmDialogProvider>
      <PlotEditor plot={campaign.plots[0]} campaign={campaign} isMockMode onUpdate={() => {}} onDelete={() => {}} onNavigate={onNavigate} />
    </ConfirmDialogProvider>,
  );
  open(screen.getByRole('heading', { name: /Session 1/ }), 'Session 1');
  expect(onNavigate).toHaveBeenLastCalledWith('session-log', 's1');
});
