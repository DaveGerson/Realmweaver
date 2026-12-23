// @vitest-environment jsdom
/**
 * SessionLogEditor Start/End used to update only the log's status. Start could
 * leave the campaign without an active session; End left its active pointers
 * and encounter behind. Both doors must use the Session Runner lifecycle,
 * preserve the single-active-session guard, and target the selected document
 * and session even if a confirmation resolves after navigation.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent, screen, act } from '@testing-library/react';
import type { Campaign, SessionLog } from '../../types/index';
import { makeTestStore } from '../helpers/testStoreFactory';

type Store = ReturnType<typeof import('../../services/campaignService').createCampaignStore>;
const h = vi.hoisted(() => ({
  service: null as Store | null,
  confirm: vi.fn<() => Promise<boolean>>(),
  transcribe: vi.fn<typeof import('../../services/aiService').startAudioTranscription>(),
}));
vi.mock('../../services/campaignService', () => ({
  campaignService: new Proxy({} as Store, { get: (_target, key) => Reflect.get(h.service!, key) }),
}));
vi.mock('../../hooks/useConfirmDialog', () => ({ useConfirmDialog: () => ({ confirm: h.confirm }) }));
vi.mock('../../services/aiService', () => ({
  generateEnhancedText: vi.fn(async () => ''),
  analyzeSessionNotes: vi.fn(async () => ({ entries: [] })),
  startAudioTranscription: h.transcribe,
}));

const { SessionLogEditor } = await import('../../components/editors/SessionLogEditor');
const { ToastProvider } = await import('../../hooks/useToast');

let service: Store;
const planned = (title = 'An evening at the inn'): Omit<SessionLog, 'id'> => ({
  title, status: 'planned', sessionDate: '2026-05-08', plannedSceneIds: [],
  prepNotes: 'The innkeeper has something to say.', relatedPlotIds: [], runningNotes: 'Keep these notes.',
  structuredNotes: [], encounterLog: [], recap: '', notableEvents: '', looseEnds: '',
});
const document = (id: string) => service.getState().campaigns.find(c => c.id === id)!;
const log = (campaign: Campaign, id: string) => campaign.sessionLogs.find(s => s.id === id)!;
function show(id: string, campaign = service.getActiveCampaign()!) {
  const onUpdate = vi.fn(service.updateSessionLog);
  const view = render(<ToastProvider><SessionLogEditor log={log(campaign, id)} campaign={campaign}
    onUpdate={onUpdate} onDelete={vi.fn()} isMockMode={true} /></ToastProvider>);
  return { ...view, onUpdate };
}
function deferConfirmation() {
  let resolve!: (answer: boolean) => void;
  h.confirm.mockImplementationOnce(() => new Promise<boolean>(answer => { resolve = answer; }));
  return (answer: boolean) => act(async () => { resolve(answer); });
}
function addEncounter() {
  service.updateEncounter({ id: 'tavern-fight', round: 2, turnIndex: 0,
    combatants: [{ id: 'bandit', name: 'A bandit', type: 'monster', hp: 3, maxHp: 7, initiative: 12 }] });
}

beforeEach(async () => {
  const { createCampaignStore } = await vi.importActual<typeof import('../../services/campaignService')>('../../services/campaignService');
  service = makeTestStore(createCampaignStore, 'Invented Inn').service;
  h.service = service;
  h.confirm.mockReset().mockResolvedValue(true);
  h.transcribe.mockReset().mockResolvedValue({ stop: async () => {} });
});
afterEach(cleanup);

describe('SessionLogEditor uses the campaign session lifecycle', () => {
  it('disables Start Session and ignores clicks while another log is already active', () => {
    const active = service.createSessionLog(planned('Already running'));
    service.goLive(active);
    const next = service.createSessionLog(planned());
    const { onUpdate } = show(next);
    const before = service.getState();
    const start = screen.getByRole('button', { name: /^start session$/i }) as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    fireEvent.click(start);
    expect(onUpdate).not.toHaveBeenCalledWith(next, expect.objectContaining({ status: 'active' }));
    expect(service.getState()).toBe(before);
    expect(service.getActiveCampaign()!.activeSessionId).toBe(active);
  });

  it('starts the campaign session and first scene, preserving its date and notes', () => {
    service.createFullAdventure({ title: 'A rainy evening', level: 1, hook: '', theme: '', scenes: [
      { title: 'Meet the innkeeper', type: 'social', readAloudText: '', gmNotes: '', rewards: '', skillChecks: [], npcIds: [], status: 'planned' },
    ] });
    const sceneId = service.getActiveCampaign()!.adventures[0].scenes[0].id;
    const id = service.createSessionLog({ ...planned(), plannedSceneIds: [sceneId] });
    show(id);
    const start = screen.getByRole('button', { name: /^start session$/i }) as HTMLButtonElement;
    expect(start.disabled).toBe(false);
    fireEvent.click(start);
    const after = service.getActiveCampaign()!;
    expect(after.activeSessionId).toBe(id);
    expect(after.activeSceneId).toBe(sceneId);
    expect(after.adventures[0].scenes[0].status).toBe('in-progress');
    expect(log(after, id)).toMatchObject({ status: 'active', sessionDate: '2026-05-08', runningNotes: 'Keep these notes.', prepNotes: 'The innkeeper has something to say.' });
    expect(log(after, id).startedAt).toBeTruthy();
    expect(log(after, id).structuredNotes.filter(n => n.content.startsWith('Session started:'))).toHaveLength(1);
    fireEvent.click(start); // stale rendered button cannot start it twice
    expect(log(service.getActiveCampaign()!, id).structuredNotes).toHaveLength(1);
  });

  it.each(['deleted', 'completed', 'another active'] as const)('does not start a stale target after it becomes %s', change => {
    const id = service.createSessionLog(planned());
    show(id);
    if (change === 'deleted') service.deleteSessionLog(id);
    else if (change === 'completed') service.updateSessionLog(id, { status: 'completed' });
    else service.goLive(service.createSessionLog(planned('A later session')));
    const before = service.getState();
    fireEvent.click(screen.getByRole('button', { name: /^start session$/i }));
    expect(service.getState()).toBe(before);
  });

  it('ends the selected session, archives its encounter, and clears campaign pointers exactly once', async () => {
    const id = service.createSessionLog(planned());
    service.goLive(id);
    addEncounter();
    service._updateState(draft => { draft.campaigns[0].activeSceneId = 'inn-scene'; });
    show(id);
    const first = deferConfirmation();
    fireEvent.click(screen.getByRole('button', { name: /^end session$/i }));
    const second = deferConfirmation();
    fireEvent.click(screen.getByRole('button', { name: /^end session$/i }));
    await first(true);
    const after = service.getActiveCampaign()!;
    expect(log(after, id)).toMatchObject({ status: 'completed', runningNotes: 'Keep these notes.' });
    expect(log(after, id).encounterLog).toEqual([expect.objectContaining({ id: 'tavern-fight', sessionId: id })]);
    expect(after.activeSessionId).toBeUndefined();
    expect(after.activeSceneId).toBeUndefined();
    expect(after.activeEncounter).toBeUndefined();
    const beforeSecond = service.getState();
    await second(true);
    expect(service.getState()).toBe(beforeSecond);
  });

  it('keeps the session and encounter when ending is cancelled', async () => {
    const id = service.createSessionLog(planned());
    service.goLive(id);
    addEncounter();
    show(id);
    const reply = deferConfirmation();
    const before = service.getState();
    fireEvent.click(screen.getByRole('button', { name: /^end session$/i }));
    await reply(false);
    expect(service.getState()).toBe(before);
  });

  it('a late confirmation ends only the original document, even with the same log ID open elsewhere', async () => {
    const id = service.createSessionLog(planned());
    service.goLive(id);
    addEncounter();
    const original = service.getActiveCampaign()!.id;
    show(id);
    const reply = deferConfirmation();
    fireEvent.click(screen.getByRole('button', { name: /^end session$/i }));
    service.prepareNewCampaign();
    service.createCampaign('A different campaign', '', 'custom');
    const secondId = service.createSessionLog(planned('Different evening'));
    service.updateSessionLog(secondId, { id });
    service.goLive(id);
    addEncounter();
    const other = service.getActiveCampaign()!;
    await reply(true);
    expect(document(original).activeSessionId).toBeUndefined();
    expect(log(document(original), id).status).toBe('completed');
    expect(log(document(original), id).encounterLog).toHaveLength(1);
    expect(service.getActiveCampaign()).toBe(other);
    expect(other.activeSessionId).toBe(id);
    expect(other.activeEncounter?.id).toBe('tavern-fight');
    expect(log(other, id).status).toBe('active');
  });

  it('keeps Scribe words and targets the original campaign when navigation happens while the microphone stops', async () => {
    const id = service.createSessionLog(planned());
    service.goLive(id);
    const original = service.getActiveCampaign()!.id;
    let stopped!: () => void;
    h.transcribe.mockImplementationOnce(async options => {
      options.onConnected();
      options.onTranscript('The innkeeper promised to help.');
      return { stop: () => new Promise<void>(resolve => { stopped = resolve; }) };
    });
    show(id);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^enable ai scribe$/i })); });
    fireEvent.click(screen.getByRole('button', { name: /^end session$/i }));
    expect(h.confirm).not.toHaveBeenCalled();
    service.prepareNewCampaign();
    service.createCampaign('Another table', '', 'custom');
    const otherId = service.createSessionLog(planned());
    service.goLive(otherId);
    const other = service.getActiveCampaign();
    await act(async () => { stopped(); });
    expect(h.confirm).toHaveBeenCalledOnce();
    expect(log(document(original), id)).toMatchObject({
      status: 'completed', runningNotes: 'Keep these notes.\n\n[AI Scribe]: The innkeeper promised to help.',
    });
    expect(service.getActiveCampaign()).toBe(other);
  });

  it.each(['deleted log', 'deleted document', 'different live session'] as const)('ignores late confirmation after %s', async change => {
      const id = service.createSessionLog(planned());
      service.goLive(id);
      show(id);
      const reply = deferConfirmation();
      fireEvent.click(screen.getByRole('button', { name: /^end session$/i }));
      if (change === 'deleted log') service.deleteSessionLog(id);
      else if (change === 'deleted document') service.deleteCampaign(service.getActiveCampaign()!.id);
      else service.goLive(service.createSessionLog(planned('Next night')));
      const before = service.getState();
      await reply(true);
      expect(service.getState()).toBe(before);
  });
});

// R28-1: with a Session Runner to go to (the app's path), a planned log keeps both doors.
describe('a planned log with a Session Runner offers both doors', () => {
  function showWithRunner(id: string, onGoLive = vi.fn(), campaign = service.getActiveCampaign()!) {
    render(<ToastProvider><SessionLogEditor log={log(campaign, id)} campaign={campaign}
      onUpdate={vi.fn(service.updateSessionLog)} onDelete={vi.fn()} isMockMode={true} onGoLive={onGoLive} /></ToastProvider>);
    return onGoLive;
  }

  it('Start Session starts the log in place and leaves the runner closed', () => {
    const id = service.createSessionLog(planned());
    const onGoLive = showWithRunner(id);
    fireEvent.click(screen.getByRole('button', { name: /^start session$/i }));
    expect(service.getActiveCampaign()!.activeSessionId).toBe(id);
    expect(onGoLive).not.toHaveBeenCalled();
  });

  it('while another log is live, Start Session waits but Run as human DM switches the live session', () => {
    const active = service.createSessionLog(planned('Already running'));
    service.goLive(active);
    const next = service.createSessionLog(planned());
    const onGoLive = showWithRunner(next);
    expect((screen.getByRole('button', { name: /^start session$/i }) as HTMLButtonElement).disabled).toBe(true);
    const run = screen.getByRole('button', { name: /^run as human dm$/i }) as HTMLButtonElement;
    expect(run.disabled).toBe(false);
    expect(run.getAttribute('title')).toBeNull();
    fireEvent.click(run);
    expect(onGoLive).toHaveBeenCalledWith(next);
  });
});
