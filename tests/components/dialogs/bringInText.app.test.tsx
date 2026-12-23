// @vitest-environment jsdom
/**
 * Bringing in your own text, in the whole App: the door on the Adventures page opens the wizard
 * where the text goes, and adding what it found keeps the text itself, word for word, as a campaign note.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type * as AiServiceModule from '../../../services/aiService';

vi.mock('../../../services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../../services/campaignService')>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});
const found = () => ({
  npcs: [{ name: 'Sister Quill', description: 'Keeps the bell.' }], locations: [], factions: [], items: [], adventures: [],
});
vi.mock('../../../services/aiService', async (importOriginal) => ({
  ...await importOriginal<typeof AiServiceModule>(),
  analyzeWritingStyle: async () => null,
  parseDocumentForEntities: async () => found(),
  generateCampaignFill: async () => found(),
}));
vi.mock('../../../data/templates/index', () => ({ getAllTemplateMeta: () => [], loadTemplateData: async () => ({}) }));

import '../../../components/layout/ViewRouter';
import '../../../components/dialogs/EvocationWizard';
import { campaign } from '../../helpers/records';
import { openAppAt } from '../../helpers/openApp';
import { campaignService } from '../../../services/campaignService';
import { setLayoutViewport, restoreViewport } from '../../helpers/layoutViewport';
import { TEST_TIMEOUT, WAIT } from '../../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

const DOOR = 'Bring in an adventure from text';
const KEEP = 'Keep my text as a campaign note';
const TEXT = '\n# The Drowned Bell\n\n  > The bell tolls under the water.  \n\n1. The causeway\tDC 13\n';
/** Plain letters as the bytes of a text file. */
const bytes = (letters: string): number[] => [...letters].map((letter) => letter.charCodeAt(0));
beforeEach(async () => {
  localStorage.clear();
  setLayoutViewport('classic');
  await openAppAt(campaign('marsh', { wizardDismissed: true }), 'adventures');
});
afterEach(() => {
  cleanup();
  restoreViewport();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

const notes = () => campaignService.getState().campaigns.find((c) => c.id === 'marsh')!.notes;
const people = () => campaignService.getState().campaigns.find((c) => c.id === 'marsh')!.npcs;
const wizard = () => screen.findByRole('dialog', { name: 'Evocation Wizard' }, WAIT);
const box = (dialog: HTMLElement) => within(dialog).getByRole('textbox', { name: 'Your text' });

/** Opens the wizard from the Adventures page. */
async function openDoor() {
  fireEvent.click((await screen.findAllByRole('button', { name: DOOR }, WAIT))[0]);
  return wizard();
}
/** Has the wizard read what is in the box, and waits for what it found. */
async function read(dialog: HTMLElement, button = 'Read my text') {
  fireEvent.click(within(dialog).getByRole('button', { name: button }));
  return await within(dialog).findByRole('checkbox', { name: 'Sister Quill' }, WAIT) as HTMLInputElement;
}
const keep = (dialog: HTMLElement) => within(dialog).getByRole('checkbox', { name: KEEP }) as HTMLInputElement;
const add = (dialog: HTMLElement) => {
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add Selected to Campaign' }));
  expect(screen.queryByRole('dialog', { name: 'Evocation Wizard' })).toBeNull();
};

it('keeps pasted text word for word beside the records, once', async () => {
  let dialog = await openDoor();
  expect(within(dialog).getByRole('button', { name: 'Your text' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.change(box(dialog), { target: { value: TEXT } });
  await read(dialog);
  expect(keep(dialog).checked).toBe(true);
  add(dialog);

  expect(people().map((person) => person.name)).toEqual(['Sister Quill']);
  expect(notes().map((note) => note.content)).toEqual([TEXT]);
  const [{ title }] = notes();
  expect(title).toMatch(/^The Drowned Bell \(/);
  expect(await screen.findByText((said) => said.includes(`“${title}”`), {}, WAIT)).toBeTruthy();

  dialog = await openDoor();
  fireEvent.change(box(dialog), { target: { value: TEXT } });
  await read(dialog);
  add(dialog);
  expect(notes()).toHaveLength(1);
});

it('names the note after the file it came from, until the GM types over it', async () => {
  let dialog = await openDoor();
  const open = (name: string) => fireEvent.change(dialog.querySelector('input[type="file"]')!, {
    target: { files: [new File([TEXT], name, { type: 'text/plain' })] },
  });
  open('Bell of the marsh.v2.md');
  await waitFor(() => expect((box(dialog) as HTMLTextAreaElement).value).toBe(TEXT), WAIT);
  await read(dialog);
  add(dialog);
  expect(notes()[0].title).toMatch(/^Bell of the marsh\.v2 \(/);
  expect(notes()[0].content).toBe(TEXT);

  dialog = await openDoor();
  open('Bell of the marsh.v2.md');
  await waitFor(() => expect((box(dialog) as HTMLTextAreaElement).value).toBe(TEXT), WAIT);
  fireEvent.change(box(dialog), { target: { value: 'A new page' } });
  await read(dialog);
  add(dialog);
  expect(notes()[1]).toMatchObject({ content: 'A new page', title: expect.stringMatching(/^A new page \(/) });
});

it('names the note after a long first line without cutting a word', async () => {
  const line = 'The Harbour Ledger of Saltmere kept by the clerks of the tidewater guild';
  const dialog = await openDoor();
  fireEvent.change(box(dialog), { target: { value: `# ${line}\n\nNo toll on market days.` } });
  await read(dialog);
  add(dialog);
  const [name] = notes()[0].title.split(' (as imported');
  expect(name.length).toBeLessThan(line.length);
  expect(`${line} `.startsWith(`${name} `)).toBe(true);
});

it.each([
  ['an older Windows file', [0x93, ...bytes('The Caf'), 0xe9, 0x94, 0x20, 0x96, ...bytes(' it'), 0x92, ...bytes('s here')], '“The Café” – it’s here'],
  ['a UTF-16 file', [0xff, 0xfe, 0x1c, 0x20, 0x41, 0x00], '“A'],
  ['a UTF-8 file with a mark already lost in it', [...new TextEncoder().encode('Caf\ufffd “here”')], 'Caf\ufffd “here”'],
])('reads %s as it was written', async (_kind, content, words) => {
  const dialog = await openDoor();
  fireEvent.change(dialog.querySelector('input[type="file"]')!, {
    target: { files: [new File([new Uint8Array(content)], 'notes.txt', { type: 'text/plain' })] },
  });
  await waitFor(() => expect((box(dialog) as HTMLTextAreaElement).value).toBe(words), WAIT);
});

it('says when a file could not be read, keeps what is in the box, and clears the message on the next file', async () => {
  const dialog = await openDoor();
  const choose = (file: File) => fireEvent.change(dialog.querySelector('input[type="file"]')!, { target: { files: [file] } });
  fireEvent.change(box(dialog), { target: { value: TEXT } });
  const moved = new File(['gone'], 'moved.txt', { type: 'text/plain' });
  moved.arrayBuffer = () => Promise.reject(new DOMException('The object can not be found here.', 'NotFoundError'));
  choose(moved);
  expect((await within(dialog).findByRole('alert', {}, WAIT)).textContent).toContain('moved.txt');
  expect((box(dialog) as HTMLTextAreaElement).value).toBe(TEXT);

  choose(new File(['The ferry leaves at dusk.'], 'ferry.txt', { type: 'text/plain' }));
  await waitFor(() => expect((box(dialog) as HTMLTextAreaElement).value).toBe('The ferry leaves at dusk.'), WAIT);
  expect(within(dialog).queryByRole('alert')).toBeNull();
});

it('keeps the text the records came from, not what was typed while they were read', async () => {
  const dialog = await openDoor();
  fireEvent.change(box(dialog), { target: { value: TEXT } });
  await read(dialog);
  fireEvent.change(box(dialog), { target: { value: 'The next chapter' } });
  add(dialog);
  expect(notes().map((note) => note.content)).toEqual([TEXT]);
});

it('keeps no note when the GM unticks the box', async () => {
  const dialog = await openDoor();
  fireEvent.change(box(dialog), { target: { value: TEXT } });
  await read(dialog);
  fireEvent.click(keep(dialog));
  add(dialog);
  expect(people()).toHaveLength(1);
  expect(notes()).toEqual([]);
});

it('keeps the text alone when no record is wanted', async () => {
  const dialog = await openDoor();
  fireEvent.change(box(dialog), { target: { value: TEXT } });
  fireEvent.click(await read(dialog));
  add(dialog);
  expect(people()).toEqual([]);
  expect(notes()).toHaveLength(1);
});

it('offers to keep text only when the records came from it', async () => {
  let dialog = await openDoor();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close Wizard' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Evocation Wizard' })).toBeNull(), WAIT);
  fireEvent.click(screen.getAllByRole('button', { name: /Evocation/ })[0]);
  dialog = await wizard();
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Theme' }), { target: { value: 'A drowned bell' } });
  await read(dialog, 'Generate');
  expect(within(dialog).queryByRole('checkbox', { name: KEEP })).toBeNull();
});
