// @vitest-environment jsdom
/**
 * wp-e-app-shell — findings #57 and #56
 *
 *   #57 On a phone, a pop-up menu of Quick Tools could not be worked from the
 *       keyboard. The menu is gone: it repeated four of the tools the Tools tab
 *       already holds. The finding still stands as "a phone's quick tools can
 *       be reached and used without a pointer", now through the Tools tab.
 *
 *   #56 The Combat Tracker slide-out is a full modal (fixed inset-0 backdrop +
 *       fixed right-hand panel) built from raw divs: no role="dialog", no
 *       aria-modal, no focus trap, no scroll lock, no Escape handler. CLAUDE.md
 *       mandates DialogShell for all modals, and App's global Escape handler
 *       (useModalState.closeTopModal) knows nothing about showCombatPanel.
 *
 * Contract:
 *   - there is one home for the quick tools, the Tools tab, and every tool in
 *     it is a real button that takes focus;
 *   - the combat slide-out exposes role="dialog" + aria-modal="true" and closes
 *     on Escape.
 */

import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react';

vi.mock('../../services/campaignService', () => ({
    campaignService: {
        setSessionStartedAt: () => {},
        updateEncounter: () => {},
        startEncounter: () => {},
        endEncounter: () => {},
        appendSessionNote: () => {},
        setActiveScene: () => {},
        advanceScene: () => {},
        updateSessionLog: () => {},
        setPlotSessionStatus: () => {},
        subscribe: () => () => {},
        getState: () => ({ campaigns: [], activeCampaignId: null, appStatus: 'editing', saveStatus: 'idle', lastSavedAt: null }),
    },
}));

import { ToastProvider } from '../../hooks/useToast';
import { ConfirmDialogProvider } from '../../hooks/useConfirmDialog';
import { SessionRunner } from '../../components/views/SessionRunner';
import { createDefaultScene, createDefaultSession } from '../../utils/entityUtils';
import type { Campaign, SessionLog } from '../../types/index';

afterEach(cleanup);

const scene = {
    ...createDefaultScene(),
    id: 'scene-1',
    title: 'The Drowned Gate',
    type: 'combat',
    description: 'Water pours through the portcullis.',
    npcIds: ['npc-1'],
};

const campaign = {
    id: 'camp-1',
    title: 'Test Campaign',
    setting: 'A world',
    settingType: 'custom',
    dmStyle: 'power',
    featureOverrides: { 'combat-tracker': true, 'secrets-tracker': true },
    npcs: [{ id: 'npc-1', name: 'Aldric', stats: 'HP: 12', traits: 'gruff', relationships: [] }],
    locations: [],
    factions: [],
    items: [],
    adventures: [{ id: 'adv-1', title: 'The Sunken Vault', scenes: [scene] }],
    articles: [],
    sessionLogs: [],
    playerCharacters: [],
    plots: [],
    notes: [],
    secrets: [],
    activeSceneId: 'scene-1',
    activeEncounter: {
        id: 'enc-1',
        name: 'Gate Fight',
        round: 1,
        activeCombatantIndex: 0,
        combatants: [
            { id: 'c-1', name: 'Aldric', type: 'npc', initiative: 12, hp: 12, maxHp: 12, notes: '' },
        ],
    },
} as unknown as Campaign;

const sessionLog = {
    ...createDefaultSession(),
    id: 'log-1',
    title: 'Session 1',
    date: new Date().toISOString(),
    adventureId: 'adv-1',
    plannedSceneIds: ['scene-1'],
    structuredNotes: [],
    relatedPlotIds: [],
    encounterLog: [],
    summary: '',
    startedAt: new Date().toISOString(),
} as unknown as SessionLog;

function renderRunner() {
    return render(
        <ToastProvider>
        <ConfirmDialogProvider>
        <SessionRunner
            campaign={campaign}
            sessionLog={sessionLog}
            isMockMode={true}
            onEndSession={() => {}}
            onOpenCoach={() => {}}
        />
        </ConfirmDialogProvider>
        </ToastProvider>
    );
}

/** Go to the Tools tab and open the Combat Tracker from it, as a phone does. */
const openCombatTracker = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Tools' }));
  fireEvent.click(screen.getByRole('button', { name: /combat tracker/i }));
};

describe('wp-e-app-shell #57 — a phone\'s quick tools are keyboard operable', () => {
  it('has no second menu, and every quick tool in the Tools tab is a button that takes focus', () => {
    renderRunner();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.queryByRole('button', { name: /quick tools/i })).toBeNull();

    const toolsTab = screen.getByRole('button', { name: 'Tools' });
    toolsTab.focus();
    expect(document.activeElement === toolsTab).toBe(true);
    fireEvent.click(toolsTab);

    for (const name of [/dm coach/i, /dice roller/i, /combat tracker/i, /leads & lore/i]) {
      const tool = screen.getAllByRole('button', { name }).at(-1)!;
      tool.focus();
      expect(document.activeElement === tool).toBe(true);
    }
  });
});

describe('wp-e-app-shell #56 — the Combat Tracker slide-out is a real dialog', () => {
  it('exposes role="dialog" + aria-modal and closes on Escape', () => {
        renderRunner();
    openCombatTracker();

        const dialog = screen.getByRole('dialog');
        expect(dialog.getAttribute('aria-modal')).toBe('true');

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).toBeNull();
    });

  it('does not close when a stacked dialog on top already consumed the Escape (verifier idx 56 residual)', () => {
        renderRunner();
    openCombatTracker();
        expect(screen.getByRole('dialog')).toBeTruthy();

        // Simulate a modal opened ON TOP of the combat panel (e.g.
        // SessionEndWizard) consuming Escape for itself, the same way
        // DialogShell's own guard expects — the underlying document-level
        // listener must respect defaultPrevented and leave the combat panel
        // open.
        const evt = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        evt.preventDefault();
        act(() => { document.dispatchEvent(evt); });

        expect(screen.getByRole('dialog')).toBeTruthy();
    });
});
