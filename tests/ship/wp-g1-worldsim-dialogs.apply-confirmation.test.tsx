// @vitest-environment jsdom
/**
 * wp-g1-worldsim-dialogs — finding #24
 *
 * `handleApply` (components/dialogs/WorldSimulationWizard.tsx:162) mutates the
 * campaign, calls `onApplyEvents(approved)` and only then `setStep('applied')`.
 * App.tsx:563 wires `onApplyEvents={() => setIsWorldSimOpen(false)}`, so the
 * wizard unmounts in the same batch and the 'applied' confirmation branch plus
 * its "Done" button are dead code: the DM sees the modal vanish with no
 * feedback that three entities were just mutated and persisted.
 *
 * Contract for the fix (keeping App.tsx's existing close-on-apply wiring):
 *   1. `handleApply` applies the events and shows the 'applied' confirmation.
 *   2. `onApplyEvents` (which the parent uses to close the wizard) is NOT
 *      called during handleApply — it is deferred until the DM acknowledges.
 *   3. Clicking "Done" then notifies the parent with the approved events.
 */

import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import type { Campaign } from '../../types/index';

const h = vi.hoisted(() => ({ events: [] as any[], currentCampaign: null as any, updateNpc: vi.fn(), updateFaction: vi.fn() }));

vi.mock('../../services/aiService', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../services/aiService')>();
    return {
        ...actual,
        generateWorldEvents: vi.fn(async () => h.events),
    };
});

vi.mock('../../services/campaignService', () => ({
    campaignService: {
        getActiveCampaign: () => h.currentCampaign,
        updateNpc: h.updateNpc, updateFaction: h.updateFaction, updateLocation: vi.fn(),
        updatePlot: vi.fn(), updateAdventure: vi.fn(),
    inDocument: (_id: string, write: () => unknown) => write(),
    createNote: (note: object) => {
      h.currentCampaign = { ...h.currentCampaign, notes: [...h.currentCampaign.notes, { ...note, id: 'note-1' }] };
      return 'note-1';
    },
    },
}));

import { WorldSimulationWizard } from '../../components/dialogs/WorldSimulationWizard';
import { TEST_TIMEOUT } from '../helpers/waits';

// Each test renders the World Simulation wizard: on a loaded machine one passed CI's default 5 s a
// test (5.5 s at load ~20).
vi.setConfig({ testTimeout: TEST_TIMEOUT });

const campaign = {
    id: 'c1', title: 'Ashfall', settingType: 'custom', setting: 'A dying empire',
    articles: [], adventures: [], factions: [{ id: 'fac-1', name: 'Iron Circle', goals: 'Control trade.' } as any],
    npcs: [{ id: 'npc-1', name: 'The Gray Warden', motivations: 'Protect the pass.', relationships: [], history: [] } as any],
    locations: [], items: [], sessionLogs: [], playerCharacters: [], plots: [], notes: [],
} as unknown as Campaign;

afterEach(() => {
    h.events = [];
    h.currentCampaign = null;
    h.updateNpc.mockClear();
    h.updateFaction.mockClear();
    cleanup();
});

beforeEach(() => {
    h.currentCampaign = {
        ...campaign,
        npcs: campaign.npcs.map((entity) => ({ ...entity })),
        factions: campaign.factions.map((entity) => ({ ...entity })),
    };
    h.updateNpc.mockImplementation((id, patch) => {
        h.currentCampaign = {
            ...h.currentCampaign,
            npcs: h.currentCampaign.npcs.map((row: any) => row.id === id ? { ...row, ...patch } : row),
        };
    });
    h.updateFaction.mockImplementation((id, patch) => {
        h.currentCampaign = {
            ...h.currentCampaign,
            factions: h.currentCampaign.factions.map((row: any) => row.id === id ? { ...row, ...patch } : row),
        };
    });
});

/** Mirrors App.tsx: the parent closes (unmounts) the wizard on onApplyEvents. */
const AppLikeHost: React.FC<{ onApply: (e: any[]) => void }> = ({ onApply }) => {
    const [open, setOpen] = React.useState(true);
    if (!open) return <button type="button" onClick={() => setOpen(true)}>Open simulation again</button>;
    return (
        <WorldSimulationWizard
            campaign={campaign}
            isMockMode={true}
            onClose={() => setOpen(false)}
            onApplyEvents={(events) => { onApply(events); setOpen(false); }}
        />
    );
};

describe('WorldSimulationWizard confirms a destructive apply before closing', () => {
    it('shows the applied confirmation instead of closing immediately, and notifies the parent on Done', async () => {
        h.events = [{
            id: 'evt-1',
            title: 'The Circle Moves',
            description: 'Wagons roll east under new banners.',
            affectedEntityIds: ['npc-1'],
            affectedEntityTypes: ['npc'],
            suggestedUpdates: [{ entityId: 'npc-1', entityType: 'npc', field: 'motivations', currentValue: 'Protect the pass.', proposedValue: 'Protect the pass, and hunt the informant.' }],
            severity: 'major',
            category: 'faction',
        }];

        const onApply = vi.fn();
        render(<AppLikeHost onApply={onApply} />);

        fireEvent.click(screen.getByRole('button', { name: /Simulate World/i }));
    expect(await screen.findByText('Wagons roll east under new banners.')).toBeTruthy();
        fireEvent.click(await screen.findByRole('button', { name: /^Apply/i }));

        // The mutation happened...
        expect(h.updateNpc).toHaveBeenCalled();
        // ...and the DM is told so, rather than the modal vanishing silently.
        expect(screen.getByText(/Campaign text updated/i)).toBeTruthy();
        expect(screen.getByText('1 text change saved across 1 campaign entry.')).toBeTruthy();
    // The events it approved are kept, and the summary says where.
    expect(h.currentCampaign.notes[0].content).toBe('The Circle Moves\nWagons roll east under new banners.');
    expect(screen.getByText(/Campaign Notes/).textContent).toContain(h.currentCampaign.notes[0].title);
        expect(onApply).not.toHaveBeenCalled();
        expect(screen.queryByTestId('closed')).toBeNull();

        // Acknowledging hands the approved events to the parent, which closes.
        fireEvent.click(screen.getByRole('button', { name: /^Done$/i }));
        expect(onApply).toHaveBeenCalledTimes(1);
        expect(onApply.mock.calls[0][0]).toHaveLength(1);
        expect(screen.getByRole('button', { name: 'Open simulation again' })).toBeTruthy();
        expect(h.currentCampaign.npcs[0].motivations).toBe('Protect the pass, and hunt the informant.');
        fireEvent.click(screen.getByRole('button', { name: 'Open simulation again' }));
    expect(await screen.findByRole('button', { name: /Simulate World/i })).toBeTruthy();
    });

    it('still notifies the parent if the applied confirmation is dismissed via the header close button instead of Done (finding #24a)', async () => {
        h.events = [{
            id: 'evt-1',
            title: 'The Circle Moves',
            description: 'Wagons roll east under new banners.',
            affectedEntityIds: ['npc-1'],
            affectedEntityTypes: ['npc'],
            suggestedUpdates: [{ entityId: 'npc-1', entityType: 'npc', field: 'motivations', currentValue: 'Protect the pass.', proposedValue: 'Protect the pass, and hunt the informant.' }],
            severity: 'major',
            category: 'faction',
        }];

        const onApply = vi.fn();
        render(<AppLikeHost onApply={onApply} />);

        fireEvent.click(screen.getByRole('button', { name: /Simulate World/i }));
        fireEvent.click(await screen.findByRole('button', { name: /^Apply/i }));
        expect(screen.getByText(/Campaign text updated/i)).toBeTruthy();
        expect(onApply).not.toHaveBeenCalled();

        // Dismiss via the header X instead of clicking "Done" — the DM's
        // acknowledgement of the mutation must not be lost.
        fireEvent.click(screen.getByRole('button', { name: /^Close$/i }));

        expect(onApply).toHaveBeenCalledTimes(1);
        expect(onApply.mock.calls[0][0]).toHaveLength(1);
        expect(screen.getByRole('button', { name: 'Open simulation again' })).toBeTruthy();
    });

    it('reports the number of entity fields actually written, not just the approved event count (finding #24b)', async () => {
        h.events = [{
            id: 'evt-1',
            title: 'The Circle Moves',
            description: 'Wagons roll east under new banners.',
            affectedEntityIds: ['npc-1'],
            affectedEntityTypes: ['npc'],
            // Same-value, missing-entity and invalid-field updates do not
            // write or inflate the result.
            suggestedUpdates: [
                { entityId: 'npc-1', entityType: 'npc', field: 'motivations', currentValue: 'Protect the pass.', proposedValue: 'Protect the pass.' },
                { entityId: 'npc-ghost', entityType: 'npc', field: 'description', currentValue: '', proposedValue: 'A ghost.' },
                { entityId: 'npc-1', entityType: 'npc', field: 'id', currentValue: 'npc-1', proposedValue: 'renamed' },
            ],
            severity: 'major',
            category: 'faction',
        }];

        const onApply = vi.fn();
        render(<AppLikeHost onApply={onApply} />);

        fireEvent.click(screen.getByRole('button', { name: /Simulate World/i }));
        fireEvent.click(await screen.findByRole('button', { name: /^Apply/i }));

        expect(h.updateNpc).not.toHaveBeenCalled();
        expect(screen.getByText('No text changes applied')).toBeTruthy();
        expect(screen.getByText(/No campaign text changed\./i)).toBeTruthy();
        expect(screen.queryByText(/event(s)? applied to your campaign/i)).toBeNull();
    });

    it('counts actual field changes across the campaign entries they changed', async () => {
        h.events = [{
            id: 'evt-1',
            title: 'The Circle Moves',
            description: 'Wagons roll east under new banners.',
            affectedEntityIds: ['npc-1', 'fac-1'],
            affectedEntityTypes: ['npc', 'faction'],
            suggestedUpdates: [
                { entityId: 'npc-1', entityType: 'npc', field: 'motivations', currentValue: 'Protect the pass.', proposedValue: 'Hunt the informant.' },
                { entityId: 'npc-1', entityType: 'npc', field: 'motivations', currentValue: 'Protect the pass.', proposedValue: 'Find the informant.' },
                { entityId: 'npc-1', entityType: 'npc', field: 'description', currentValue: '', proposedValue: 'A hunted veteran.' },
                { entityId: 'fac-1', entityType: 'faction', field: 'goals', currentValue: 'Control trade.', proposedValue: 'Control trade and the eastern road.' },
            ],
            severity: 'major',
            category: 'faction',
        }];

        render(<AppLikeHost onApply={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /Simulate World/i }));
        fireEvent.click(await screen.findByRole('button', { name: /^Apply/i }));

        expect(screen.getByText('3 text changes saved across 2 campaign entries.')).toBeTruthy();
        expect(h.currentCampaign.npcs[0].motivations).toBe('Find the informant.');
        expect(h.currentCampaign.npcs[0].description).toBe('A hunted veteran.');
        expect(h.currentCampaign.factions[0].goals).toBe('Control trade and the eastern road.');
    });
});
