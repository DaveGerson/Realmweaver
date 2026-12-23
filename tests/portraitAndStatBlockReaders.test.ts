import { describe, expect, it } from 'vitest';
import { readGeneratedStatBlock, readGeneratedTactics } from '../services/ai/statBlocks';
import { safePortraitUrl } from '../utils/portraitUrl';

describe('a character’s portrait', () => {
  it('is only ever a small picture kept in the campaign', () => {
    const picture = 'data:image/png;base64,iVBORw0KGgo=';
    expect(safePortraitUrl(picture)).toBe(picture);
    for (const refused of ['https://example.com/a.png', 'data:image/svg+xml;base64,PHN2Zz4=', 'javascript:alert(1)', `data:image/png;base64,${'A'.repeat(120_000)}`, 4, null]) {
      expect(safePortraitUrl(refused)).toBeNull();
    }
  });
});

describe('a drafted stat block', () => {
  it('keeps the GM’s name and the numbers a fight needs', () => {
    const block = readGeneratedStatBlock({ name: 'Something else', ac: 15, hp: { average: 52, formula: '8d8 + 16' }, cr: '3', actions: [{ name: 'Hook', text: 'Melee.' }] }, 'Reaver Captain');
    expect(block).toMatchObject({ name: 'Reaver Captain', ac: { value: 15 }, hp: { average: 52 } });
  });

  it('is refused without armor class or hit points', () => {
    expect(() => readGeneratedStatBlock({ cr: '3' }, 'Reaver Captain')).toThrow(/armor class and hit points/);
    expect(() => readGeneratedStatBlock('sorry', 'Reaver Captain')).toThrow();
  });
});

describe('a drafted tactics brief', () => {
  const brief = { wants: 'The bridge.', opening: 'Charges.', targets: 'The leader.', signature: 'Hook and drag.', breaksWhen: 'Half his men fall.' };

  it('is marked as drafted, trimmed, and without what the model invented', () => {
    expect(readGeneratedTactics({ ...brief, wants: ` ${'x'.repeat(400)}`, mood: 'grim' })).toEqual({ ...brief, wants: 'x'.repeat(300), writtenBy: 'ai' });
  });

  it('is refused when part of it is missing', () => {
    expect(() => readGeneratedTactics({ ...brief, opening: ' ' })).toThrow(/left out part/);
  });
});
