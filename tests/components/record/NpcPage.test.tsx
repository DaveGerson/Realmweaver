// @vitest-environment jsdom
/**
 * A person's page (`components/editors/NpcEditor.tsx`, the illustrated page). What it must do:
 *   1. read as a page: the name, the line above it, the quote in its marks, lead-ins; no tabs
 *      and no box until a line is opened;
 *   2. lose nothing: every field the form had is a line that can be changed, and the change
 *      reaches the store under the same key;
 *   3. keep the GM-only text out of the page until "Open it", and cover it again for the
 *      next record;
 *   4. say only facts in "Ties and threads", with a lead the party has not learned covered
 *      (read through `readSecrets`);
 *   5. keep the per-field AI rework: steer, preview, and nothing written until "Keep it";
 *   6. as a preview: no heading of its own, no Delete, nothing that needs a saved record.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Campaign, Faction, NPC } from '../../../types/index';
import { setLayoutViewport, restoreViewport } from '@/tests/helpers/layoutViewport';
import { lastSignal } from '../../helpers/aiSignals';
import { TEST_TIMEOUT, WAIT } from '../../helpers/waits';
import { closeLine, isLineOpen, lineBox, openLine, openSecret } from '../../helpers/recordPage';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

vi.mock('../../../services/aiService', () => ({
  generateEnhancedText: vi.fn(),
}));

const store = vi.hoisted(() => ({
  state: { campaigns: [] as unknown[], activeCampaignId: null as string | null, saveStatus: 'idle', lastSavedAt: null, appStatus: 'editing' },
}));
vi.mock('../../../services/campaignService', () => ({
  campaignService: {
    subscribe: () => () => {},
    getState: () => store.state,
    getActiveCampaign: () => undefined,
    inDocument: (_doc: string, write: () => unknown) => write(),
  },
}));

const { generateEnhancedText } = await import('../../../services/aiService');
const { NpcEditor } = await import('../../../components/editors/NpcEditor');
const { ConfirmDialogProvider } = await import('../../../hooks/useConfirmDialog');

const SECRET = 'She let the lamp fail so the Tide Runners could land a cargo she was paid for.';

const wardens: Faction = {
  id: 'fac-wardens', name: 'The Lamp Wardens', description: '', goals: '', leaderId: 'npc-ilsa', memberIds: ['npc-ilsa'],
};
const tide: Faction = { id: 'fac-tide', name: 'The Tide Runners', description: '', goals: '', leaderId: 'npc-vesk', memberIds: ['npc-vesk'] };

const ilsa: NPC = {
  id: 'npc-ilsa',
  name: 'Ilsa Marren',
  description: 'The harbourmistress: tall, grey-cloaked.',
  traits: 'Answers a question with a question.',
  backstory: "Took the Wardens' oath at sixteen.",
  motivations: "Keep Saltmere's trade alive.",
  secrets: SECRET,
  stats: 'Veteran; AC 17, HP 58.',
  exampleQuote: '"The lamp does not go out, stranger."',
  voiceNotes: 'Low and even.',
  factionId: 'fac-wardens',
  knowsPlayerHistory: [],
  relationships: [{ id: 'rel-1', targetId: 'npc-vesk', relationType: 'Secret partner', description: "Takes Vesk's coin." }],
  history: [{ id: 'h-1', summary: 'Sent the party away from the tower.', referenceType: 'session', referenceId: 'session-1' }],
};
const vesk = {
  ...ilsa, id: 'npc-vesk', name: 'Vesk', description: 'A lean smuggler.', traits: '', backstory: '', motivations: '', secrets: 'His brother drowned.',
  stats: '', exampleQuote: '', voiceNotes: '', factionId: 'fac-tide', relationships: [], history: [],
} as NPC;

function campaignWith(over: Partial<Campaign> = {}): Campaign {
  return {
    id: 'saltmere', title: 'The Lanterns of Saltmere',
    npcs: [ilsa, vesk], locations: [], factions: [wardens, tide], items: [], adventures: [], articles: [],
    sessionLogs: [{ id: 'session-1', title: 'Session 1: Into Saltmere', status: 'completed', sessionDate: '2026-09-20', structuredNotes: [], plannedNpcIds: [], plannedSceneIds: [], plannedLocationIds: [], relatedPlotIds: [] }],
    playerCharacters: [],
    plots: [{ id: 'plot-lamp', title: 'The Dark Lamp', description: '', status: 'active', relatedEntityIds: ['npc-ilsa'] }],
    notes: [],
    secrets: [
      { id: 'secret-ilsa', title: 'Ilsa sold the dark night', content: 'She took their gold.', category: 'revelation', linkedEntityIds: ['npc-ilsa'], createdAt: '2026-09-19T10:00:00.000Z' },
    ],
    ...over,
  } as unknown as Campaign;
}

type OnUpdate = (id: string, changes: Partial<NPC>) => void;

function renderPage(over: Partial<React.ComponentProps<typeof NpcEditor>> = {}) {
  const onUpdate = vi.fn<OnUpdate>();
  const onDelete = vi.fn();
  const campaign = campaignWith();
  const props = {
    npc: ilsa, factions: campaign.factions, allNpcs: campaign.npcs, campaign, onUpdate, onDelete, isMockMode: true,
    ...over,
  };
  const view = render(
    <ConfirmDialogProvider>
      <NpcEditor {...props} />
    </ConfirmDialogProvider>,
  );
  const rerender = (next: Partial<React.ComponentProps<typeof NpcEditor>>) =>
    view.rerender(
      <ConfirmDialogProvider>
        <NpcEditor {...props} {...next} />
      </ConfirmDialogProvider>,
    );
  return { ...view, onUpdate, onDelete, rerender };
}

/** The last change the store was sent that carries `key`. */
const lastWrite = (onUpdate: ReturnType<typeof vi.fn<OnUpdate>>, key: keyof NPC) =>
  onUpdate.mock.calls.map((call) => call[1]).filter((changes) => key in changes).pop()?.[key];

beforeEach(() => {
  setLayoutViewport('illustrated');
  store.state = { campaigns: [], activeCampaignId: null, saveStatus: 'idle', lastSavedAt: null, appStatus: 'editing' };
});
afterEach(() => {
  cleanup();
  restoreViewport();
});

describe("a person's page reads like a page", () => {
  it('opens with the name, the line above it and the quote in its marks: no tabs, no box', () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Ilsa Marren' })).toBeTruthy();
    expect(screen.getByText('A person of the Lamp Wardens')).toBeTruthy();
    expect(screen.getByText('“The lamp does not go out, stranger.”')).toBeTruthy();
    expect(lineBox('How they sound').textContent).toBe('How they sound. Low and even.');
    expect(lineBox('Their manner').textContent).toBe('Their manner. Answers a question with a question.');
    expect(lineBox('What they want').textContent).toBe("What they want. Keep Saltmere's trade alive.");
    expect(lineBox('Where they come from').textContent).toBe("Where they come from. Took the Wardens' oath at sixteen.");
    expect(lineBox('In a fight').textContent).toBe('In a fight. Veteran; AC 17, HP 58.');
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByText('Double-click a line to change it.')).toBeTruthy();
  });

  it('the foot says how to change a line with a mouse, by touch and from the keyboard', () => {
    renderPage();
    const foot = screen.getByRole('contentinfo');
    expect(within(foot).getByText('Double-click a line to change it.')).toBeTruthy();
    expect(within(foot).getByText('Tap a line, then “Change”, to change it.')).toBeTruthy();
    expect(within(foot).getByText('From the keyboard, Tab to a line and press Enter.')).toBeTruthy();
  });

  it('a person with no faction is "A person", and an empty line is its question', () => {
    renderPage({ npc: { ...ilsa, factionId: undefined, voiceNotes: '', exampleQuote: '' } });
    expect(screen.getByText('A person')).toBeTruthy();
    for (const question of ['Which faction?', 'How do they sound?', 'Add an optional example of how they sound.', 'Any other names?']) {
      expect(screen.getByRole('button', { name: question })).toBeTruthy();
    }
  });
});

describe("a person's page loses nothing", () => {
  it.each([
    ['Name', 'name', 'Ilsa Marren'],
    ['Description', 'description', 'The harbourmistress: tall, grey-cloaked.'],
    ['Voice sample', 'exampleQuote', '"The lamp does not go out, stranger."'],
    ['How they sound', 'voiceNotes', 'Low and even.'],
    ['Their manner', 'traits', 'Answers a question with a question.'],
    ['What they want', 'motivations', "Keep Saltmere's trade alive."],
    ['Where they come from', 'backstory', "Took the Wardens' oath at sixteen."],
    ['In a fight', 'stats', 'Veteran; AC 17, HP 58.'],
  ] as const)('%s opens as a field holding the stored %s, and what is typed is saved under that key', (label, key, stored) => {
    const { onUpdate } = renderPage();
    const field = openLine(label) as HTMLInputElement;
    expect(field.value).toBe(stored);
    fireEvent.change(field, { target: { value: 'Changed.' } });
    closeLine(label);
    expect(lastWrite(onUpdate, key)).toBe('Changed.');
    expect(onUpdate.mock.calls.every((call) => call[0] === 'npc-ilsa')).toBe(true);
  });

  // Escape used to throw away what was typed.
  it('Escape closes the line and KEEPS what was typed: saved at once, and still there after a reload', () => {
    const { onUpdate, unmount } = renderPage();
    const field = openLine('How they sound');
    fireEvent.change(field, { target: { value: 'Shrill.' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(isLineOpen('How they sound')).toBe(false);
    expect(lineBox('How they sound').textContent).toBe('How they sound. Shrill.');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change: How they sound' }));
    // Saved through the draft at once, not left in a debounce a reload would lose.
    expect(lastWrite(onUpdate, 'voiceNotes')).toBe('Shrill.');
    // A reload: the page opens again from what the store holds.
    unmount();
    renderPage({ npc: { ...ilsa, voiceNotes: lastWrite(onUpdate, 'voiceNotes') as string } });
    expect(lineBox('How they sound').textContent).toBe('How they sound. Shrill.');
  });

  it('"Put it back" beside a changed line restores the words from before that change', () => {
    const { onUpdate } = renderPage();
    expect(screen.queryByRole('button', { name: /^Put it back/ })).toBeNull();
    const field = openLine('How they sound');
    fireEvent.change(field, { target: { value: 'Shrill.' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Put it back: How they sound' }));
    expect(lineBox('How they sound').textContent).toBe('How they sound. Low and even.');
    expect(lastWrite(onUpdate, 'voiceNotes')).toBe('Low and even.');
    expect(screen.queryByRole('button', { name: /^Put it back/ })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change: How they sound' }));
  });

  it('only the latest change can be put back, and another record takes the offer away', () => {
    const { rerender } = renderPage();
    const sounds = openLine('How they sound');
    fireEvent.change(sounds, { target: { value: 'Shrill.' } });
    closeLine('How they sound');
    expect(screen.getByRole('button', { name: 'Put it back: How they sound' })).toBeTruthy();
    // Opening a line and closing it unchanged is no change: the offer stays.
    openLine('Their manner');
    closeLine('Their manner');
    expect(screen.getByRole('button', { name: 'Put it back: How they sound' })).toBeTruthy();
    // The next change replaces it.
    const manner = openLine('Their manner');
    fireEvent.change(manner, { target: { value: 'Blunt.' } });
    closeLine('Their manner');
    expect(screen.queryByRole('button', { name: 'Put it back: How they sound' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Put it back: Their manner' })).toBeTruthy();
    // Vesk on the same mounted page: nothing of Ilsa's can be put back here.
    rerender({ npc: vesk });
    expect(screen.queryByRole('button', { name: /^Put it back/ })).toBeNull();
  });

  it('a choice changed and left with Escape is kept, and can be put back', () => {
    const { onUpdate } = renderPage({ allNpcs: [ilsa, vesk] });
    const faction = openLine('Faction') as HTMLSelectElement;
    fireEvent.change(faction, { target: { value: 'fac-tide' } });
    fireEvent.keyDown(faction, { key: 'Escape' });
    expect(lastWrite(onUpdate, 'factionId')).toBe('fac-tide');
    fireEvent.click(screen.getByRole('button', { name: 'Put it back: Faction' }));
    expect(lastWrite(onUpdate, 'factionId')).toBe('fac-wardens');
  });

  it('a one-line field leaves the Enter an input method is composing with to it', () => {
    renderPage();
    const name = openLine('Name');
    fireEvent.keyDown(name, { key: 'Enter', isComposing: true });
    expect(isLineOpen('Name')).toBe(true);
    fireEvent.keyDown(name, { key: 'Enter', keyCode: 229 });
    expect(isLineOpen('Name')).toBe(true);
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(isLineOpen('Name')).toBe(false);
  });

  it('other names: commas between them, the same rules as the form', () => {
    const { onUpdate } = renderPage();
    const field = openLine('Other names');
    fireEvent.change(field, { target: { value: 'the Grey Lady, Marren, marren, Ilsa Marren' } });
    closeLine('Other names');
    expect(lastWrite(onUpdate, 'aliases')).toEqual(['the Grey Lady', 'Marren']);
    expect(lineBox('Other names').textContent).toBe('Also known as the Grey Lady and Marren.');
  });

  it('the faction is a choice in the ties, saved as it is made', () => {
    const { onUpdate } = renderPage();
    const ties = screen.getByRole('region', { name: 'Ties and threads' });
    expect(within(ties).getByText(/^Leads/).textContent).toBe('Leads the Lamp Wardens.');
    const choice = openLine('Faction') as HTMLSelectElement;
    expect(Array.from(choice.options).map((option) => option.textContent)).toEqual(['None', 'The Lamp Wardens', 'The Tide Runners']);
    fireEvent.change(choice, { target: { value: 'fac-tide' } });
    expect(onUpdate).toHaveBeenLastCalledWith('npc-ilsa', { factionId: 'fac-tide' });
    fireEvent.change(choice, { target: { value: '' } });
    expect(onUpdate).toHaveBeenLastCalledWith('npc-ilsa', { factionId: undefined });
  });

  it('a tie is a sentence, changed in place, removed, and added', () => {
    const { onUpdate } = renderPage();
    const label = 'Tie: Secret partner of Vesk';
    expect(lineBox(label).textContent).toBe("Secret partner of Vesk: Takes Vesk's coin.");
    openLine(label);
    fireEvent.change(screen.getByLabelText('What are they to them?'), { target: { value: 'Paymaster' } });
    fireEvent.change(screen.getByLabelText('What lies between them?'), { target: { value: 'Pays for dark nights.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(lastWrite(onUpdate, 'relationships')).toEqual([{ id: 'rel-1', targetId: 'npc-vesk', relationType: 'Paymaster', description: 'Pays for dark nights.' }]);
    expect(lineBox('Tie: Paymaster of Vesk').textContent).toBe('Paymaster of Vesk: Pays for dark nights.');

    // A new tie opens at once; one left with nothing in it is not kept.
    fireEvent.click(screen.getByRole('button', { name: 'Add a tie' }));
    expect(screen.getByLabelText('Who are they tied to?')).toBe(document.activeElement);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect((lastWrite(onUpdate, 'relationships') as unknown[]).length).toBe(1);

    openLine('Tie: Paymaster of Vesk');
    fireEvent.click(screen.getByRole('button', { name: 'Remove the tie to Vesk' }));
    expect(lastWrite(onUpdate, 'relationships')).toEqual([]);
  });

  // The review's item 4: rows passed no `resetOn`, so a row open when the page showed another
  // person with a row of the same id stayed open there, and its change could be offered back there.
  it('a tie open when another person with a tie of the same id is shown closes, and offers nothing there', () => {
    const bram = { ...vesk, id: 'npc-bram', name: 'Bram Holt', relationships: [{ id: 'rel-1', targetId: 'npc-vesk', relationType: 'Secret partner', description: 'Owes Vesk a boat.' }] } as NPC;
    const { rerender } = renderPage({ allNpcs: [ilsa, vesk, bram] });
    openLine('Tie: Secret partner of Vesk');
    fireEvent.change(screen.getByLabelText('What lies between them?'), { target: { value: 'Pays for dark nights.' } });
    rerender({ npc: bram, allNpcs: [ilsa, vesk, bram] });
    expect(screen.getByRole('heading', { level: 1, name: 'Bram Holt' })).toBeTruthy();
    expect(lineBox('Tie: Secret partner of Vesk').dataset.open).toBeUndefined();
    expect(lineBox('Tie: Secret partner of Vesk').textContent).toBe('Secret partner of Vesk: Owes Vesk a boat.');
    expect(screen.queryByRole('button', { name: /^Put it back/ })).toBeNull();
  });

  it('what has happened is a passage whose entries can be changed, added and removed', () => {
    const { onUpdate } = renderPage();
    const passage = screen.getByRole('region', { name: 'What has happened' });
    // The session's date, as the old form showed it: 20 September 2026 in the reader's own calendar.
    const sessionDay = new Date(2026, 8, 20).toLocaleDateString();
    expect(within(passage).getByText(/Sent the party away/).textContent).toBe(`Sent the party away from the tower. (Session 1: Into Saltmere, ${sessionDay})`);
    fireEvent.click(within(passage).getByRole('button', { name: 'Add something that happened' }));
    fireEvent.change(document.activeElement as HTMLElement, { target: { value: 'Lit the lamp herself.' } });
    fireEvent.click(within(passage).getByRole('button', { name: 'Done' }));
    const written = lastWrite(onUpdate, 'history') as NPC['history'];
    expect(written.map((entry) => [entry.summary, entry.referenceType])).toEqual([
      ['Sent the party away from the tower.', 'session'],
      ['Lit the lamp herself.', 'manual'],
    ]);
    openLine('What happened: Sent the party away from the tower.');
    fireEvent.click(screen.getByRole('button', { name: 'Remove what happened: Sent the party away from the tower.' }));
    expect((lastWrite(onUpdate, 'history') as NPC['history']).map((entry) => entry.summary)).toEqual(['Lit the lamp herself.']);
  });

  it('Delete asks first, then deletes', async () => {
    const { onDelete } = renderPage();
    const del = screen.getByRole('button', { name: 'Delete NPC' });
    expect(del.textContent).toBe('Delete');
    fireEvent.click(del);
    const dialog = await screen.findByRole('dialog', {}, WAIT);
    expect(dialog.textContent).toContain('Are you sure you want to delete Ilsa Marren?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith('npc-ilsa'), WAIT);
  });
});

describe('the GM-only passage is the spoiler', () => {
  it('is covered when the page opens: its words are not in the page', () => {
    const { container } = renderPage();
    expect(screen.getByText('Secret, for the GM alone')).toBeTruthy();
    expect(container.innerHTML).not.toContain('let the lamp fail');
    // Covered, it is not a line that can be opened: "Open it" is the only way in.
    expect(screen.queryByRole('button', { name: 'Change: What they hide' })).toBeNull();
  });

  it('opens, is changed like any line, and covers again', () => {
    const { container, onUpdate } = renderPage();
    openSecret();
    expect(screen.getByText(SECRET)).toBeTruthy();
    const field = openLine('What they hide') as HTMLTextAreaElement;
    expect(field.value).toBe(SECRET);
    fireEvent.change(field, { target: { value: 'She sold the dark night.' } });
    closeLine('What they hide');
    expect(lastWrite(onUpdate, 'secrets')).toBe('She sold the dark night.');
    expect(screen.getByText('She sold the dark night.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cover it again: What they hide.' }));
    expect(container.innerHTML).not.toContain('sold the dark night');
  });

  // The review's item 3: a covered secret has no Change button to come back to.
  it('"Put it back" on a covered secret leaves the reader on its "Open it", and the words stay covered', () => {
    const { container, onUpdate } = renderPage();
    openSecret();
    const field = openLine('What they hide');
    fireEvent.change(field, { target: { value: 'She sold the dark night.' } });
    closeLine('What they hide');
    fireEvent.click(screen.getByRole('button', { name: 'Cover it again: What they hide.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Put it back: What they hide' }));
    expect(lastWrite(onUpdate, 'secrets')).toBe(SECRET);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open it: What they hide.' }));
    expect(container.innerHTML).not.toContain('let the lamp fail');
  });

  it('covers itself when the page shows another person', () => {
    const { container, rerender } = renderPage();
    openSecret();
    expect(container.innerHTML).toContain('let the lamp fail');
    rerender({ npc: vesk });
    expect(screen.getByRole('heading', { level: 1, name: 'Vesk' })).toBeTruthy();
    expect(container.innerHTML).not.toContain('brother drowned');
    expect(container.innerHTML).not.toContain('let the lamp fail');
  });

  it('a person with no secret has its question; written, it stays open to read', () => {
    const { onUpdate } = renderPage({ npc: { ...ilsa, secrets: '' } });
    expect(screen.queryByText('Secret, for the GM alone')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'What do they hide?' }));
    const field = screen.getByRole('combobox', { name: 'What they hide' });
    fireEvent.change(field, { target: { value: 'A forged oath.' } });
    closeLine('What they hide');
    expect(lastWrite(onUpdate, 'secrets')).toBe('A forged oath.');
    expect(screen.getByText('Secret, for the GM alone')).toBeTruthy();
    expect(screen.getByText('A forged oath.')).toBeTruthy();
  });
});

describe('Ties and threads say only what the records hold', () => {
  it('names the plot, covers a lead the party has not learned, and says when they were last on stage', () => {
    const { container } = renderPage();
    const ties = screen.getByRole('region', { name: 'Ties and threads' });
    expect(within(ties).getByText(/^In the plot/).textContent).toContain('In the plot The Dark Lamp and a lead the party has not learned');
    expect(container.innerHTML).not.toContain('Ilsa sold the dark night');
    expect(within(ties).getByText('No appearance logged.')).toBeTruthy();

    const cover = within(ties).getByRole('button', { name: 'Open it: a lead the party has not learned' });
    cover.focus();
    fireEvent.click(cover);
    expect(within(ties).getByText('Ilsa sold the dark night')).toBeTruthy();
    // The same button covers it again, so the reader's focus never leaves it.
    expect(document.activeElement).toBe(cover);
    expect(cover.textContent).toBe('Cover it again');
    fireEvent.click(cover);
    expect(container.innerHTML).not.toContain('Ilsa sold the dark night');
    expect(document.activeElement).toBe(cover);
  });

  it('names a lead once a session log records the party learning it (the Secret adapter)', () => {
    const learned = campaignWith();
    (learned.sessionLogs[0] as unknown as { structuredNotes: unknown[] }).structuredNotes = [
      { id: 'd-1', timestamp: '2026-09-20T20:00:00.000Z', type: 'discovery', content: 'Party learned: Ilsa sold the dark night', taggedEntityIds: ['secret-ilsa'] },
    ];
    renderPage({ campaign: learned });
    const ties = screen.getByRole('region', { name: 'Ties and threads' });
    expect(within(ties).getByText(/^In the plot/).textContent).toBe('In the plot The Dark Lamp and the lead Ilsa sold the dark night.');
    expect(within(ties).queryByRole('button', { name: /Open it/ })).toBeNull();
  });

  it('an old "revealed" mark alone teaches nobody: the lead stays covered', () => {
    const marked = campaignWith();
    (marked.secrets[0] as unknown as { isRevealed: boolean }).isRevealed = true;
    const { container } = renderPage({ campaign: marked });
    expect(container.innerHTML).not.toContain('Ilsa sold the dark night');
  });

  it('says a life that play recorded, in the record\'s own words', () => {
    renderPage({ npc: { ...ilsa, lifeStatus: 'dead' } });
    expect(screen.getByText('Recorded dead')).toBeTruthy();
    expect(screen.getByText('This document’s record. Existing games keep their own state.')).toBeTruthy();
  });

  it('lists another person\'s tie to them', () => {
    const tied = { ...vesk, relationships: [{ id: 'r', targetId: 'npc-ilsa', relationType: 'Paymaster', description: '' }] } as NPC;
    renderPage({ allNpcs: [ilsa, tied] });
    const ties = screen.getByRole('region', { name: 'Ties and threads' });
    expect(within(ties).getByText(/’s ties as/).textContent).toBe('In Vesk’s ties as “Paymaster”.');
  });
});

describe("the AI's rework, line by line", () => {
  it('steer, then a suggestion shown under the field: nothing is written until "Keep it"', async () => {
    const { onUpdate } = renderPage();
    const field = openLine('Description') as HTMLTextAreaElement;
    fireEvent.click(screen.getByRole('button', { name: 'Ask the AI to rework this' }));
    const group = screen.getByRole('group', { name: 'Rework with the AI: Description' });
    expect(within(group).getByLabelText('Anything to steer it? (optional)')).toBe(document.activeElement);
    fireEvent.click(within(group).getByRole('button', { name: 'Rework it' }));
    const keep = await within(group).findByRole('button', { name: 'Keep it' }, WAIT);
    act(() => setLayoutViewport('classic'));
    expect(screen.getByRole('button', { name: 'Keep it' })).toBe(keep);
    act(() => setLayoutViewport('illustrated'));
    // Mock mode's rework: the words reversed, marked as regenerated.
    expect(group.textContent).toContain('[Regenerated description] grey-cloaked. tall, harbourmistress: The');
    expect(field.value).toBe('The harbourmistress: tall, grey-cloaked.');
    expect(onUpdate).not.toHaveBeenCalled();

    fireEvent.click(keep);
    expect(onUpdate).toHaveBeenCalledWith('npc-ilsa', { description: '[Regenerated description] grey-cloaked. tall, harbourmistress: The' });
    expect((screen.getByLabelText('Description') as HTMLTextAreaElement).value).toContain('[Regenerated description]');
    // Escape afterwards keeps the words just kept; "Put it back" restores the words from before.
    fireEvent.keyDown(screen.getByLabelText('Description'), { key: 'Escape' });
    expect(lineBox('Description').textContent).toContain('[Regenerated description]');
    fireEvent.click(screen.getByRole('button', { name: 'Put it back: Description' }));
    expect(lineBox('Description').textContent).toBe('The harbourmistress: tall, grey-cloaked.');
  });

  it('"Stop" ends the model call and writes nothing', () => {
    vi.mocked(generateEnhancedText).mockReturnValueOnce(new Promise(() => {}));
    const { onUpdate } = renderPage({ isMockMode: false });
    openLine('What they want');
    fireEvent.click(screen.getByRole('button', { name: 'Ask the AI to rework this' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rework it' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(lastSignal(generateEnhancedText).aborted).toBe(true);
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('"Leave it as it was" writes nothing', async () => {
    const { onUpdate } = renderPage();
    openLine('What they want');
    fireEvent.click(screen.getByRole('button', { name: 'Ask the AI to rework this' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rework it' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Leave it as it was' }, WAIT));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Ask the AI to rework this' })).toBeTruthy();
  });

  it('the foot\'s "Ask the AI to rework them" asks which line, opens it and its steer line', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Ask the AI to rework them' }));
    const which = screen.getByRole('group', { name: 'Which line should the AI rework?' });
    expect(within(which).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Their description', 'Their voice sample', 'Their manner', 'What they want', 'What they hide', 'Where they come from', 'In a fight', 'Never mind',
    ]);
    fireEvent.click(within(which).getByRole('button', { name: 'What they hide' }));
    // The GM asked for the secret: it is opened, with its field and the AI's steer line.
    expect((screen.getByRole('combobox', { name: 'What they hide' }) as HTMLTextAreaElement).value).toBe(SECRET);
    expect(screen.getByRole('group', { name: 'Rework with the AI: What they hide' })).toBeTruthy();
    expect(screen.getByLabelText('Anything to steer it? (optional)')).toBe(document.activeElement);
  });

  it('another person on the page drops a suggestion still waiting', async () => {
    const { rerender, onUpdate } = renderPage();
    openLine('Description');
    fireEvent.click(screen.getByRole('button', { name: 'Ask the AI to rework this' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rework it' }));
    rerender({ npc: vesk });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    expect(screen.queryByRole('button', { name: 'Keep it' })).toBeNull();
    expect(onUpdate).not.toHaveBeenCalled();
    expect(lineBox('Description').textContent).toBe('A lean smuggler.');
  });
});

describe('as the preview of a draft', () => {
  it('has no heading of its own, no Delete and nothing that needs a saved person', () => {
    renderPage({ isPreview: true });
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Ilsa Marren' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete NPC' })).toBeNull();
    expect(screen.queryByRole('button', { name: /5\.5e stat block/ })).toBeNull();
    // Nothing in the book can name a draft: no threads.
    expect(screen.queryByText(/^In the plot/)).toBeNull();
    // …but every line can still be changed.
    expect((openLine('Name') as HTMLInputElement).value).toBe('Ilsa Marren');
  });

  it('the synthetic id "preview" counts as a preview too', () => {
    renderPage({ npc: { ...ilsa, id: 'preview' } });
    expect(screen.queryByRole('button', { name: 'Delete NPC' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });
});

describe('a session date in "What has happened"', () => {
  it('reads a plain date as that day, a full timestamp as its day, and leaves out one it cannot read', async () => {
    const { sessionDateWords } = await import('../../../components/editors/record/RecordHistory');
    expect(sessionDateWords('2026-09-20')).toBe(new Date(2026, 8, 20).toLocaleDateString());
    expect(sessionDateWords('2026-09-20T18:30:00')).toBe(new Date(2026, 8, 20, 18, 30).toLocaleDateString());
    expect(sessionDateWords('not a date')).toBeNull();
    expect(sessionDateWords('')).toBeNull();
    expect(sessionDateWords(undefined)).toBeNull();
  });

  it('a session with no date it can read is named alone', () => {
    const campaign = campaignWith({
      sessionLogs: [{ id: 'session-1', title: 'Session 1: Into Saltmere', status: 'completed', sessionDate: '', structuredNotes: [], plannedNpcIds: [], plannedSceneIds: [], plannedLocationIds: [], relatedPlotIds: [] }],
    } as unknown as Partial<Campaign>);
    renderPage({ campaign });
    const passage = screen.getByRole('region', { name: 'What has happened' });
    expect(within(passage).getByText(/Sent the party away/).textContent).toBe('Sent the party away from the tower. (Session 1: Into Saltmere)');
  });
});

// On a wide page the ties sit under the picture, but the keyboard
// reached them only after the foot's Delete. The tab order follows the reading order.
describe('the keyboard follows the reading order', () => {
  /** The page's tab stops in document order, by name. */
  const tabStops = () =>
    Array.from(document.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea'))
      .filter((el) => el.tabIndex >= 0 && !el.hasAttribute('disabled'))
      .map((el) => el.getAttribute('aria-label') || el.textContent?.trim() || '');

  /** The pane at `px` wide: its whole-pixel `clientWidth`, and (once it resizes) the observer's exact width. */
  function atWidth(px: number) {
    let resized: ((entries: Array<{ contentRect: { width: number } }>) => void) | null = null;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: (entries: Array<{ contentRect: { width: number } }>) => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    let width = px;
    const spy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => Math.round(width));
    return {
      resize: (next: number) => {
        width = next;
        act(() => resized?.([{ contentRect: { width: next } }]));
      },
      restore: () => {
        spy.mockRestore();
        vi.unstubAllGlobals();
      },
    };
  }

  it('wide: the ties come after the picture, before the text and its Delete', () => {
    const page = atWidth(1280);
    try {
      renderPage({ allNpcs: [ilsa, vesk] });
      const stops = tabStops();
      const addTie = stops.indexOf('Add a tie');
      expect(addTie).toBeGreaterThan(-1);
      expect(addTie).toBeLessThan(stops.indexOf('Change: Name'));
      expect(addTie).toBeLessThan(stops.indexOf('Change: Description'));
      expect(addTie).toBeLessThan(stops.indexOf('Delete NPC'));
    } finally {
      page.restore();
    }
  });

  it('narrow (one column, the ties under the text): the ties come last; a resize moves them without remounting', () => {
    const page = atWidth(600);
    try {
      renderPage({ allNpcs: [ilsa, vesk] });
      let stops = tabStops();
      expect(stops.indexOf('Add a tie')).toBeGreaterThan(stops.indexOf('Delete NPC'));
      const addTie = screen.getByRole('button', { name: 'Add a tie' });
      page.resize(1280);
      stops = tabStops();
      expect(stops.indexOf('Add a tie')).toBeLessThan(stops.indexOf('Change: Description'));
      // The same element, moved: nothing in the ties was remounted (an open tie keeps its typing).
      expect(screen.getByRole('button', { name: 'Add a tie' })).toBe(addTie);
    } finally {
      page.restore();
    }
  });

  // The review's item 6: whole pixels (`clientWidth` rounds 959.6 to 960) said two columns where
  // the `@container` query, on the exact width, said one.
  it('at the edge, it follows the exact width the layout follows', () => {
    const page = atWidth(1280);
    try {
      renderPage({ allNpcs: [ilsa, vesk] });
      page.resize(959.6);
      let stops = tabStops();
      expect(stops.indexOf('Add a tie')).toBeGreaterThan(stops.indexOf('Delete NPC'));
      page.resize(960);
      stops = tabStops();
      expect(stops.indexOf('Add a tie')).toBeLessThan(stops.indexOf('Change: Description'));
    } finally {
      page.restore();
    }
  });
});
