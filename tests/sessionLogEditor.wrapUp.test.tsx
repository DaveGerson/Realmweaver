// @vitest-environment jsdom
/**
 * A session's own page on the real store: ending the night there goes through the same wrap-up as the live session,
 * a finished session leads with what happened, and its transcript, opening and canon keep the GM's words.
 */
import { useSyncExternalStore } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type * as CampaignServiceModule from '../services/campaignService';
import type * as AiServiceModule from '../services/aiService';
import type { Campaign, SessionLog } from '../types/index';

vi.mock('../services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof CampaignServiceModule>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});
vi.mock('../services/aiService', async (importOriginal) => ({
  ...await importOriginal<typeof AiServiceModule>(),
  generateEnhancedText: vi.fn(),
  startAudioTranscription: vi.fn(),
}));

import { SessionLogEditor } from '../components/editors/SessionLogEditor';
import { ConfirmDialogProvider } from '../hooks/useConfirmDialog';
import { ToastProvider } from '../hooks/useToast';
import { generateEnhancedText, startAudioTranscription } from '../services/aiService';
import { campaignService } from '../services/campaignService';
import { createDefaultLocation, createDefaultSession } from '../utils/entityUtils';
import { stillOpen } from '../utils/sessionFacts';
import { deriveNpcLastAppearances } from '../utils/storyDerivations';
import { composeStrongStartPrepNotes, parseStrongStartPrepNotes, STRONG_START_OPEN } from '../utils/strongStartFormat';
import { TEST_TIMEOUT, WAIT } from './helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

const night = (id: string, over: Partial<SessionLog>): SessionLog => ({ ...createDefaultSession(), id, title: `Session ${id}`, ...over });

/** The page as the router draws it: one editor, handed whichever session is open. */
function Page({ logId }: { logId: string }) {
  const [campaign] = useSyncExternalStore(campaignService.subscribe, campaignService.getState).campaigns;
  return (
    <SessionLogEditor
      log={campaign.sessionLogs.find((log) => log.id === logId)!} campaign={campaign} onUpdate={campaignService.updateSessionLog}
      onDelete={vi.fn()} isMockMode={false}
    />
  );
}

function open(logs: SessionLog[], over: Partial<Campaign> = {}) {
  const campaign = {
    id: 'c-page', title: 'Saltmere', settingType: 'custom', setting: 'A harbour town', npcs: [], locations: [], factions: [], items: [],
    articles: [], adventures: [], plots: [], notes: [], secrets: [], playerCharacters: [], sessionLogs: logs,
    activeSessionId: logs.find((log) => log.status === 'active')?.id, ...over,
  } as unknown as Campaign;
  campaignService._updateState((draft) => {
    draft.campaigns = [campaign];
    draft.activeCampaignId = campaign.id;
    draft.appStatus = 'editing';
  });
  const page = (logId: string) => <ToastProvider><ConfirmDialogProvider><Page logId={logId} /></ConfirmDialogProvider></ToastProvider>;
  const view = render(page(logs[0].id));
  return { show: (logId: string) => view.rerender(page(logId)) };
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const saved = (id: string) => campaignService.getActiveCampaign()!.sessionLogs.find((log) => log.id === id)!;
const wrapUp = () => screen.findByRole('dialog', {}, WAIT);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ending the night on the session’s page', () => {
  it('goes through the wrap-up, and keeps the recap when another box is left afterwards', async () => {
    open([night('live', { status: 'active' })]);
    press('End Session');
    const wizard = within(await wrapUp());
    expect(saved('live').status).toBe('active');
    fireEvent.change(wizard.getByRole('textbox', { name: /recap/i }), { target: { value: 'They found the key.' } });
    while (!wizard.queryByRole('button', { name: 'End Session' })) fireEvent.click(wizard.getByRole('button', { name: 'Next' }));
    fireEvent.click(wizard.getByRole('button', { name: 'End Session' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), WAIT);
    expect(saved('live')).toMatchObject({ status: 'completed', recap: 'They found the key.' });

    for (const name of ['GM recap', 'Loose Ends']) {
      const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name });
      fireEvent.focus(box);
      fireEvent.blur(box);
    }
    expect(saved('live').recap).toBe('They found the key.');
  });

  it('leaves the session running when the GM cancels, and closes when another session is opened', async () => {
    const { show } = open([night('live', { status: 'active' }), night('old', { status: 'completed' })]);
    press('End Session');
    fireEvent.click(within(await wrapUp()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), WAIT);
    expect(saved('live').status).toBe('active');

    press('End Session');
    await wrapUp();
    show('old');
    show('live');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('files what the Scribe heard before the wrap-up opens, and asks nothing of a session opened meanwhile', async () => {
    let stopped = () => {};
    vi.mocked(startAudioTranscription).mockImplementation(async ({ onConnected, onTranscript }) => {
      onConnected();
      onTranscript('the bell rang twice');
      return { stop: () => new Promise<void>((resolve) => { stopped = resolve; }) };
    });
    const { show } = open([night('live', { status: 'active' }), night('old', { status: 'completed' })], { gcpApiKey: 'a-test-value' });
    press(/Enable AI Scribe/);
    await screen.findByRole('button', { name: /Stop Scribe/ }, WAIT);
    press('End Session');
    show('old');
    stopped();
    await waitFor(() => expect(saved('live').runningNotes).toContain('the bell rang twice'), WAIT);
    show('live');
    expect(screen.queryByRole('dialog')).toBeNull();

    press('End Session');
    expect(within(await wrapUp()).getByText(/Scratchpad/)).toBeTruthy();
  });
});

describe('the opening and the prep notes', () => {
  const OPENING = 'The bell rings under the water.';
  const prepared = (prepNotes: string) => night('next', { status: 'planned', prepNotes });
  const field = (name: RegExp) => screen.getByRole<HTMLTextAreaElement>('textbox', { name });
  const opening = () => field(/strong start/i);
  const notes = () => field(/prep notes/i);
  const type = (box: HTMLTextAreaElement, value: string) => fireEvent.change(box, { target: { value } });

  it('are two boxes with no markers, and typing in one keeps the other', () => {
    open([prepared(composeStrongStartPrepNotes(OPENING, 'Mira is lying'))]);
    expect([opening().value, notes().value]).toEqual([OPENING, 'Mira is lying']);
    notes().focus();
    type(notes(), 'Mira is lying ');
    expect(notes().value).toBe('Mira is lying ');
    type(notes(), 'Mira is lying again');
    fireEvent.blur(notes());
    expect(parseStrongStartPrepNotes(saved('next').prepNotes)).toEqual({ strongStart: OPENING, rest: 'Mira is lying again' });
    type(opening(), 'The bell stops.');
    fireEvent.blur(opening());
    expect(parseStrongStartPrepNotes(saved('next').prepNotes)).toEqual({ strongStart: 'The bell stops.', rest: 'Mira is lying again' });
  });

  it('keep the opening’s box while the GM rewrites it from nothing, and drop it once it is left empty', () => {
    open([prepared(composeStrongStartPrepNotes(OPENING, 'Mira is lying'))]);
    opening().focus();
    type(opening(), '');
    expect(opening().value).toBe('');
    type(opening(), 'A new bell');
    fireEvent.blur(opening());
    expect(saved('next').prepNotes).toBe(composeStrongStartPrepNotes('A new bell', 'Mira is lying'));
    type(opening(), '');
    fireEvent.blur(opening());
    expect(screen.queryByRole('textbox', { name: /strong start/i })).toBeNull();
    expect(saved('next').prepNotes).toBe('Mira is lying');
  });

  it('show text with a broken marker whole, as it was typed', () => {
    const broken = `${STRONG_START_OPEN}\nThe bell rings\nMira is lying`;
    open([prepared(broken)]);
    expect(screen.queryByRole('textbox', { name: /strong start/i })).toBeNull();
    expect(notes().value).toBe(broken);
  });

  it('keep a draft that arrives while the GM is typing', async () => {
    vi.mocked(generateEnhancedText).mockResolvedValue('Sal wants her sail.');
    open([prepared(composeStrongStartPrepNotes(OPENING, 'Mira is lying'))]);
    notes().focus();
    type(notes(), 'Mira is lying to Sal.');
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Generate' })[0]); });
    expect(notes().value).toBe('Mira is lying to Sal.\n\nSal wants her sail.');
    type(notes(), `${notes().value}!`);
    fireEvent.blur(notes());
    expect(parseStrongStartPrepNotes(saved('next').prepNotes)).toEqual({ strongStart: OPENING, rest: 'Mira is lying to Sal.\n\nSal wants her sail.!' });
  });

  it('follow the session on screen', () => {
    const { show } = open([prepared(composeStrongStartPrepNotes(OPENING, 'Mira is lying')), night('other', { status: 'planned', prepNotes: 'Something else' })]);
    type(notes(), 'half a word ');
    show('other');
    expect(screen.queryByRole('textbox', { name: /strong start/i })).toBeNull();
    expect(notes().value).toBe('Something else');
  });
});

describe('the order of the page', () => {
  const follows = (first: HTMLElement, second: HTMLElement) =>
    !!(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
  const recap = () => screen.getByLabelText('GM recap');
  const adventure = () => screen.getByLabelText<HTMLSelectElement>('Target Adventure');
  const adventures = [{ id: 'adv', title: 'The Salt Debt', scenes: [] }] as unknown as Campaign['adventures'];

  it('leads with what happened once the session is over, and keeps the plan, closed, and still changeable', () => {
    open([night('done', { status: 'completed', recap: 'They found the key.' })], { adventures });
    expect(follows(recap(), adventure())).toBe(true);
    const plan = screen.getByText('What you planned').closest('details')!;
    expect(plan.open).toBe(false);
    expect(plan.contains(adventure())).toBe(true);
    fireEvent.click(screen.getByText('What you planned'));
    fireEvent.change(adventure(), { target: { value: 'adv' } });
    expect(saved('done').adventureId).toBe('adv');
  });

  it.each(['planned', 'active', 'outside-session'] as const)('leads with the plan while the session is %s', (status) => {
    open([night('now', { status })], { adventures });
    expect(follows(adventure(), recap())).toBe(true);
    expect(screen.queryByText('What you planned')).toBeNull();
  });
});

describe('importing a transcript', () => {
  const VTT = 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\n<v Dana>We open the vault.\n\n2\n00:00:05.000 --> 00:00:08.000\n<v Sam>We <i>do not</i>.\n';
  const choose = (name: string, content: BlobPart) =>
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File([content], name)] } });

  it('is offered on a finished session, and adds each speaker on a line below what the GM wrote', async () => {
    open([night('done', { status: 'completed', runningNotes: 'Sam brought snacks' })]);
    expect(screen.getByRole('button', { name: 'Import transcript' }).textContent).toContain('Import transcript');
    choose('night.vtt', VTT);
    await waitFor(() => expect(saved('done').runningNotes).toMatch(/^Sam brought snacks\n\n/), WAIT);
    expect(saved('done').runningNotes).toContain('Dana: We open the vault.\nSam: We do not.');
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Scratchpad' }).value).toBe(saved('done').runningNotes);
  });

  it('keeps the quotes and accents of an older Windows file', async () => {
    open([night('done', { status: 'completed' })]);
    choose('night.txt', new Uint8Array([0x93, 0x43, 0x61, 0x66, 0xe9, 0x94])); // “Café” in Windows-1252
    await waitFor(() => expect(saved('done').runningNotes).toContain('“Café”'), WAIT);
  });

  it('goes to the session it was chosen for, after what that session holds by then', async () => {
    const { show } = open([night('done', { status: 'completed' }), night('other', { status: 'completed', runningNotes: 'Another night' })]);
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    let read = () => {};
    const file = new File(['We open the vault.'], 'night.txt');
    const bytes = await file.arrayBuffer();
    Object.defineProperty(file, 'arrayBuffer', { value: () => new Promise((resolve) => { read = () => resolve(bytes); }) });
    fireEvent.change(input, { target: { files: [file] } });
    show('other');
    act(() => campaignService.updateSessionLog('done', { runningNotes: 'Added meanwhile' }));
    read();
    await waitFor(() => expect(saved('done').runningNotes).toMatch(/^Added meanwhile\n\n[^]*We open the vault\.$/), WAIT);
    expect(saved('other').runningNotes).toBe('Another night');
    expect(screen.queryByRole('textbox', { name: 'Scratchpad' })).toBeNull();
  });

  it('keeps a word document out, and is not offered before the session is played', async () => {
    open([night('done', { status: 'completed', runningNotes: 'Mine' })]);
    choose('night.docx', 'PK');
    expect(await screen.findByText(/Word files are not supported/, {}, WAIT)).toBeTruthy();
    expect(saved('done').runningNotes).toBe('Mine');
    cleanup();
    open([night('next', { status: 'planned' })]);
    expect(screen.queryByRole('button', { name: 'Import transcript' })).toBeNull();
  });
});

describe('making a line canon', () => {
  const line = { id: 'line', timestamp: '2026-02-01T20:00:00Z', content: 'Ilsa Marren sold them a boat', taggedEntityIds: ['quay'], type: 'manual' as const };
  const locations = [{ ...createDefaultLocation(), id: 'quay', name: 'The Quay' }];
  const capture = (kind: string, name: string, met = false) => {
    press('Make this canon');
    fireEvent.click(screen.getByRole('radio', { name: kind }));
    fireEvent.change(screen.getByLabelText('Canon entity name'), { target: { value: name } });
    if (met) fireEvent.click(screen.getByRole('checkbox', { name: /The party met them/ }));
    press('Save');
  };
  const lastSeen = () => deriveNpcLastAppearances(campaignService.getActiveCampaign()!)[0].lastSeen?.id;

  it('ties the line to the new record, and says the party met them only when the GM ticks it', () => {
    open([night('done', { status: 'completed', structuredNotes: [line] })], { locations });
    capture('New NPC', 'Ilsa Marren');
    const ilsa = campaignService.getActiveCampaign()!.npcs[0];
    expect(saved('done').structuredNotes[0].taggedEntityIds).toEqual(['quay', ilsa.id]);
    expect(saved('done').structuredNotes[1].taggedEntityIds).toEqual([ilsa.id]);
    expect(lastSeen()).toBeUndefined();
    cleanup();

    open([night('done', { status: 'completed', structuredNotes: [line] })], { locations });
    capture('New NPC', 'Ilsa Marren', true);
    expect(saved('done').structuredNotes[0].taggedEntityIds).toHaveLength(2);
    expect(lastSeen()).toBe('done');
  });

  it('asks who was met only of a person, and only once the session was played', () => {
    open([night('done', { status: 'completed', structuredNotes: [line] })]);
    press('Make this canon');
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /The party met them/ }).checked).toBe(false);
    fireEvent.click(screen.getByRole('radio', { name: 'New Location' }));
    expect(screen.queryByRole('checkbox', { name: /The party met them/ })).toBeNull();
    cleanup();
    open([night('next', { status: 'planned', structuredNotes: [line] })]);
    press('Make this canon');
    expect(screen.queryByRole('checkbox', { name: /The party met them/ })).toBeNull();
  });

  it('names the record it made on the line', () => {
    open([night('done', { status: 'completed', structuredNotes: [line] })], { locations });
    capture('New Note', 'The boat deal');
    expect(screen.getAllByText('The boat deal').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain('Unknown Entity');
  });
});

describe('the loose ends on a finished session’s page', () => {
  it('are let go when the GM crosses them off, to the last one', () => {
    const [SAIL, BELL] = ['We owe Sal a mended sail', 'Who rang the bell?'];
    open([
      night('two', { status: 'completed', sessionDate: '2026-01-08', looseEnds: `${SAIL}\n${BELL}` }),
      night('one', { status: 'completed', sessionDate: '2026-01-01', recap: 'They sailed.', looseEnds: `${BELL}\n${SAIL}` }),
    ]);
    const rewrite = (value: string) => {
      const box = screen.getByLabelText('Loose Ends');
      fireEvent.change(box, { target: { value } });
      fireEvent.blur(box);
      return stillOpen(campaignService.getActiveCampaign()!.sessionLogs).map((end) => end.text);
    };
    expect(rewrite(SAIL)).toEqual([SAIL]);
    expect(rewrite('')).toEqual([]);
    expect(rewrite(BELL)).toEqual([BELL]);
    expect(saved('two').looseEndsLetGo).toEqual([SAIL]);
  });

  it('are not let go by tidying an older log, when only a later session wrote the line too', () => {
    const BELL = 'Who rang the bell?';
    open([
      night('old', { status: 'completed', sessionDate: '2026-01-01', looseEnds: BELL }),
      night('new', { status: 'completed', sessionDate: '2026-01-08', looseEnds: BELL }),
    ]);
    const box = screen.getByLabelText('Loose Ends');
    fireEvent.change(box, { target: { value: '' } });
    fireEvent.blur(box);
    expect(saved('old').looseEnds).toBe('');
    expect(saved('old').looseEndsLetGo ?? []).toEqual([]);
  });
});
