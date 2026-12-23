import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../services/ai/core', () => ({
  generateWithSchema: vi.fn(async () => ({})),
  generateText: vi.fn(async () => 'ok'),
  generateChatCompletion: vi.fn(async () => 'ok'),
}));

import * as core from '../../services/ai/core';
import * as aiService from '../../services/aiService';

beforeEach(() => {
  vi.mocked(core.generateText).mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('dmCoach narration persona craft framing', () => {
  it('uses pure tabletop craft framing without real-person DM names', async () => {
    await aiService.generateNarration('Describe the flooded crypt.', 'Campaign: Ironhaven', false, false);

    const [prompt, , , , instructions] = vi.mocked(core.generateText).mock.calls[0];
    expect(String(prompt)).toBe('Request: "Describe the flooded crypt."');
    const instructionsText = String(instructions ?? '');
    expect(instructionsText).toContain(
      'You are a master tabletop Dungeon Master skilled in reactive worldbuilding, vivid NPC characterization, and dramatic stakes.',
    );
    expect(instructionsText).not.toMatch(
      /\b(mulligan|mercer|iyengar|murphy|murph|burch|martin|perkins|colville|aabria|brennan)\b|critical role|dimension 20|how do you want to do this/i,
    );
  });
});
