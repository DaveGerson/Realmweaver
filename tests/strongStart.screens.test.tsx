// @vitest-environment jsdom
/** A stored opening is the GM's words wherever prep notes are read: no screen prints the markers it is saved between. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { SessionLogDashboard } from '../components/dashboards/SessionLogDashboard';
import { QuickToolsPanel } from '../components/views/session/QuickToolsPanel';
import { ConfirmDialogProvider } from '../hooks/useConfirmDialog';
import { ToastProvider } from '../hooks/useToast';
import type { Campaign, SessionLog } from '../types/index';
import { getSessionLogExpandedDetails } from '../utils/entityDetailExtractors';
import { createDefaultSession } from '../utils/entityUtils';
import { composeStrongStartPrepNotes } from '../utils/strongStartFormat';
import { TEST_TIMEOUT } from './helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
afterEach(cleanup);

const OPENING = 'The bell rings under the water.';
const night = (id: string, over: Partial<SessionLog>): SessionLog =>
  ({ ...createDefaultSession(), id, title: `Session ${id}`, prepNotes: composeStrongStartPrepNotes(OPENING, 'Mira is lying'), ...over });
const campaignOf = (sessionLogs: SessionLog[]) => ({
  id: 'c', title: 'Saltmere', setting: '', settingType: 'custom', npcs: [], locations: [], factions: [], items: [], adventures: [], articles: [],
  plots: [], notes: [], secrets: [], playerCharacters: [], sessionLogs,
}) as unknown as Campaign;
const show = (ui: React.ReactElement) => render(<ToastProvider><ConfirmDialogProvider>{ui}</ConfirmDialogProvider></ToastProvider>);

function openTools(sessionLog: SessionLog) {
  show(
    <QuickToolsPanel
      campaign={campaignOf([sessionLog])} sessionLog={sessionLog} activeScene={null} activeSceneNpcs={[]} plotSessionStatus={{}}
      isMockMode={false} mobileTab="tools" canShowCombatTracker={false} canShowSecretsTracker={false} onOpenCombat={vi.fn()} onCyclePlotStatus={vi.fn()}
    />,
  );
}

describe('a stored opening', () => {
  it('reads as a sentence on the live and planned cards of the timeline', () => {
    const logs = [night('live', { status: 'active' }), night('next', { status: 'planned' })];
    show(<SessionLogDashboard campaign={campaignOf(logs)} sessionLogs={logs} onSessionLogCreated={vi.fn()} onSelectSessionLog={vi.fn()} onGoLive={vi.fn()} isMockMode={false} />);
    expect(screen.getAllByText(`${OPENING} Mira is lying`)).toHaveLength(2);
    expect(document.body.textContent).not.toContain('===');
  });

  it('reads as a sentence on the quick card', () => {
    const notes = getSessionLogExpandedDetails(night('next', {})).find((detail) => detail.label === 'Prep Notes');
    expect(notes?.value).toBe(`${OPENING} Mira is lying`);
  });

  it('is left to its own place beside the live tools, which show only the notes', () => {
    openTools(night('live', { status: 'active' }));
    expect(screen.getByText('Mira is lying')).toBeTruthy();
    expect(document.body.textContent).not.toContain('===');
    cleanup();
    openTools(night('live', { status: 'active', prepNotes: composeStrongStartPrepNotes(OPENING, '') }));
    expect(screen.queryByRole('heading', { name: 'Prep Notes' })).toBeNull();
  });
});
