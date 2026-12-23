/**
 * A whole in-person session, played the way a GM would: go live, note what happens, bring in the
 * prepared fight, record what the party learned, end with a recap, then run the same campaign for
 * a second group. No AI calls: everything here works with pen-and-paper input only.
 */

import { test, expect, type Page } from '@playwright/test';
import { navigateToView, savedCampaigns, seedCampaign, switchMobileSessionTab } from './helpers';

const LEAD = 'The bell rings at low tide';

const campaign = () => ({
  id: 'journey-campaign',
  title: 'The Tidal Bell',
  setting: 'A harbour town with a bell nobody rings.',
  settingType: 'custom',
  dmStyle: 'power',
  wizardDismissed: true,
  npcs: [{ id: 'npc-warden', name: 'Warden Hale', description: 'Keeps the bell tower.', relationships: [], history: [] }],
  locations: [{ id: 'loc-quay', name: 'The Quay', description: 'Wet stone and rope.', subLocationIds: [], connections: [], pointsOfInterest: [] }],
  adventures: [{
    id: 'adv-bell', title: 'Low Tide', synopsis: 'Find who rings the bell.',
    scenes: [{
      id: 'scene-quay', title: 'Smugglers on the quay', type: 'combat', status: 'planned', readAloudText: 'Lanterns bob in the fog.',
      gmNotes: '', skillChecks: [], rewards: '', npcIds: [], locationId: 'loc-quay',
      encounter: {
        format: 'rw.encounter-plan/1', title: 'Smugglers at the crane',
        groups: [{ custom: { name: 'Smuggler' }, count: 3, side: 'foes' }],
      },
    }],
  }],
  sessionLogs: [{
    id: 'session-one', title: 'Session One', status: 'planned', date: '2026-11-01', recap: '', runningNotes: '', prepNotes: '',
    adventureId: 'adv-bell', plannedSceneIds: ['scene-quay'], structuredNotes: [], beats: [], npcsAppearedIds: [], locationsVisitedIds: [], itemsFoundIds: [],
  }],
  secrets: [{ id: 'secret-bell', title: LEAD, content: 'A hidden spring moves the clapper.', category: 'clue', linkedEntityIds: [], createdAt: '2026-10-26T00:00:00Z' }],
});

const saved = async (page: Page, id: string) => (await savedCampaigns(page)).find(row => row.id === id);

test('a GM runs an in-person session from go-live to a second group', async ({ page }) => {
  test.setTimeout(90_000);
  await seedCampaign(page, campaign());

  // Go live from the planned session, and start the prepared scene.
  await navigateToView(page, 'Session Timeline');
  await page.locator('main').getByRole('button', { name: /Session One/ }).first().click();
  await page.getByRole('button', { name: /run as human dm/i }).click();
  await expect(page.getByRole('button', { name: /end session/i })).toBeVisible();
  await expect(page.getByText('Lanterns bob in the fog.')).toBeVisible();

  const note = page.getByLabel(/session note input/i);
  await note.fill('The party hides behind the crane');
  await note.press('Enter');
  await expect(page.getByText('The party hides behind the crane')).toBeVisible();

  // The prepared fight comes in with one press.
  await switchMobileSessionTab(page, 'Tools');
  await page.locator('main').getByRole('button', { name: 'Combat Tracker', exact: true }).click();
  const planned = page.getByRole('region', { name: 'Prepared fight' });
  await expect(planned).toContainText('3 × Smuggler');
  await planned.getByRole('button', { name: 'Bring them in' }).click();
  await expect(planned).toHaveCount(0);
  await expect.poll(() => page.getByPlaceholder('Combatant Name').evaluateAll(
    inputs => inputs.filter(input => (input as HTMLInputElement).value.startsWith('Smuggler')).length,
  )).toBe(3);
  await page.getByRole('button', { name: /close combat/i }).click();

  // What the party learned goes in tonight's log.
  await navigateToView(page, 'Leads & Lore');
  await page.getByRole('button', { name: `Party learned this: ${LEAD}` }).click();
  await expect(page.getByText('0 not yet learned · 1 learned')).toBeVisible();

  // Wrap up: no AI, a loose end typed by hand, and the session is closed.
  await navigateToView(page, 'Return to Runner');
  await page.getByRole('button', { name: /end session/i }).click();
  const wizard = page.getByRole('dialog', { name: /end session|session end/i });
  await wizard.getByLabel('Session recap').fill('The party watched the smugglers and found the spring.');
  const next = wizard.getByRole('button', { name: 'Next', exact: true });
  while (!(await wizard.getByLabel('Add a loose end').isVisible())) await next.click();
  await wizard.getByLabel('Add a loose end').fill('Who pays the smugglers?');
  await wizard.getByLabel('Add a loose end').press('Enter');
  while (await next.isVisible()) await next.click();
  await wizard.getByRole('button', { name: 'End Session' }).click();
  await expect(wizard).toHaveCount(0);

  await expect.poll(async () => {
    const doc = await saved(page, 'journey-campaign');
    const log = doc?.sessionLogs.find((row: { id: string }) => row.id === 'session-one');
    return {
      live: doc?.activeSessionId ?? null, status: log?.status, recap: log?.recap, loose: String(log?.looseEnds ?? '').includes('Who pays the smugglers?'),
      learned: log?.structuredNotes.filter((entry: { type: string }) => entry.type === 'discovery').length, fights: log?.encounterLog?.length,
    };
  }, { timeout: 12_000 }).toEqual({
    live: null, status: 'completed', recap: 'The party watched the smugglers and found the spring.', loose: true, learned: 1, fights: 1,
  });

  // The same campaign for a second group starts unplayed and leaves the first table alone.
  await page.locator('header').locator('div.relative').first().locator('button').first().click();
  await page.getByText(/all campaigns/i).click();
  await page.getByRole('button', { name: 'Start another table of The Tidal Bell' }).click();
  const dialog = page.getByRole('dialog', { name: 'Start another table' });
  await dialog.getByLabel('Name for this table').fill('The Tidal Bell, Tuesdays');
  await dialog.getByRole('button', { name: 'Start this table' }).click();
  await expect.poll(async () => {
    const rows = await savedCampaigns(page);
    const second = rows.find(row => row.title === 'The Tidal Bell, Tuesdays');
    const first = rows.find(row => row.id === 'journey-campaign');
    const entries = (row?: Record<string, any>) => (row?.sessionLogs ?? []).flatMap((log: any) => log.structuredNotes ?? []).length;
    return {
      played: second?.sessionLogs.filter((log: any) => log.status === 'completed').length, entries: entries(second),
      scenes: second?.adventures[0].scenes.length, lead: second?.secrets.length, firstKept: entries(first) > 0,
    };
  }, { timeout: 12_000 }).toEqual({ played: 0, entries: 0, scenes: 1, lead: 1, firstKept: true });
});

test('typed text that was never blurred survives a reload', async ({ page }) => {
  await seedCampaign(page, campaign());
  await navigateToView(page, 'Setting Overview');
  const synopsis = page.locator('#campaign-setting-synopsis');
  await synopsis.fill('Typed and never blurred: the tide bell rings at noon.');
  await expect(synopsis).toBeFocused();
  await page.reload();
  await expect(page.locator('#campaign-setting-synopsis')).toHaveValue('Typed and never blurred: the tide bell rings at noon.');
});
