// @vitest-environment jsdom
/**
 * W8d: while a status banner shows, a dialog keeps to the room left under the banners' stack
 * (`DialogShell`, `utils/bannerStack`). The Session Prep and End Session wizards hold a steady
 * height from sm up (`min-h-[min(40rem, …)]`), and a min-height never shrinks to fit, so on a
 * short window their footer (Back, Next, Go Live) ran off the bottom under a banner. Their rule
 * takes the stack off (`var(--rw-banner-stack,0px)`: nothing changes with no banner). jsdom
 * computes no CSS, so this pins that both rules name the variable the stack publishes; the
 * layout itself was looked at in a browser.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Campaign, SessionLog } from '../../types/index';
import { ConfirmDialogProvider } from '../../hooks/useConfirmDialog';
import { ToastProvider } from '../../hooks/useToast';
import { BANNER_STACK_VAR } from '../../utils/bannerStack';
import { renderWithConfirm } from '../helpers/renderWithConfirm';

vi.mock('../../services/campaignService', () => ({
  campaignService: { createSessionLog: vi.fn(), goLive: vi.fn(), updateSessionLog: vi.fn(), endSession: vi.fn() },
}));

import { SessionPrepWizard } from '../../components/dialogs/SessionPrepWizard';
import { SessionEndWizard } from '../../components/dialogs/SessionEndWizard';

afterEach(cleanup);

const campaign = {
  id: 'c1',
  title: 'Ashfall',
  settingType: 'custom',
  setting: 'A dying empire',
  articles: [], adventures: [], npcs: [], locations: [], factions: [], items: [],
  sessionLogs: [], playerCharacters: [], plots: [], notes: [],
} as unknown as Campaign;

const sessionLog = {
  id: 'sess-1',
  title: 'Session 1',
  status: 'active',
  sessionDate: new Date('2026-01-01').toISOString(),
  plannedSceneIds: [], prepNotes: '', relatedPlotIds: [], runningNotes: '', structuredNotes: [],
  encounterLog: [], recap: '', notableEvents: '', looseEnds: '',
} as unknown as SessionLog;

/** The wizard's panel: the dialog's one child. */
const panel = () => screen.getByRole('dialog').firstElementChild as HTMLElement;

describe('the wizards’ steady height leaves room under the banners', () => {
  it.each([
    ['Session Prep', () => renderWithConfirm(<SessionPrepWizard campaign={campaign} onComplete={() => {}} onClose={() => {}} isMockMode />)],
    [
      'End Session',
      () =>
        render(
          <ToastProvider>
            <ConfirmDialogProvider>
              <SessionEndWizard campaign={campaign} sessionLog={sessionLog} isMockMode onComplete={() => {}} onCancel={() => {}} />
            </ConfirmDialogProvider>
          </ToastProvider>,
        ),
    ],
  ])('%s: its min-height takes the banners’ stack off', (_name, open) => {
    open();
    const rule = panel().className.split(' ').find((name) => name.startsWith('sm:min-h-'));
    expect(rule).toBe(`sm:min-h-[min(40rem,calc(100dvh_-_3rem_-_var(${BANNER_STACK_VAR},0px)))]`);
  });
});
