/**
 * "Draft zones": what the AI is asked, and what is made of its answer (`services/ai/zoneDrafts.ts`), with the mock and
 * the facade's switch. What the GM then keeps is in `tests/components/ZoneDrafts.test.tsx`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Location } from '@/types/index';

const core = vi.hoisted(() => ({ generateWithSchema: vi.fn() }));
vi.mock('../../services/ai/core', () => ({
  generateWithSchema: core.generateWithSchema, generateText: vi.fn(), generateChatCompletion: vi.fn(),
}));
const { generateZoneDrafts } = await import('../../services/aiService');

const barn: Location = {
  id: 'loc-barn', name: 'The Tithe Barn', description: 'A tall barn with a hay loft.', secrets: 'A trapdoor under the straw.',
  aspects: ['Dust hangs in the light.'], subLocationIds: [], loot: [{ id: 'l1', description: 'A ledger behind the beam.' }],
  connections: [{ id: 'c1', targetLocationId: 'loc-yard', description: 'Double doors onto the yard.' }],
  pointsOfInterest: [{
    id: 'p1', name: 'The hoist', passivePerceptionDC: 12, description: 'A rope and pulley over the floor.',
    investigationChecks: [], interactions: [{ id: 'i1', description: 'Someone cuts the rope', outcome: 'a crate falls' }],
  }],
  history: [{ id: 'h1', summary: 'The north ladder burned.', referenceType: 'session', referenceId: 's1' }],
  zones: [{ id: 'loft', label: 'The loft', tags: ['high ground'], adjacent: ['floor'], seen: false, ground: 'Up 15 ft', ways: [{ to: 'floor', words: 'a drop' }] },
    { id: 'floor', label: 'The floor', tags: [], adjacent: [], seen: false }],
};
const draft = (more: object = {}) => ({ label: 'The floor', takenFrom: 'A tall barn', ...more });
const answer = (value: unknown) => {
  core.generateWithSchema.mockResolvedValue(value);
  return generateZoneDrafts(barn, false, 'THE CAMPAIGN');
};

beforeEach(() => {
  core.generateWithSchema.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('asking for zones', () => {
  it('sends everything the place says and the zones it has, once, with the campaign', async () => {
    await answer({ zones: [draft()] });
    expect(core.generateWithSchema).toHaveBeenCalledOnce();
    const [prompt, , , , , context] = core.generateWithSchema.mock.calls[0];
    for (const said of [
      'The Tithe Barn', 'hay loft', 'trapdoor under the straw', 'Dust hangs', 'ledger behind the beam', 'onto the yard',
      'The hoist', 'pulley', 'cuts the rope', 'a crate falls', 'north ladder burned', 'high ground', 'Up 15 ft', 'The floor (a drop)',
    ]) expect(prompt).toContain(said);
    expect(context).toBe('THE CAMPAIGN');
  });

  it('asks for a place with nothing but a name', async () => {
    core.generateWithSchema.mockResolvedValue({ zones: [] });
    await generateZoneDrafts({ id: 'preview', name: 'The Mill' } as Location);
    const [prompt] = core.generateWithSchema.mock.calls[0];
    expect(prompt).toBe('Name: The Mill');
  });

  it('passes on why a call failed', async () => {
    core.generateWithSchema.mockRejectedValue(new Error('No key'));
    await expect(generateZoneDrafts(barn)).rejects.toThrow('No key');
  });
});

describe('the answer', () => {
  it('is read whole, with a way that is one way only when it says so', async () => {
    expect(await answer({
      zones: [draft({
        tags: ['cover', ' Cover ', ''], ground: ' Level,\n straw ', ways: [{ to: 'The loft', words: 'a ladder' }, { to: 'The pit', oneWay: true }, { words: 'nowhere' }, 'odd'],
      })],
    })).toEqual([{
      label: 'The floor', tags: ['cover'], ground: 'Level, straw', takenFrom: 'A tall barn',
      ways: [{ to: 'The loft', words: 'a ladder', oneWay: false }, { to: 'The pit', words: '', oneWay: true }],
    }]);
  });

  it('is at most six zones, each short enough for its boxes, and a zone with no name is left out', async () => {
    const long = 'straw and dust '.repeat(40);
    const drafts = await answer([{ takenFrom: 'x' }, ...Array.from({ length: 9 }, (_, n) => draft({ label: `Bay ${n}`, ground: long, ways: [{ to: 'Bay 1', words: long }] }))]);
    expect(drafts.map(({ label }) => label)).toEqual(['Bay 0', 'Bay 1', 'Bay 2', 'Bay 3', 'Bay 4', 'Bay 5']);
    expect(drafts[0].ground.length).toBeLessThanOrEqual(200);
    expect(drafts[0].ways[0].words.length).toBeLessThanOrEqual(120);
    expect(long.startsWith(`${drafts[0].ground} `), 'cut in the middle of a word').toBe(true);
  });

  it.each([null, undefined, {}, { zones: 'none' }, 'no', 7])('is no zones when it is %j', async (value) => {
    expect(await answer(value)).toEqual([]);
  });
});

it('drafts zones that lead to each other in Mock Mode, and calls no model', async () => {
  vi.useFakeTimers();
  const pending = generateZoneDrafts(barn, true, 'THE CAMPAIGN');
  await vi.runAllTimersAsync();
  const drafts = await pending;
  const names = drafts.map(({ label }) => label);
  expect(names.length).toBeGreaterThan(1);
  for (const { ground, takenFrom, ways } of drafts) {
    expect(ground && takenFrom).toBeTruthy();
    expect(names).toEqual(expect.arrayContaining(ways.map(({ to }) => to)));
  }
  expect(core.generateWithSchema).not.toHaveBeenCalled();
});
