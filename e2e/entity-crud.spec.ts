/**
 * Entity CRUD tests — creation, editing, and deletion for the major entity
 * types: NPC, Location, Faction, and Adventure.
 *
 * Strategy notes
 * --------------
 * - All dashboards default to "Create via Chat" mode. The form-based
 *   generators are faster and more predictable for automation because the
 *   mock returns a deterministic payload immediately after one click. We
 *   always switch to "Switch to form" first.
 * - After entity generation the app auto-navigates to the entity editor, so
 *   every "appears in list" test navigates back to the dashboard view before
 *   asserting the card count.
 * - Entity names appear in multiple places (sidebar breadcrumb, editor title,
 *   list card). All name assertions are scoped to `main` so we avoid strict-
 *   mode violations from sidebar duplicates.
 * - The NPC name input has no `for`/`htmlFor` association. We locate it with
 *   `locator('input[name="name"]')`.
 * - Delete triggers window.confirm — Playwright accepts it automatically.
 * - Mock names returned by the mock service:
 *     NPC       → "Mocked Bjorn Ironhand"
 *     Location  → "The Mocked Whispering Falls"
 *     Faction   → "The Mocked Silent Hand"
 *     Adventure → "The Mock Adventure"
 */

import { test, expect, type Page } from '@playwright/test';
import {
  openRecordLine,
  openRecordName,
  recordLine,
  gotoFresh,
  createCampaign,
  enableMockMode,
  navigateToView,
  openQuickForm,
} from './helpers';

// ---------------------------------------------------------------------------
// Shared setup — a fresh campaign with mock mode ON before every test
// ---------------------------------------------------------------------------

test.describe('Entity CRUD', () => {
  test.beforeEach(async ({ page }) => {
    await gotoFresh(page);
    await createCampaign(page, {
      title: 'Entity CRUD Campaign',
      settingType: 'custom',
      setting: 'A dark fantasy world.',
      dmStyle: 'power', // power mode shows all sidebar items
    });
    await enableMockMode(page);
  });

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  /**
   * Switch a dashboard from the default "Create via Chat" mode to the form
   * (quick-generate) mode.
   */
  async function switchToFormMode(page: Page): Promise<void> {
    await openQuickForm(page);
  }

  /**
   * Fill the quick-generate textarea and click the generate button.
   * All form generators use a plain <textarea> as their prompt field.
   */
  async function quickGenerate(
    page: Page,
    prompt: string,
    generateBtnPattern: RegExp
  ): Promise<void> {
    const textarea = page.locator('[data-creation-active-panel="true"] textarea').first();
    await expect(textarea).toBeVisible({ timeout: 5000 });
    await textarea.fill(prompt);

    const generateBtn = page.getByRole('button', { name: generateBtnPattern });
    await expect(generateBtn).toBeVisible({ timeout: 3000 });
    await generateBtn.click();
  }

  // -------------------------------------------------------------------------
  // 1. Generate NPC in mock mode
  // -------------------------------------------------------------------------

  test('generate NPC appears in the dashboard list', async ({ page }) => {
    await navigateToView(page, 'NPCs');
    await switchToFormMode(page);
    await quickGenerate(page, 'A gruff dwarven blacksmith', /generate npc/i);

    // After generation the app auto-navigates to the NPC editor.
    // The editor heading contains the NPC name in main content.
    // Scope to main to avoid collisions with sidebar breadcrumb text.
    await expect(
      page.locator('main').getByText('Mocked Bjorn Ironhand').first()
    ).toBeVisible({ timeout: 5000 });

    // Navigate back to the NPCs list to confirm the card appears
    await navigateToView(page, 'NPCs');
    await expect(page.getByText(/existing npcs \(1\)/i)).toBeVisible({ timeout: 5000 });
    await expect(
      page.locator('main').getByText('Mocked Bjorn Ironhand')
    ).toBeVisible({ timeout: 3000 });
  });

  // -------------------------------------------------------------------------
  // 2. Edit NPC name
  // -------------------------------------------------------------------------

  test('edit NPC name persists after blur', async ({ page }, info) => {
    await navigateToView(page, 'NPCs');
    await switchToFormMode(page);
    await quickGenerate(page, 'A gruff dwarven blacksmith', /generate npc/i);

    const main = page.locator('main');
    const touch = Boolean(info.project.use.hasTouch);
    const nameInput = await openRecordName(main, touch);
    await expect(nameInput).toBeVisible({ timeout: 5000 });
    await expect(nameInput).toHaveValue('Mocked Bjorn Ironhand');

    // A desktop window can cross the breakpoint with a field still waiting to save on blur.
    await nameInput.fill('Bjorn Steelbeard');
    if (!touch) await page.setViewportSize({ width: 820, height: 960 });
    await expect(nameInput).toBeFocused();
    await nameInput.press('Tab');
    const finalName = touch ? 'Bjorn Steelbeard' : 'Bjorn of the Forge';
    if (!touch) {
      await expect(recordLine(main, 'Name')).toContainText('Bjorn Steelbeard');
      const line = await openRecordLine(main, 'Name', false);
      const field = line.getByRole('textbox', { name: 'Name', exact: true });
      await field.fill(finalName);
      await page.setViewportSize({ width: 1280, height: 900 });
      await expect(field).toBeFocused();
      // Escape closes the line and keeps the edit.
      await field.press('Escape');
      await expect(nameInput).toHaveValue(finalName);
    }

    // Navigate to the NPC list to confirm the updated name appears on the card
    await navigateToView(page, 'NPCs');
    await expect(main.getByText(finalName)).toBeVisible({ timeout: 5000 });
  });

  // -------------------------------------------------------------------------
  // 3. Delete NPC
  // -------------------------------------------------------------------------

  test('delete NPC removes it from the dashboard list', async ({ page }) => {
    await navigateToView(page, 'NPCs');
    await switchToFormMode(page);
    await quickGenerate(page, 'A guard with a secret', /generate npc/i);

    // Editor is already open after generation.
    const deleteBtn = page.getByRole('button', { name: /delete npc/i });
    await expect(deleteBtn).toBeVisible({ timeout: 5000 });
    await deleteBtn.click();

    // The app uses useConfirmDialog which renders a ConfirmDialog overlay.
    // The confirm button defaults to "Confirm" text.
    const confirmBtn = page.locator('[role="dialog"]').getByRole('button', { name: /confirm/i });
    await expect(confirmBtn).toBeVisible({ timeout: 3000 });
    await confirmBtn.click();

    // After deletion the app navigates back to the NPCs dashboard (count = 0)
    await expect(
      page.getByText(/existing npcs \(0\)/i)
    ).toBeVisible({ timeout: 5000 });

    // The entity list card should be gone (empty state shown instead)
    await expect(
      page.locator('main').getByText(/^No NPCs yet$/i)
    ).toBeVisible({ timeout: 3000 });
  });

  // -------------------------------------------------------------------------
  // 4. Generate Location
  // -------------------------------------------------------------------------

  test('generate Location appears in the dashboard list', async ({ page }) => {
    await navigateToView(page, 'Locations');
    await switchToFormMode(page);
    await quickGenerate(page, 'A haunted cave near the river', /generate location/i);

    // Editor auto-opens — confirm name is visible in main content
    await expect(
      page.locator('main').getByText('The Mocked Whispering Falls').first()
    ).toBeVisible({ timeout: 5000 });

    // Navigate back to the list
    await navigateToView(page, 'Locations');
    await expect(page.getByText(/existing locations \(1\)/i)).toBeVisible({ timeout: 5000 });
    await expect(
      page.locator('main').getByText('The Mocked Whispering Falls')
    ).toBeVisible({ timeout: 3000 });
  });

  // -------------------------------------------------------------------------
  // 5. Generate Faction
  // -------------------------------------------------------------------------

  test('generate Faction appears in the dashboard list', async ({ page }) => {
    await navigateToView(page, 'Factions');
    await switchToFormMode(page);
    await quickGenerate(page, 'A shadowy thieves guild', /generate faction/i);

    await expect(
      page.locator('main').getByText('The Mocked Silent Hand').first()
    ).toBeVisible({ timeout: 5000 });

    await navigateToView(page, 'Factions');
    await expect(page.getByText(/existing factions \(1\)/i)).toBeVisible({ timeout: 5000 });
    await expect(
      page.locator('main').getByText('The Mocked Silent Hand')
    ).toBeVisible({ timeout: 3000 });
  });

  // -------------------------------------------------------------------------
  // 6. Generate Adventure
  // -------------------------------------------------------------------------

  test('generate Adventure appears in the dashboard list', async ({ page }) => {
    await navigateToView(page, 'Adventures');
    await switchToFormMode(page);
    await quickGenerate(
      page,
      'A dungeon crawl to rescue a kidnapped noble',
      /generate adventure/i
    );

    // Editor auto-opens — confirm the adventure title appears in main content
    await expect(
      page.locator('main').getByText(/the mock adventure/i).first()
    ).toBeVisible({ timeout: 5000 });

    // Navigate back to the list
    await navigateToView(page, 'Adventures');
    await expect(
      page.getByText(/existing adventures \(1\)/i)
    ).toBeVisible({ timeout: 5000 });
    await expect(
      page.locator('main').getByText('The Mock Adventure')
    ).toBeVisible({ timeout: 3000 });

    // Adventures include scenes — mock adventure has 1 scene
    await expect(
      page.locator('main').getByText(/1.*scene|scene.*1/i)
    ).toBeVisible({ timeout: 3000 });
  });
});
