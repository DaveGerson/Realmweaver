/**
 * DM Tools tests — DM Coach, Continuity Checker,
 * Leads & Lore tracker, and Keyboard Shortcuts help panel.
 *
 * Strategy notes
 * --------------
 * - The DM Coach is opened via the header button with
 *   aria-label="Open or close DM Coach". It renders as an aside panel with
 *   the heading "DM Coach".
 * - "Continuity" opens the ContinuityChecker modal. The header button has
 *   aria-label="Check campaign continuity". The modal has a heading that
 *   matches /continuity/i. Only visible in 'standard' or 'power' dmStyle
 *   (it is hidden in 'guided').
 * - "Leads & Lore" is a sidebar nav item (visible only in power mode).
 *   Clicking it switches activeView to 'secrets' which renders
 *   <ContentWrapper title="Leads & Lore"> in main.
 * - Keyboard shortcuts panel opens via `?` keypress (the 'help' shortcut).
 *   It renders in a fixed overlay with heading "Keyboard Shortcuts". Only
 *   visible in 'standard' or 'power' mode.
 * - All campaigns are created with dmStyle 'power' so all features are visible.
 */

import { test, expect } from '@playwright/test';
import {
  clickHeaderTool,
  gotoFresh,
  createCampaign,
  enableMockMode,
  navigateToView,
} from './helpers';

test.describe('DM Tools', () => {
  test.beforeEach(async ({ page }) => {
    await gotoFresh(page);
    await createCampaign(page, {
      title: 'DM Tools Campaign',
      settingType: 'custom',
      setting: 'A world of darkness.',
      dmStyle: 'power',
    });
    await enableMockMode(page);
  });

  // -------------------------------------------------------------------------
  // 1. DM Coach opens from the header
  // -------------------------------------------------------------------------

  test('DM Coach panel opens when header button is clicked', async ({ page }) => {
    await clickHeaderTool(page, /open or close dm coach/i);

    // The panel is an <aside> containing the heading "DM Coach"
    await expect(page.getByRole('heading', { name: /dm coach/i })).toBeVisible({ timeout: 5000 });

    // The tool tabs should be visible (Narrate, Improvise, Table, Roleplay)
    // Use exact: true to avoid matching prompt chip buttons that contain "Narrate"
    await expect(page.getByRole('button', { name: 'Narrate', exact: true })).toBeVisible({ timeout: 3000 });
    await expect(page.getByRole('button', { name: 'Improvise', exact: true })).toBeVisible({ timeout: 3000 });

    await page.screenshot({ path: 'e2e/screenshots/dm-coach-open.png' });
  });

  // -------------------------------------------------------------------------
  // 2. DM Coach closes when header button is clicked again
  // -------------------------------------------------------------------------

  test('DM Coach panel closes on second header button click', async ({ page }) => {
    // Open
    await clickHeaderTool(page, /open or close dm coach/i);
    await expect(page.getByRole('heading', { name: /dm coach/i })).toBeVisible({ timeout: 5000 });

    // Close
    await clickHeaderTool(page, /open or close dm coach/i);
    await expect(page.getByRole('heading', { name: /dm coach/i })).not.toBeVisible({ timeout: 3000 });
  });

  // -------------------------------------------------------------------------
  // 3. Continuity Checker opens from the header
  // -------------------------------------------------------------------------

  test('Continuity Checker modal opens when header button is clicked', async ({ page }) => {
    await clickHeaderTool(page, /check campaign continuity/i);

    // The ContinuityChecker renders as a modal overlay.
    // It contains a heading with "Continuity" in the text.
    await expect(
      page.getByRole('heading', { name: /continuity/i }).first()
    ).toBeVisible({ timeout: 5000 });

    await page.screenshot({ path: 'e2e/screenshots/continuity-checker-open.png' });
  });

  // -------------------------------------------------------------------------
  // 4. Leads & Lore view loads from sidebar
  // -------------------------------------------------------------------------

  test('Leads & Lore view loads when clicked in sidebar', async ({ page }) => {
    await navigateToView(page, 'Leads & Lore');

    // The ContentWrapper renders a heading containing "Leads & Lore"
    await expect(
      page.locator('main').getByRole('heading', { name: /leads & lore/i }).first()
    ).toBeVisible({ timeout: 5000 });

    // The SecretsTracker should show category filter buttons
    await expect(page.getByRole('button', { name: /^all$/i })).toBeVisible({ timeout: 5000 });

    await page.screenshot({ path: 'e2e/screenshots/secrets-tracker-open.png' });
  });

  // -------------------------------------------------------------------------
  // 5. Keyboard shortcuts help panel opens on "?" keypress
  // -------------------------------------------------------------------------

  test('Keyboard Shortcuts panel opens on pressing the ? key', async ({ page }) => {
    // Press the '?' key to trigger the 'help' shortcut action
    await page.keyboard.press('?');

    // The KeyboardShortcutsHelp panel renders with this heading
    await expect(
      page.getByText(/keyboard shortcuts/i).first()
    ).toBeVisible({ timeout: 5000 });

    await page.screenshot({ path: 'e2e/screenshots/keyboard-shortcuts-open.png' });
  });
});
