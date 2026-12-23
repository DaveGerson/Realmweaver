import { expect, test } from '@playwright/test';
import { expectReadable } from './contrast';
import { gotoFresh, openSaltmere, visit } from './helpers';

/**
 * Every word on the phone screens can be read against what is behind it, in the light and in the dark. Most screens
 * were written for the dark look and recoloured in `index.css` §8: a class that section misses is pale text on a pale
 * card. Open this when a screen looks washed out.
 */

/** Each list view, with the campaign's array its records come from when they have a page of their own. */
const VIEWS = {
  tonight: null, setting: null, npcs: 'npcs', locations: 'locations', factions: 'factions', items: 'items',
  adventures: 'adventures', lorebook: 'articles', plots: 'plots', secrets: null, 'player-characters': 'playerCharacters',
  'session-logs': 'sessionLogs', combat: null, notes: 'notes', relationships: null,
} as const;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test('the title and the campaign creator can be read in the light', async ({ page }) => {
  await gotoFresh(page);
  await expectReadable(page, 'title');
  await page.getByRole('button', { name: /build and run a campaign/i }).click();
  await expect(page.getByRole('heading', { name: /start with a template/i })).toBeVisible();
  await expectReadable(page, 'templates');
  await page.getByRole('button', { name: /start from scratch/i }).click();
  await page.getByRole('radio', { name: /custom world/i }).check();
  await expectReadable(page, 'creator form');
});

for (const light of ['light', 'dark'] as const) {
  test(`every campaign view and record can be read in the ${light}`, async ({ page }) => {
    test.slow();
    await page.addInitScript((value) => localStorage.setItem('realmweaver-page-light', value), light);
    const campaign = await openSaltmere(page);
    await expect(page.locator(`[data-folio-polarity="${light}"]`).first()).toBeAttached();
    for (const [view, collection] of Object.entries(VIEWS)) {
      await visit(page, view);
      await expect.soft(expectReadable(page, view)).resolves.toBeUndefined();
      const record = collection && (campaign[collection] as { id: string }[] | undefined)?.[0];
      if (!record) continue;
      await visit(page, `${view}/${encodeURIComponent(record.id)}`);
      await expect.soft(expectReadable(page, `${view} record`)).resolves.toBeUndefined();
    }
  });
}
