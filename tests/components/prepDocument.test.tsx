// @vitest-environment jsdom
/**
 * The Prep Document reads like a page, with the prepared fights on it, and Copy still gives Markdown. Nothing the GM
 * wrote is lost on the way to either.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Adventure, EncounterPlan, Location, NPC, Scene, Zone } from '../../types/index';
import { campaign, location } from '../helpers/records';
import { PrepDocumentView } from '../../components/editors/PrepDocumentView';
import { ToastProvider } from '../../hooks/useToast';
import { createDefaultNpc } from '../../utils/entityUtils';

const person = (id: string, over: Partial<NPC>): NPC => ({ ...createDefaultNpc(), id, name: id, ...over });
const scene = (id: string, over: Partial<Scene>): Scene =>
  ({ id, title: id, type: 'social', status: 'planned', readAloudText: '', gmNotes: '', rewards: '', npcIds: [], skillChecks: [], ...over });
const zone = (id: string, label: string, adjacent: string[] = []): Zone => ({ id, label, adjacent, tags: [], seen: false });

const NOTES = [
  'The keeper is **not** alone.',
  '> 3 guards means the alarm is up',
  '- The hatch is trapped',
  '- The rope is cut',
  '2 ** 3 is on the lock',
  '<b>Ring</b> [!bell] twice',
  '',
  'Then the tide turns.',
];

const KEEPER = person('Keeper Orrin', {
  description: 'Stooped.', traits: 'Never blinks.', secrets: 'He put the lamp out.\nHe would do it again.', exampleQuote: '"Not while I hold the key."',
});
const PELL = person('Old Pell', { exampleQuote: 'Saw it all.' });
const GUARD = person('Dock Guard', { kind: 'creature', stats: 'AC 13, HP 11, CR 1/4' });

const FIGHT: EncounterPlan = {
  format: 'rw.encounter-plan/1',
  title: 'Fire on the quay',
  stakes: 'The ledger burns if they lose.',
  groups: [{ template: 'Dock Guard', side: 'enemies', count: 3 }, { template: 'Hired knife', side: 'enemies' }, { template: '', side: 'enemies' }],
  phases: [{ id: 'p', title: '', trigger: 'when the lamp goes out', changes: 'Two more come up the ladder.', cue: 'A bell rings under the floor.' }],
  twists: ['The knife was paid by Orrin.'],
};
const QUAY: Location = location('quay', {
  zones: [zone('pier', 'The pier', ['boat', 'ladder']), zone('boat', 'The boat', ['pier']), zone('ladder', 'The ladder')],
} as Partial<Location>);

const adventure = (scenes: Scene[]): Adventure => ({ id: 'adv', title: 'The Dark Lamp', hook: 'The light fails.', theme: 'Dread', level: 3, scenes });

const writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());

function open(scenes: Scene[]) {
  const book = adventure(scenes);
  render(
    <ToastProvider>
      <PrepDocumentView adventure={book} campaign={campaign('A', { npcs: [KEEPER, PELL, GUARD], locations: [QUAY], adventures: [book] })} />
    </ToastProvider>,
  );
}

const page = () => screen.getByRole('article');

async function copied(): Promise<string> {
  fireEvent.click(screen.getByRole('button', { name: /copy to clipboard/i }));
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  return writeText.mock.calls.at(-1)![0];
}

beforeEach(() => {
  writeText.mockClear();
  vi.stubGlobal('navigator', { ...globalThis.navigator, clipboard: { writeText } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the Prep Document as a page', () => {
  const LAMP = () => scene('The Lamp Room', { readAloudText: 'The stairs\ngroan.', gmNotes: NOTES.join('\n'), npcIds: [KEEPER.id, PELL.id] });

  it('shows headings and labels in place of the marks, and every line the GM wrote', () => {
    open([LAMP()]);
    expect(within(page()).getByRole('heading', { name: 'The Lamp Room' })).toBeTruthy();
    expect(within(page()).getByRole('heading', { name: 'The Dark Lamp' })).toBeTruthy();
    const text = page().textContent ?? '';
    for (const mark of ['[!note]', '[!scene]', '[!quote]', '[!secret]', '**not**', '# ']) expect(text).not.toContain(mark);
    expect(within(page()).getByText('not').tagName).toBe('STRONG');
    expect(within(page()).getAllByRole('listitem').map(item => item.textContent)).toEqual(['The hatch is trapped', 'The rope is cut']);
    for (const line of ['> 3 guards means the alarm is up', '2 ** 3 is on the lock', '<b>Ring</b> [!bell] twice', 'Then the tide turns.', 'The stairs', 'groan.']) {
      expect(text).toContain(line);
    }
  });

  it('keeps a secret in a block of its own, labelled for the GM', () => {
    open([LAMP()]);
    const secret = within(page()).getByRole('group', { name: /gm only/i });
    expect(secret.textContent).toContain('He put the lamp out.');
    expect(secret.textContent).toContain('He would do it again.');
    expect(secret.textContent).not.toContain('Never blinks.');
    expect(secret.textContent).not.toContain('Not while I hold the key.');
  });

  it('copies the same words as Markdown, with one pair of quotation marks', async () => {
    open([LAMP()]);
    const markdown = await copied();
    expect(markdown).toMatch(/^# The Dark Lamp$/m);
    expect(markdown).toMatch(/^> >\[!secret\]/m);
    for (const line of NOTES) expect(markdown).toContain(line);
    for (const text of [markdown, page().textContent ?? '']) {
      expect(text).toContain('"Not while I hold the key."');
      expect(text).not.toContain('""');
      expect(text).toContain('"Saw it all."');
      expect(text).not.toMatch(/resolution paths/i);
    }
  });
});

describe('a prepared fight in the Prep Document', () => {
  it('gives the stakes, who is in it with their numbers, the turn it takes, the twist and the zones', async () => {
    open([scene('On the quay', { locationId: 'quay', encounter: FIGHT })]);
    const fight = within(page()).getByRole('group', { name: 'Fire on the quay' });
    const lines = within(fight).getAllByRole('listitem').map(item => item.textContent);
    expect(lines).toEqual([
      '3 x Dock Guard: AC 13, 11 HP, CR 1/4',
      'Hired knife',
      'The knife was paid by Orrin.',
      'The pier: leads to The boat, The ladder (no way back written)',
      'The boat: leads to The pier',
      'The ladder',
    ]);
    for (const words of [FIGHT.stakes!, 'when the lamp goes out', 'Two more come up the ladder.', 'A bell rings under the floor.']) {
      expect(fight.textContent).toContain(words);
    }
    const markdown = await copied();
    expect(markdown).toMatch(/^>\[!combat\] Fire on the quay$/m);
    expect(markdown).toMatch(/^> - 3 x Dock Guard: AC 13, 11 HP, CR 1\/4$/m);
  });

  it('leaves a scene without one as it was, and an empty part out', async () => {
    open([scene('On the quay', { locationId: 'quay' }), scene('The gate', { encounter: { ...FIGHT, title: 'At the gate', stakes: ' ', phases: [], twists: [] } })]);
    const gate = within(page()).getByRole('group', { name: 'At the gate' });
    for (const label of ['At stake', 'Twists', 'Zones', 'When']) expect(gate.textContent).not.toContain(label);
    const markdown = await copied();
    const quay = markdown.slice(markdown.indexOf('On the quay'), markdown.indexOf('The gate'));
    expect(quay).not.toContain('>');
  });
});
