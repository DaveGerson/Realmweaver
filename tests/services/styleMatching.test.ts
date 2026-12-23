import { describe, it, expect, vi, beforeEach } from 'vitest';

const core = vi.hoisted(() => ({
  generateText: vi.fn(),
}));

vi.mock('../../services/ai/core', () => ({
  generateText: core.generateText,
  generateWithSchema: vi.fn(),
  generateChatCompletion: vi.fn(),
}));

const { analyzeWritingStyle } = await import('../../services/ai/styleMatching');

beforeEach(() => {
  core.generateText.mockReset();
});

describe('styleMatching — narration scope & plain-dialogue guard', () => {
  it('analyzeWritingStyle scopes the guide to narration, keeps spoken dialogue plain, and sends the samples as the request', async () => {
    core.generateText.mockResolvedValue('  Sparse sensory narration; keep spoken dialogue plain and direct.  ');

    const result = await analyzeWritingStyle(
      [
        'too short',
        'Rain beads along the slate eaves while lantern light pools across the cobbles.',
        'The toll bridge creaks under wet timber wagons, smelling of tar and river silt.',
      ],
      'River valley frontier setting',
    );

    expect(result).toBe('Sparse sensory narration; keep spoken dialogue plain and direct.');
    expect(core.generateText).toHaveBeenCalledTimes(1);

    const [prompt, modelName, campaignContext, , instructions] = core.generateText.mock.calls[0];
    const promptText = String(prompt);
    const instructionsText = String(instructions ?? '');
    const lower = instructionsText.toLowerCase();

    expect(lower).toContain('narration, description, and atmosphere');
    expect(lower).toContain('spoken npc dialogue');
    expect(lower).toContain('plain, direct, and grounded');
    expect(lower).toContain('literary metaphors');
    expect(lower).toContain('aphorisms');
    expect(lower).toContain('stylized catchphrases');

    expect(promptText).toContain('--- Sample 1 ---');
    expect(promptText).toContain('Rain beads along the slate eaves');
    expect(promptText).toContain('--- Sample 2 ---');
    expect(promptText).not.toContain('too short');

    expect(modelName).toBe('standard');
    expect(campaignContext).toBe('River valley frontier setting');
  });

  it('returns an empty string without calling generateText when no sample exceeds 20 characters', async () => {
    const result = await analyzeWritingStyle(['   ', 'short note']);

    expect(result).toBe('');
    expect(core.generateText).not.toHaveBeenCalled();
  });

  it('caps the returned style guide at 1200 characters', async () => {
    core.generateText.mockResolvedValue('x'.repeat(1500));

    const result = await analyzeWritingStyle([
      'Moss creeps across the watchtower steps, smelling of damp cedar and iron.',
    ]);

    expect(result).toHaveLength(1200);
  });
});
