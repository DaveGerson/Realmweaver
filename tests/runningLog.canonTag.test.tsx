// @vitest-environment jsdom
/**
 * SPEC: the running log during play, on the real store.
 *
 * 1. "Make this canon" ties the line it came from and one "created" line to the new record.
 * 2. The line then names that record instead of offering to make it again, for as long as the record exists. A line
 *    that only mentions a record can still be made canon.
 * 3. A deleted line can be brought back to its place with Undo.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useSyncExternalStore } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type * as CampaignServiceModule from '../services/campaignService';

vi.mock('../services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof CampaignServiceModule>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

import { RunningLog } from '../components/views/session/RunningLog';
import { ToastProvider } from '../hooks/useToast';
import { campaignService } from '../services/campaignService';
import { TEST_TIMEOUT } from './helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
beforeEach(() => {
  campaignService.init();
  campaignService.prepareNewCampaign();
  campaignService.createCampaign('Saltmere', 'A harbour town', 'custom');
  campaignService.createFreeformSession();
  campaignService.goLive(campaign().sessionLogs[0].id);
});
afterEach(cleanup);

const campaign = () => campaignService.getActiveCampaign()!;
const log = () => campaign().sessionLogs[0];
const write = (line: string, tagged: string[] = []) => campaignService.addSessionRunnerNote(line, tagged);

function Log({ onNavigate }: { onNavigate?: () => void }) {
  useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  return <RunningLog campaign={campaign()} sessionLog={log()} mobileTab="active" onNavigate={onNavigate} />;
}
const showLog = (onNavigate?: () => void) => render(<ToastProvider><Log onNavigate={onNavigate} /></ToastProvider>);
const rowOf = (line: string) => within(screen.getByText(line).closest<HTMLElement>('.group')!);
const makeCanon = (line: string, kind: string) => {
  fireEvent.click(rowOf(line).getByRole('button', { name: 'Make this canon' }));
  fireEvent.click(screen.getByRole('radio', { name: kind }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
};

const KINDS = [['New NPC', 'npcs'], ['New Location', 'locations'], ['New Item', 'items'], ['New Note', 'notes']] as const;

it.each(KINDS)('ties the line to its %s, keeping the lines written since', (kind, list) => {
  write('Ilsa sold them a boat', ['old-tag']);
  showLog();
  write('It leaks');
  makeCanon('Ilsa sold them a boat', kind);

  const made = campaign()[list].at(-1)!;
  const lines = log().structuredNotes;
  expect(lines.find((line) => line.content === 'Ilsa sold them a boat')?.taggedEntityIds).toEqual(['old-tag', made.id]);
  const created = lines.filter((line) => line.type === (kind === 'New NPC' ? 'npc-created' : 'entity-created'));
  expect(created.map((line) => line.taggedEntityIds)).toEqual([[made.id]]);
});

it.each(KINDS)('names the %s a line was made into, and does not offer to make it again', (kind, list) => {
  write('Marta Quill: waters the ale');
  showLog(vi.fn());
  makeCanon('Marta Quill: waters the ale', kind);
  const row = rowOf('Marta Quill: waters the ale');
  expect(row.queryByRole('button', { name: 'Make this canon' })).toBeNull();
  expect(row.getByText(/Made canon:/).textContent).toBe('Made canon: Marta Quill');
  expect(row.getByRole('button', { name: /Marta Quill/ })).toBeTruthy();
  expect(campaign()[list]).toHaveLength(1);
});

it('offers it again once the record is gone, and to a line that only mentions someone', () => {
  write('Marta Quill: waters the ale');
  showLog();
  makeCanon('Marta Quill: waters the ale', 'New NPC');
  const marta = campaign().npcs[0].id;
  // Written later about someone already made.
  act(() => write('She has a sister', [marta]));
  expect(rowOf('She has a sister').getByRole('button', { name: 'Make this canon' })).toBeTruthy();
  expect(rowOf('Marta Quill: waters the ale').queryByRole('button', { name: 'Make this canon' })).toBeNull();
  act(() => campaignService.deleteNpc(marta));
  expect(rowOf('Marta Quill: waters the ale').getByRole('button', { name: 'Make this canon' })).toBeTruthy();
});

it('brings a deleted line back to its place with Undo', () => {
  for (const line of ['First', 'Second', 'Third']) write(line);
  showLog();
  const before = log().structuredNotes;
  fireEvent.click(rowOf('Second').getByRole('button', { name: 'Delete note' }));
  expect(screen.queryByText('Second')).toBeNull();
  act(() => write('Fourth'));
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(log().structuredNotes.slice(0, -1)).toEqual(before);
  expect(log().structuredNotes.at(-1)?.content).toBe('Fourth');
});
