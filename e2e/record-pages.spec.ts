import { expect, test, type Locator, type Page } from '@playwright/test';
import { openSaltmere, recordLine, visit } from './helpers';

/** A person and a place as pages you read, on a phone: one line changed at a time, the secret covered. */

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(extra, 'the page scrolls sideways').toBeLessThanOrEqual(0);
}

/** Every button and field is at least 44px tall to a finger; a name inside a sentence is as tall as its line. */
async function expectFingerTargets(root: Locator): Promise<void> {
  const small = await root.evaluate((el) =>
    [...el.querySelectorAll<HTMLElement>('button:not([aria-haspopup="dialog"]), input, select, textarea')].flatMap((control) => {
      const box = control.getBoundingClientRect();
      if (box.width === 0 || box.height === 0 || getComputedStyle(control).opacity === '0') return [];
      // A control may reach 44px through an invisible ::before around its words.
      const before = getComputedStyle(control, '::before');
      const reach = before.content !== 'none' && before.position === 'absolute'
        ? box.height - parseFloat(before.top) - parseFloat(before.bottom)
        : box.height;
      const name = (control.getAttribute('aria-label') ?? control.textContent ?? '').trim().slice(0, 40);
      return Math.max(box.height, reach) < 43.5 ? [`${control.tagName} "${name}" ${Math.round(box.height)}px`] : [];
    }));
  expect(small, 'controls under 44px tall').toEqual([]);
}

test("a person's page: a line is changed in place and kept, and the secret stays covered", async ({ page }) => {
  const campaign = await openSaltmere(page, 'npcs');
  const ilsa = campaign.npcs.find((npc) => npc.name === 'Ilsa Marren')!;
  await visit(page, `npcs/${ilsa.id}`);
  const person = page.locator('[data-record-page="person"]');
  await expect(person.getByRole('heading', { level: 1, name: 'Ilsa Marren' })).toBeVisible({ timeout: 15000 });
  await expect(person.getByText('A person of the Lamp Wardens', { exact: true })).toBeVisible();
  await expect(person.getByRole('textbox')).toHaveCount(0);
  expect(await person.innerHTML()).not.toContain('let the lamp fail');

  const sounds = recordLine(person, 'How they sound');
  await sounds.locator('p').tap();
  await sounds.getByRole('button', { name: 'Change: How they sound' }).tap();
  const field = person.getByRole('textbox', { name: 'How they sound' });
  await expect(field).toBeFocused();
  await field.fill('Low and even. She never raises her voice.');
  await field.press('Escape');
  await expect(sounds).toContainText('Low and even. She never raises her voice.');

  await person.getByRole('button', { name: 'Open it: What they hide.' }).click();
  await expect(person).toContainText('let the lamp fail');
  await expectNoSidewaysScroll(page);
  await expectFingerTargets(person);
  await page.setViewportSize({ width: 360, height: 780 });
  await expectNoSidewaysScroll(page);

  await page.waitForTimeout(2500); // the autosave waits 2s
  await page.reload();
  await expect(sounds).toContainText('Low and even. She never raises her voice.', { timeout: 15000 });
  expect(await person.innerHTML()).not.toContain('let the lamp fail');
});

test("a place's page: a way on is added where it is read", async ({ page }) => {
  const campaign = await openSaltmere(page, 'locations');
  const lighthouse = campaign.locations.find((place) => place.name === 'The Old Lighthouse')!;
  await visit(page, `locations/${lighthouse.id}`);
  const place = page.locator('[data-record-page="place"]');
  await expect(place.getByRole('heading', { level: 1, name: 'The Old Lighthouse' })).toBeVisible({ timeout: 15000 });
  await expect(place.getByText('A place in Saltmere', { exact: true })).toBeVisible();
  await place.getByRole('button', { name: 'Ways on from here?' }).click();
  const ways = place.getByRole('region', { name: 'Ways on from here' });
  await ways.getByLabel('Where does it lead?').selectOption({ label: 'The Reed Marsh' });
  await ways.getByLabel('What is the way like?').fill('A plank walk over the mud, gone at high tide');
  await ways.getByRole('button', { name: 'Done' }).click();
  await expect(ways).toContainText('To the Reed Marsh: A plank walk over the mud, gone at high tide');
  await expectNoSidewaysScroll(page);
  await expectFingerTargets(place);
});

test("a place's picture is kept on this computer and is still there after a reload", async ({ page }) => {
  const campaign = await openSaltmere(page, 'locations');
  await visit(page, `locations/${campaign.locations.find((place) => place.name === 'The Old Lighthouse')!.id}`);
  const pictures = page.getByRole('region', { name: 'Pictures and maps' });
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 400;
    canvas.getContext('2d')!.fillRect(0, 0, 640, 400);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.locator('input[type="file"][aria-label="Add a picture or map: picture file"]')
    .setInputFiles({ name: 'map.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  const shown = pictures.locator('img').first();
  await expect(shown).toHaveAttribute('src', /^\/api\/pictures\/[0-9a-f]{64}\.webp$/, { timeout: 15000 });
  await page.waitForTimeout(2500); // the autosave waits 2s
  await page.reload();
  await expect(shown).toHaveJSProperty('naturalWidth', 640, { timeout: 15000 });
});
