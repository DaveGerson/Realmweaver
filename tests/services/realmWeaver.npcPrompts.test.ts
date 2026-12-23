import { describe, it, expect, vi, beforeEach } from 'vitest';

const core = vi.hoisted(() => ({
  generateWithSchema: vi.fn(),
}));

vi.mock('../../services/ai/core', () => ({
  generateWithSchema: core.generateWithSchema,
  generateText: vi.fn(),
  generateChatCompletion: vi.fn(),
}));

const { npcSchema, generateNpc } = await import('../../services/ai/realmWeaver');
const { generateStarterNpcs } = await import('../../services/ai/evocationWizard');

const MINIMAL_NPC_RESPONSE = {
  name: 'Maren Fenwick',
  description: 'Tall harbour clerk in a waxed canvas coat with ink-stained cuffs.',
  traits: 'Answers in short practical sentences; checks boots before faces; rubs chalk dust off her thumb when thinking.',
  exampleQuote: "Put the salt barrels by the dry wall — the roof leaks over the steps.",
  backstory: 'Kept cargo tallies on the river barges for twelve years before taking the pier ledger.',
  motivations: 'Keep the winter grain dry and settle her brother’s dock debt.',
  secrets: 'She altered two manifest dates last month to hide an unmarked crate.',
  stats: 'Commoner with high Investigation.',
};

beforeEach(() => {
  core.generateWithSchema.mockReset();
});

describe('realmWeaver.npcSchema — grounded traits and exampleQuote contract', () => {
  it('preserves exact property keys and required fields', () => {
    expect(Object.keys(npcSchema.properties)).toEqual([
      'name',
      'description',
      'traits',
      'exampleQuote',
      'backstory',
      'motivations',
      'secrets',
      'stats',
    ]);
    expect(npcSchema.required).toEqual([
      'name',
      'description',
      'traits',
      'exampleQuote',
      'backstory',
      'motivations',
      'secrets',
      'stats',
    ]);
  });

  it('guides traits toward concrete playable habits and forbids cartoonish accents or vibe labels', () => {
    const traitsDesc = npcSchema.properties.traits.description.toLowerCase();

    expect(traitsDesc).toContain('2-3 concrete, grounded');
    expect(traitsDesc).toContain('directness');
    expect(traitsDesc).toContain('sentence pace');
    expect(traitsDesc).toContain('notice');
    expect(traitsDesc).toContain('dodge');
    expect(traitsDesc).toContain('ordinary physical habit');

    expect(traitsDesc).toContain('eye-dialect');
    expect(traitsDesc).toContain('theatrical gimmicks');
    expect(traitsDesc).not.toContain('speaks with a pronounced lisp');

    for (const bannedVibe of ['gruff', 'wry', 'cynical', 'sharp-tongued', 'roguish']) {
      expect(traitsDesc).toContain(bannedVibe);
    }
  });

  it('guides exampleQuote toward a plain mid-task line and forbids mottos, proverbs, or boasts', () => {
    const quoteDesc = npcSchema.properties.exampleQuote.description.toLowerCase();

    expect(quoteDesc).toContain('ordinary, plain spoken line');
    expect(quoteDesc).toContain('practical job or conversation');
    expect(quoteDesc).toContain('everyday words');
    expect(quoteDesc).toContain('natural contractions');

    for (const bannedPattern of ['motto', 'proverb', 'catchphrase', 'stacked metaphor', 'tough-guy boast']) {
      expect(quoteDesc).toContain(bannedPattern);
    }
  });
});

describe('realmWeaver.generateNpc — npcConfig.fieldInstructions alignment', () => {
  it('passes npcSchema and grounded traits/exampleQuote instructions to generateWithSchema', async () => {
    core.generateWithSchema.mockResolvedValue({ ...MINIMAL_NPC_RESPONSE });

    const npc = await generateNpc(
      'A dockside quartermaster who weighs every crate twice.',
      'Harbor town campaign',
    );

    expect(core.generateWithSchema).toHaveBeenCalledTimes(1);
    const [prompt, schema, instructions, , modelName, campaignContext] =
      core.generateWithSchema.mock.calls[0];

    expect(prompt).toBe('A dockside quartermaster who weighs every crate twice.');
    expect(schema).toBe(npcSchema);
    expect(modelName).toBe('standard');
    expect(campaignContext).toBe('Harbor town campaign');

    const text = String(instructions);
    expect(text).toContain('**traits:**');
    expect(text).toContain('**exampleQuote:**');

    const lower = text.toLowerCase();
    expect(lower).toContain('directness');
    expect(lower).toContain('sentence pace');
    expect(lower).toContain('eye-dialect');
    expect(lower).toContain('theatrical gimmicks');
    for (const bannedVibe of ['gruff', 'wry', 'cynical', 'sharp-tongued', 'roguish']) {
      expect(lower).toContain(bannedVibe);
    }

    expect(lower).toContain('ordinary, plain spoken line');
    expect(lower).toContain('practical job or conversation');
    expect(lower).toContain('natural contractions');
    expect(lower).toContain('tough-guy boast');

    expect(npc.knowsPlayerHistory).toEqual([]);
    expect(npc.relationships).toEqual([]);
    expect(npc.history).toEqual([]);
  });

  it('reuses the grounded NPC fields and allows optional relationships only in starter drafts', async () => {
    core.generateWithSchema.mockResolvedValue({ npcs: [{ ...MINIMAL_NPC_RESPONSE }] });

    await generateStarterNpcs('A rain-soaked river port built on limestone barges.');

    expect(core.generateWithSchema).toHaveBeenCalledTimes(1);
    const schema = core.generateWithSchema.mock.calls[0][1] as {
      properties: { npcs: { items: unknown } };
    };
    expect(schema.properties.npcs.items).toEqual({
      ...npcSchema,
      properties: {
        ...npcSchema.properties,
        relationships: {
          type: 'array',
          items: expect.objectContaining({ required: ['targetId', 'relationType', 'description'] }),
        },
      },
    });
    expect(npcSchema.properties).not.toHaveProperty('relationships');
  });
});
