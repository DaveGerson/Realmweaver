/**
 * What the page's AI helpers are told is still open: the lines that stand on the GM's newest written-up list, each with
 * the session that first wrote it (`utils/sessionFacts.ts stillOpen`). A line the GM dropped is never sent back as open.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Core from '../../services/ai/core';
import type { Campaign, SessionLog } from '../../types/index';

const sent = vi.hoisted(() => ({ prompts: [] as string[] }));
vi.mock('../../services/ai/core', async (original) => ({
  ...(await original<typeof Core>()),
  generateWithSchema: vi.fn(async (prompt: string) => {
    sent.prompts.push(prompt);
    return { events: [], summary: 'Told.', highlights: [], activeThreads: [] };
  }),
}));

import { buildLocalCampaignNotesDigest, summarizeCampaignNotesAndLogs } from '../../services/ai/notesCopilot';
import { generateWorldEvents } from '../../services/ai/worldSimulation';
import { sessionDateWords } from '../../utils/sessionDates';

const session = (n: number, looseEnds: string): SessionLog => ({
  id: `s${n}`, title: `Session ${n}`, status: 'completed', sessionDate: `2026-09-0${n}`, plannedSceneIds: [],
  prepNotes: '', relatedPlotIds: [], runningNotes: '', structuredNotes: [], encounterLog: [],
  recap: `Evening ${n}.`, notableEvents: '', looseEnds,
});
const sessions = [session(1, 'Promised Bram a net\nWho paid the thug?'), session(2, '- who paid the thug?')];
const campaign = {
  id: 'c', title: 'Saltmere', setting: 'A harbour.', settingType: 'custom', npcs: [], locations: [], factions: [],
  items: [], plots: [], notes: [], articles: [], adventures: [], playerCharacters: [], sessionLogs: sessions,
} as unknown as Campaign;

beforeEach(() => { sent.prompts = []; });

describe("the GM's open list, as the page's AI helpers read it", () => {
  it('gives the world simulation the standing list only, with where each line began', async () => {
    await generateWorldEvents(campaign, 7);
    expect(sent.prompts[0]).toContain('who paid the thug? (since Session 1)');
    expect(sent.prompts[0]).not.toContain('Promised Bram a net');
  });

  it('lists only standing lines as active threads, however far back they began', () => {
    const digest = buildLocalCampaignNotesDigest([], sessions, 'recent');
    expect(digest.activeThreads).toEqual(['who paid the thug? (since Session 1)']);
  });

  it('tells the notes helper which lines stand, and which were only open at the time', async () => {
    await summarizeCampaignNotesAndLogs([], sessions, 'all', { isMockMode: false });
    const open = sent.prompts[0].split('\n').filter(line => line.includes('(since '));
    expect(open).toEqual([expect.stringContaining('who paid the thug? (since Session 1)')]);
    expect(sent.prompts[0]).toMatch(/Left open at the time: Promised Bram a net/);
  });

  it('tells the notes helper the day a session was played, never its stamp, which an answer would repeat', async () => {
    await summarizeCampaignNotesAndLogs([], [{ ...sessions[0], sessionDate: '2026-12-22T20:33:18.072-08:00' }], 'all', { isMockMode: false });
    expect(sent.prompts[0]).toContain(sessionDateWords('2026-12-22'));
    expect(sent.prompts[0]).not.toContain('2026-12-22');
  });

  it('says nothing is open when nobody has written a session up', async () => {
    await generateWorldEvents({ ...campaign, sessionLogs: [{ ...session(1, 'A plan'), status: 'planned' }] }, 7);
    expect(sent.prompts[0]).not.toContain('A plan');
  });
});
