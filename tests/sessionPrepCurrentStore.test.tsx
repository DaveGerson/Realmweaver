// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithConfirm as render } from './helpers/renderWithConfirm';
import type { Campaign, SessionLog } from '../types';
import { makeTestStore } from './helpers/testStoreFactory';

type Store = ReturnType<typeof import('../services/campaignService').createCampaignStore>;
const h = vi.hoisted(() => ({ service: null as Store | null, whenSynced: vi.fn<() => Promise<void>>() }));
vi.mock('../services/campaignService', () => ({
  campaignService: {
    getActiveCampaign: () => h.service!.getActiveCampaign(),
    inDocument: <T,>(id: string, write: () => T) => h.service!.inDocument(id, write),
    createSessionLog: (data: Omit<SessionLog, 'id'>) => h.service!.createSessionLog(data),
    updateSessionLog: (id: string, data: Partial<SessionLog>) => h.service!.updateSessionLog(id, data),
    goLive: (id: string) => h.service!.goLive(id),
    whenSynced: () => h.whenSynced(),
  },
}));
vi.mock('@/services/aiService', () => ({ hasColdOpenMaterial: () => false }));

import { SessionPrepWizard } from '../components/dialogs/SessionPrepWizard';

const gotoStep = (label: RegExp) => fireEvent.click(within(screen.getByRole('navigation', { name: /wizard steps/i })).getByRole('button', { name: label }));
const session = (isCompleted = false): Omit<SessionLog, 'id'> => ({
  title: 'The Brass Lantern', status: 'planned', sessionDate: '2026-04-01', plannedSceneIds: [], relatedPlotIds: [],
  prepNotes: 'Watch the water.', runningNotes: '', structuredNotes: [], encounterLog: [],
  beats: [{ id: 'beat-1', title: 'Meet the ferryman', isCompleted, notes: 'At the quay.' }],
  recap: '', notableEvents: '', looseEnds: '',
});

let service: Store;
let campaign: Campaign;
let draftId: string;
beforeEach(async () => {
  const { createCampaignStore } = await vi.importActual<typeof import('../services/campaignService')>('../services/campaignService');
  service = makeTestStore(createCampaignStore, 'Invented Harbor').service;
  h.service = service;
  h.whenSynced.mockReset().mockResolvedValue();
  draftId = service.createSessionLog(session());
  campaign = service.getActiveCampaign()!;
});
afterEach(cleanup);

describe('SessionPrepWizard reads current stored targets before saving', () => {
  it.each([
    ['deleted', 'Save draft'], ['active', 'Save draft'], ['completed', 'Save draft'],
    ['deleted', 'Go Live'], ['active', 'Go Live'], ['completed', 'Go Live'],
  ] as const)('keeps form edits and reports no success after the target becomes %s (%s)', (change, action) => {
    const onSaveDraft = vi.fn();
    const onComplete = vi.fn();
    render(<SessionPrepWizard campaign={campaign} draftSessionId={draftId} onSaveDraft={onSaveDraft} onComplete={onComplete} onClose={vi.fn()} />);
    gotoStep(/^Go Live/i);
    fireEvent.change(screen.getByRole('textbox', { name: /session title/i }), { target: { value: 'Keep my unsaved title' } });
    // Intentionally do not rerender: another writer can update the store before
    // React delivers the new campaign prop to this already-open dialog.
    if (change === 'deleted') service.deleteSessionLog(draftId);
    else if (change === 'active') service.goLive(draftId);
    else service.updateSessionLog(draftId, { status: 'completed' });
    const before = service.getActiveCampaign();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${action}$`, 'i') }));
    expect(service.getActiveCampaign()).toBe(before);
    expect(onSaveDraft).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Draft saved$/i)).toBeNull();
    expect(screen.getByRole('alert').textContent).toMatch(/no longer|not available/i);
    expect((screen.getByRole('textbox', { name: /session title/i }) as HTMLInputElement).value).toBe('Keep my unsaved title');

    // A failed Go Live must not latch the wizard. Restoring the planned target
    // permits an intentional retry, using the text still in the form.
    if (change !== 'deleted') {
      service.updateSessionLog(draftId, { status: 'planned' });
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${action}$`, 'i') }));
      expect(action === 'Go Live' ? onComplete : onSaveDraft).toHaveBeenCalledWith(draftId);
      expect(service.getActiveCampaign()!.sessionLogs.find(log => log.id === draftId)!.title).toBe('Keep my unsaved title');
    }
  });

  it.each([true, false])('preserves a beat completion changed to %s after Resume while saving the edited title', isCompleted => {
    service.updateSessionLog(draftId, { beats: [{ ...session().beats![0], isCompleted: !isCompleted }] });
    campaign = service.getActiveCampaign()!;
    render(<SessionPrepWizard campaign={campaign} draftSessionId={draftId} onComplete={vi.fn()} onClose={vi.fn()} />);
    gotoStep(/^Beats/i);
    fireEvent.change(screen.getByRole('textbox', { name: /^Beat 1$/i }), { target: { value: 'Ask the ferryman about the bell' } });
    service.updateSessionLog(draftId, { beats: [{ ...session().beats![0], isCompleted }] });
    fireEvent.click(screen.getByRole('button', { name: /^Save draft$/i }));
    expect(service.getActiveCampaign()!.sessionLogs.find(log => log.id === draftId)!.beats).toEqual([
      { ...session().beats![0], title: 'Ask the ferryman about the bell', isCompleted },
    ]);
  });

  it.each(['Save draft', 'Go Live'])('rejects a stale document before saving or invoking the caller (%s)', action => {
    const onComplete = vi.fn((id: string) => service.goLive(id));
    const onSaveDraft = vi.fn();
    render(<SessionPrepWizard campaign={campaign} draftSessionId={draftId} onSaveDraft={onSaveDraft} onComplete={onComplete} onClose={vi.fn()} />);
    gotoStep(/^Go Live/i);
    fireEvent.change(screen.getByRole('textbox', { name: /session title/i }), { target: { value: 'An intentional harbor opening' } });
    service.prepareNewCampaign();
    service.createCampaign('Other invented document', '', 'custom');
    // Separate imported documents can contain the same session ID. Match the
    // production completion callback, which also calls goLive on the active doc.
    const copyId = service.createSessionLog(session());
    service.updateSessionLog(copyId, { id: draftId });
    const before = service.getState();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${action}$`, 'i') }));
    expect(service.getState()).toBe(before);
    expect(onComplete).not.toHaveBeenCalled();
    expect(onSaveDraft).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/campaign is no longer open/i);
    expect((screen.getByRole('textbox', { name: /session title/i }) as HTMLInputElement).value).toBe('An intentional harbor opening');
  });

  it('clears an earlier success notice when a draft saved in this sitting is deleted elsewhere', () => {
    const onSaveDraft = vi.fn();
    render(<SessionPrepWizard campaign={campaign} onSaveDraft={onSaveDraft} onComplete={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Save draft$/i }));
    const createdId = onSaveDraft.mock.calls[0][0] as string;
    expect(screen.getByText(/^Draft saved$/i)).toBeTruthy();
    service.deleteSessionLog(createdId);
    const before = service.getActiveCampaign();
    onSaveDraft.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /^Save draft$/i }));
    expect(service.getActiveCampaign()).toBe(before);
    expect(onSaveDraft).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Draft saved$/i)).toBeNull();
    expect(screen.getByRole('alert').textContent).toMatch(/no longer available/i);
  });

  it('keeps a fresh form when its campaign is removed before saving', () => {
    const onSaveDraft = vi.fn();
    render(<SessionPrepWizard campaign={campaign} onSaveDraft={onSaveDraft} onComplete={vi.fn()} onClose={vi.fn()} />);
    service.deleteCampaign(campaign.id);
    const before = service.getState();
    fireEvent.click(screen.getByRole('button', { name: /^Save draft$/i }));
    expect(service.getState()).toBe(before);
    expect(onSaveDraft).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/campaign is no longer open/i);
  });
});

