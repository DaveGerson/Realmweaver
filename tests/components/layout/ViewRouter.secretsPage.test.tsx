// @vitest-environment jsdom
/**
 * What the tracker's own page passes it.
 *
 * - A campaign's page names the live session only while its log is live (`status: 'active'`), so a
 *   page tap mid-session lands in tonight's log, as a Quick Tools tap does; otherwise the tap goes
 *   to the "Outside a session" log.
 * - A campaign and a table the GM runs record: a world (whose tracker view shows) and an AI DM
 *   game's copy (whose running game reads the record every turn) show each card's state and nothing
 *   to press.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Campaign } from '../../../types/index';
import { ConfirmDialogProvider } from '../../../hooks/useConfirmDialog';
import { ToastProvider } from '../../../hooks/useToast';
import { TEST_TIMEOUT } from '../../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

const { ViewRouter } = await import('../../../components/layout/ViewRouter');
const { campaignService } = await import('../../../services/campaignService');

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const AT = '2026-10-25T20:00:00.000Z';
const log = (id: string, status: string, structuredNotes: unknown[] = []) => ({
  id, title: `Session ${id}`, status, sessionDate: AT, plannedSceneIds: [], prepNotes: '', relatedPlotIds: [],
  runningNotes: '', encounterLog: [], recap: '', notableEvents: '', looseEnds: '', structuredNotes,
});

const campaignWith = (over: Record<string, unknown>) => ({
  id: 'saltmere', title: 'Saltmere', setting: '', settingType: 'custom',
  npcs: [], locations: [], factions: [], items: [], adventures: [], articles: [], playerCharacters: [], plots: [], notes: [],
  sessionLogs: [log('s1', 'completed', [{ id: 'e1', timestamp: AT, content: 'Party learned: The oil was watered', type: 'discovery', taggedEntityIds: ['lead-oil'] }]), log('s2', 'active'), log('s3', 'planned')],
  secrets: [
    { id: 'lead-oil', title: 'The oil was watered', content: 'x', category: 'clue', isRevealed: false, createdAt: AT, linkedEntityIds: [] },
    { id: 'lead-bell', title: 'The bell was cast from a drowned ship', content: 'y', category: 'secret', isRevealed: false, createdAt: AT, linkedEntityIds: [] },
  ],
  ...over,
}) as unknown as Campaign;

const noop = () => {};

function renderSecretsPage(campaign: Campaign) {
  const props = {
    campaign, activeView: 'secrets', activeGenerator: null, isOfficialSetting: false, isMockMode: true,
    campaignContext: '', selectedAdventure: null, selectedScene: null, selectedNpc: null, selectedLocation: null,
    selectedFaction: null, selectedItem: null, selectedArticle: null, selectedSessionLog: null,
    selectedPlayerCharacter: null, selectedPlot: null, selectedNote: null,
    onEndSession: noop, onOpenCoach: noop, onNavigate: noop, onResetSelections: noop, onSetActiveView: noop,
    onSetActiveGenerator: noop, onSetSelectedAdventureId: noop, onSetSelectedSceneId: noop, onSetSelectedNpcId: noop,
    onSetSelectedLocationId: noop, onSetSelectedFactionId: noop, onSetSelectedItemId: noop,
    onSetSelectedArticleId: noop, onSetSelectedSessionLogId: noop, onSetSelectedPlayerCharacterId: noop,
    onSetSelectedPlotId: noop, onSetSelectedNoteId: noop, onGoLive: noop,
    onImportPC: async () => '', onAddToast: noop,
  } as unknown as React.ComponentProps<typeof ViewRouter>;
  return render(
    <ToastProvider>
      <ConfirmDialogProvider>
        <ViewRouter {...props} />
      </ConfirmDialogProvider>
    </ToastProvider>,
  );
}

const TAP = 'Party learned this: The bell was cast from a drowned ship';

describe('the tracker’s page', () => {
  it('mid-session, a page tap lands in tonight’s log', () => {
    const record = vi.spyOn(campaignService, 'recordPartyLearned').mockReturnValue(true);
    renderSecretsPage(campaignWith({ activeSessionId: 's2' }));
    const tap = screen.getByRole('button', { name: TAP });
    expect(tap.getAttribute('title')).toBe("Records it in tonight's session log");
    fireEvent.click(tap);
    expect(record).toHaveBeenCalledWith('lead-bell', 's2');
  });

  it.each([
    ['no session is live', {}],
    ['the active id names a planned log', { activeSessionId: 's3' }],
    ['the active id names a completed log', { activeSessionId: 's1' }],
    ['the active id names no log', { activeSessionId: 'gone' }],
  ])('when %s, the tap goes to the “Outside a session” log', (_why, over) => {
    const record = vi.spyOn(campaignService, 'recordPartyLearned').mockReturnValue(true);
    renderSecretsPage(campaignWith(over));
    const tap = screen.getByRole('button', { name: TAP });
    expect(tap.getAttribute('title')).toBe('Records it in the “Outside a session” log');
    fireEvent.click(tap);
    expect(record).toHaveBeenCalledWith('lead-bell', undefined);
  });

  it('a table the GM runs marks its own leads', () => {
    const record = vi.spyOn(campaignService, 'recordPartyLearned').mockReturnValue(true);
    renderSecretsPage(campaignWith({ activeSessionId: 's2', tableRun: { mode: 'human' } }));
    fireEvent.click(screen.getByRole('button', { name: TAP }));
    expect(record).toHaveBeenCalledWith('lead-bell', 's2');
    expect(screen.getByRole('button', { name: /^Take back/ })).toBeTruthy();
  });

});
