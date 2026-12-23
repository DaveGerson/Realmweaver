/**
 * The Narrator tool, the cold open and both strong starts write text the players hear word for
 * word, so all four requests carry one shared rule that leaves the characters' feelings and
 * choices to their players. This checks who gets the rule, not how it is worded.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../services/ai/core', () => ({
  generateWithSchema: vi.fn(async () => ({})),
  generateText: vi.fn(async () => 'ok'),
  generateChatCompletion: vi.fn(async () => 'ok'),
}));

import * as core from '../../services/ai/core';
import * as dmCoach from '../../services/ai/dmCoach';
import { makeCampaign, makeSessionLog } from './partyKnowledgeFixtures';

const CONTEXT = 'Campaign: Ashfall';
const campaign = makeCampaign({
  sessionLogs: [makeSessionLog({ id: 's1', title: 'Session 1', status: 'completed', recap: 'The party crossed the bridge.' })],
});

const sentInstructions = (): string => {
  const calls = vi.mocked(core.generateText).mock.calls;
  expect(calls).toHaveLength(1);
  return String(calls[0][4] ?? '');
};

beforeEach(() => {
  vi.mocked(core.generateText).mockClear();
});

describe('read-aloud requests leave the player characters to their players', () => {
  const readAloud: [string, () => Promise<string>][] = [
    ['narration', () => dmCoach.generateNarration('Describe the party arriving at the mill.', CONTEXT)],
    ['the cold open', () => dmCoach.generateColdOpen({ campaign, campaignContext: CONTEXT })],
    ['an opening in the middle of the action', () => dmCoach.generateStrongStart({ style: 'action', campaign })],
    [
      'an opening built on earlier material',
      () => dmCoach.generateStrongStart({
        style: 'reincorporate',
        campaign,
        dormantPiece: { kind: 'npc', id: 'n1', label: 'Serah Vane', reason: 'Last seen 3 sessions ago' },
      }),
    ],
  ];

  it.each(readAloud)('%s', async (_name, ask) => {
    await ask();
    expect(dmCoach.READ_ALOUD_RULE).toBeTruthy();
    expect(sentInstructions()).toContain(dmCoach.READ_ALOUD_RULE);
  });

  it('advice meant only for the GM does not carry the rule', async () => {
    await dmCoach.generateImprovisation('They threatened the mayor.', CONTEXT);
    expect(dmCoach.READ_ALOUD_RULE).toBeTruthy();
    expect(sentInstructions()).not.toContain(dmCoach.READ_ALOUD_RULE);
  });
});
