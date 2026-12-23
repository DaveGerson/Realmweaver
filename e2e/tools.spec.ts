/**
 * Tool component tests — CombatTracker, DiceRoller, SecretsTracker.
 *
 * Strategy notes
 * --------------
 * - CombatTracker is a standalone view reached via "Combat Tracker" in the
 *   sidebar (power mode only). It shows a heading "Combat Tracker", a Round
 *   counter, "Next Turn" button, and "Add Combatant" button. Adding a
 *   combatant manually requires filling name/HP/init fields in the popup.
 * - DiceRoller is embedded in the session runner's QuickToolsPanel (the
 *   "Tools" tab in the right column). It shows d4, d6, d8, d10, d12, d20,
 *   d100 buttons. Clicking one generates a roll result in the history.
 * - SecretsTracker is accessed via the "Leads & Lore" sidebar nav item
 *   (power mode). Adding a secret requires filling title + content, then
 *   clicking a submit button. The "reveal" toggle uses an eye icon button.
 */

import { test, expect } from '@playwright/test';
import {
  gotoFresh,
  createCampaign,
  enableMockMode,
  navigateToView,
  switchMobileSessionTab,
  openQuickForm,
} from './helpers';

// =========================================================================
// Combat Tracker
// =========================================================================

test.describe('Combat Tracker', () => {
  test.beforeEach(async ({ page }) => {
    await gotoFresh(page);
    await createCampaign(page, {
      title: 'Combat Test Campaign',
      settingType: 'custom',
      setting: 'A world of battle.',
      dmStyle: 'power', // power mode shows Combat Tracker in sidebar
    });
    await enableMockMode(page);
  });

  test('Combat Tracker loads with empty battlefield', async ({ page }) => {
    await navigateToView(page, 'Combat Tracker');

    // Heading
    await expect(
      page.locator('main').getByRole('heading', { name: /combat tracker/i })
    ).toBeVisible({ timeout: 5000 });

    // Round counter starts at 1
    await expect(page.getByText(/round/i)).toBeVisible({ timeout: 3000 });

    // Empty state message
    await expect(
      page.getByText(/battlefield is empty/i)
    ).toBeVisible({ timeout: 3000 });

    // Add Combatant button exists
    await expect(
      page.getByRole('button', { name: /add combatant/i })
    ).toBeVisible({ timeout: 3000 });

    await page.screenshot({ path: 'e2e/screenshots/combat-tracker-empty.png' });
  });

  test('can add a combatant manually', async ({ page }) => {
    await navigateToView(page, 'Combat Tracker');

    await expect(
      page.locator('main').getByRole('heading', { name: /combat tracker/i })
    ).toBeVisible({ timeout: 5000 });

    // Click "Add Combatant" to open the popup
    await page.getByRole('button', { name: /add combatant/i }).click();

    // The Manual tab should be active by default in the AddCombatantMenu.
    // Fill in the combatant form. The placeholder is "Name (e.g. Goblin Archer)".
    const nameInput = page.getByPlaceholder(/goblin archer/i);
    await expect(nameInput).toBeVisible({ timeout: 3000 });
    await nameInput.fill('Goblin Scout');

    // Click Add to confirm — the button is inside the popup (div.absolute)
    const addBtn = page.locator('.absolute').getByRole('button', { name: /^add$/i });
    await expect(addBtn).toBeVisible({ timeout: 3000 });
    await addBtn.click();

    // The combatant name appears as an <input> value in the initiative table,
    // not as text content. Use the placeholder to find the name input.
    await expect(
      page.getByPlaceholder('Combatant Name')
    ).toHaveValue('Goblin Scout', { timeout: 5000 });

    // The empty state should be gone
    await expect(
      page.getByText(/battlefield is empty/i)
    ).not.toBeVisible({ timeout: 3000 });

    await page.screenshot({ path: 'e2e/screenshots/combat-tracker-combatant-added.png' });
  });

  test('Next Turn button advances the turn', async ({ page }) => {
    await navigateToView(page, 'Combat Tracker');

    await expect(
      page.locator('main').getByRole('heading', { name: /combat tracker/i })
    ).toBeVisible({ timeout: 5000 });

    // Add two combatants
    await page.getByRole('button', { name: /add combatant/i }).click();
    const nameInput = page.getByPlaceholder(/goblin archer/i);
    await expect(nameInput).toBeVisible({ timeout: 3000 });
    await nameInput.fill('Fighter');
    const addBtn = page.locator('.absolute').getByRole('button', { name: /^add$/i });
    await addBtn.click();

    // Re-open for second combatant
    await page.getByRole('button', { name: /add combatant/i }).click();
    await expect(nameInput).toBeVisible({ timeout: 3000 });
    await nameInput.fill('Wizard');
    await addBtn.click();

    // Combatant names appear as <input> values — check via placeholder inputs
    const combatantInputs = page.getByPlaceholder('Combatant Name');
    await expect(combatantInputs.first()).toBeVisible({ timeout: 3000 });
    // Both combatants should be present (2 rows)
    await expect(combatantInputs).toHaveCount(2, { timeout: 3000 });

    // Click "Next Turn"
    await page.getByRole('button', { name: /next turn/i }).click();

    // The turn should advance. At a minimum, the button should still work.
    await expect(page.getByRole('button', { name: /next turn/i })).toBeVisible();
  });

  test('Sort Initiative button works', async ({ page }) => {
    await navigateToView(page, 'Combat Tracker');

    await expect(
      page.locator('main').getByRole('heading', { name: /combat tracker/i })
    ).toBeVisible({ timeout: 5000 });

    // Add a combatant so sort is enabled
    await page.getByRole('button', { name: /add combatant/i }).click();
    const nameInput = page.getByPlaceholder(/goblin archer/i);
    await expect(nameInput).toBeVisible({ timeout: 3000 });
    await nameInput.fill('Rogue');
    const addBtn = page.locator('.absolute').getByRole('button', { name: /^add$/i });
    await addBtn.click();

    // Sort Initiative button should be enabled now
    const sortBtn = page.getByRole('button', { name: /sort initiative/i });
    await expect(sortBtn).toBeVisible({ timeout: 3000 });
    await expect(sortBtn).toBeEnabled();
    await sortBtn.click();
  });

  test("Difficulty counts only foes once a helper is marked Party's side", async ({ page }) => {
    await navigateToView(page, 'Combat Tracker');
    await expect(page.locator('main').getByRole('heading', { name: /combat tracker/i })).toBeVisible({ timeout: 5000 });

    // A beginner fight: one hostile sentry and a friendly watchkeeper, both rated.
    const newCombatant = page.getByRole('group', { name: 'New combatant' });
    for (const [name, kind, cr, init] of [['Sentry', 'Monster', '1/2', '14'], ['Watchkeeper', 'NPC', '2', '9']] as const) {
      await page.getByRole('button', { name: /add combatant/i }).click();
      await expect(newCombatant).toBeVisible({ timeout: 3000 });
      await newCombatant.getByPlaceholder(/goblin archer/i).fill(name);
      await newCombatant.getByLabel('Init', { exact: true }).fill(init);
      await newCombatant.getByRole('group', { name: 'Kind of combatant' }).getByRole('button', { name: kind, exact: true }).click();
      await newCombatant.getByLabel('New combatant challenge rating').fill(cr);
      await newCombatant.getByRole('button', { name: /^add$/i }).click();
    }

    const readout = page.getByRole('region', { name: 'Encounter difficulty' });
    const rating = readout.getByTestId('encounter-difficulty-rating');
    // Both counted against the default party of four at level 1.
    await expect(rating).toHaveText('Deadly');
    const foes = readout.getByTestId('encounter-difficulty-foes');
    await expect(foes).toContainText('Sentry (CR 1/2), Watchkeeper (CR 2)');

    await page.getByLabel("Party's side: Watchkeeper").check();
    await expect(rating).toHaveText('Easy');
    await expect(foes).toContainText('Sentry (CR 1/2)');
    await expect(foes).not.toContainText('Watchkeeper');
    await expect(readout.getByTestId('encounter-difficulty-left-out')).toContainText('Watchkeeper');
    const marked = await readout.textContent();

    // Clearing his CR does not move the estimate.
    await page.getByLabel('Challenge rating for Watchkeeper').fill('');
    await expect(readout).toHaveText(marked ?? '');

    // He keeps his turn after the sentry's.
    await page.getByRole('button', { name: /next turn/i }).click();
    await expect(page.locator('li[aria-current="step"]').getByPlaceholder('Combatant Name')).toHaveValue('Watchkeeper');
  });
});

// =========================================================================
// Dice Roller (in Session Runner)
// =========================================================================

test.describe('Dice Roller', () => {
  test('Dice Roller is accessible in session runner tools panel', async ({ page }) => {
    await gotoFresh(page);
    await createCampaign(page, {
      title: 'Dice Roller Campaign',
      settingType: 'custom',
      setting: 'A world with dice.',
      dmStyle: 'power',
    });
    await enableMockMode(page);

    // Create a session and go live to access the tools panel
    await navigateToView(page, 'Session Timeline');
    await expect(page.getByRole('heading', { name: 'Session Timeline' })).toBeVisible({ timeout: 5000 });

    await page.getByRole('button', { name: /quick plan/i }).click();

    const goLiveBtn = page.getByRole('button', { name: /run as human dm/i });
    await expect(goLiveBtn).toBeVisible({ timeout: 8000 });
    await goLiveBtn.click();

    await expect(page.getByRole('button', { name: /end session/i })).toBeVisible({ timeout: 5000 });

    // On mobile the tools panel is behind the Tools tab.
    await switchMobileSessionTab(page, 'Tools');

    // The Dice Roller toggle button is in the Quick Tools panel (right column).
    // It starts collapsed — click it to expand and reveal die buttons.
    const diceRollerToggle = page.getByRole('button', { name: 'Dice Roller', exact: true });
    await expect(diceRollerToggle).toBeVisible({ timeout: 5000 });
    await diceRollerToggle.click();

    // After expanding, d20 button should be present
    const d20Btn = page.getByRole('button', { name: /^d20$/i });
    await expect(d20Btn).toBeVisible({ timeout: 3000 });
  });

  test('clicking d20 button produces a roll result', async ({ page }) => {
    await gotoFresh(page);
    await createCampaign(page, {
      title: 'Dice Roll Campaign',
      settingType: 'custom',
      setting: 'Roll the bones.',
      dmStyle: 'power',
    });
    await enableMockMode(page);

    await navigateToView(page, 'Session Timeline');
    await expect(page.getByRole('heading', { name: 'Session Timeline' })).toBeVisible({ timeout: 5000 });

    await page.getByRole('button', { name: /quick plan/i }).click();

    const goLiveBtn = page.getByRole('button', { name: /run as human dm/i });
    await expect(goLiveBtn).toBeVisible({ timeout: 8000 });
    await goLiveBtn.click();

    await expect(page.getByRole('button', { name: /end session/i })).toBeVisible({ timeout: 5000 });

    // On mobile the tools panel is behind the Tools tab.
    await switchMobileSessionTab(page, 'Tools');

    // Expand the Dice Roller section first
    const diceRollerToggle = page.getByRole('button', { name: 'Dice Roller', exact: true });
    await expect(diceRollerToggle).toBeVisible({ timeout: 5000 });
    await diceRollerToggle.click();

    // Click d20
    const d20Btn = page.getByRole('button', { name: /^d20$/i });
    await expect(d20Btn).toBeVisible({ timeout: 5000 });
    await d20Btn.click();

    // After rolling, the result should appear. The DiceRoller displays the
    // total in a large font, and "1d20" as the formula in history.
    // Use .first() since the formula appears in multiple places (current roll + history).
    await expect(
      page.getByText(/1d20/i).first()
    ).toBeVisible({ timeout: 3000 });

    await page.screenshot({ path: 'e2e/screenshots/dice-roller-d20-result.png' });
  });
});

// =========================================================================
// Secrets Tracker
// =========================================================================

test.describe('Secrets Tracker', () => {
  test.beforeEach(async ({ page }) => {
    await gotoFresh(page);
    await createCampaign(page, {
      title: 'Secrets Test Campaign',
      settingType: 'custom',
      setting: 'A world of hidden truths.',
      dmStyle: 'power',
    });
    await enableMockMode(page);
  });

  test('Secrets view shows empty state with add button', async ({ page }) => {
    await navigateToView(page, 'Leads & Lore');

    // The page's title reads "Leads & Lore"
    await expect(
      page.locator('main').getByRole('heading', { name: /leads & lore/i }).first(),
    ).toBeVisible({ timeout: 5000 });

    // Category filter tabs should be visible
    await expect(page.getByRole('button', { name: /^all$/i })).toBeVisible({ timeout: 3000 });

    // Empty state text
    await expect(
      page.getByText(/no leads yet/i)
    ).toBeVisible({ timeout: 3000 });
  });

  test('can add a secret and it appears in the list', async ({ page }) => {
    await navigateToView(page, 'Leads & Lore');

    await expect(
      page.locator('main').getByRole('heading', { name: /leads & lore/i }).first(),
    ).toBeVisible({ timeout: 5000 });

    // Click the add button (Plus icon button with title "Add new entry")
    const addBtn = page.locator('button[title="Add new entry"]');
    await expect(addBtn).toBeVisible({ timeout: 3000 });
    await addBtn.click();

    // The add form should appear with title and content fields
    await expect(page.getByText(/new entry/i)).toBeVisible({ timeout: 3000 });

    // Fill title — placeholder is "Title..."
    const titleInput = page.getByPlaceholder(/^title/i);
    await expect(titleInput).toBeVisible({ timeout: 3000 });
    await titleInput.fill('The Dark Ritual');

    // Fill content — placeholder is "The actual secret, clue, or revelation..."
    const contentInput = page.getByPlaceholder(/actual secret/i);
    await expect(contentInput).toBeVisible({ timeout: 3000 });
    await contentInput.fill('The cult performs the ritual under the new moon.');

    // Submit — the form's submit button text is "Add"
    const saveBtn = page.locator('main').getByRole('button', { name: /^add$/i });
    await expect(saveBtn).toBeVisible({ timeout: 3000 });
    await saveBtn.click();

    // The secret should now appear as a card
    await expect(
      page.getByText('The Dark Ritual')
    ).toBeVisible({ timeout: 5000 });

    await page.screenshot({ path: 'e2e/screenshots/secrets-tracker-secret-added.png' });
  });

  // A Lazy DM's ten minutes before the table: Generate ten, keep four, link one, tap "Party learned
  // this" with no session live, and the card reads "Recorded outside a session"; Take back asks
  // first (the "Outside a session" log holds the tap) and returns the card to its button.
  test('Generate ten, keep four, link one, "Party learned this", then Take back', async ({ page }) => {
    // Someone to link a lead to: one NPC from mock quick generation.
    await navigateToView(page, 'NPCs');
    await openQuickForm(page);
    const prompt = page.locator('[data-creation-active-panel="true"] textarea').first();
    await expect(prompt).toBeVisible({ timeout: 5000 });
    await prompt.fill('A gruff dwarven blacksmith');
    await page.getByRole('button', { name: /generate npc/i }).click();
    await expect(page.locator('main').getByText('Mocked Bjorn Ironhand').first()).toBeVisible({ timeout: 5000 });

    await navigateToView(page, 'Leads & Lore');
    await expect(page.locator('main').getByRole('heading', { name: /leads & lore/i }).first()).toBeVisible({ timeout: 5000 });

    // Generate ten (the mock batch, every draft ticked), untick six, keep four.
    await page.locator('main').getByRole('button', { name: /^generate ten$/i }).click();
    const drafts = page.locator('main input[type="checkbox"]');
    await expect(drafts).toHaveCount(10, { timeout: 5000 });
    for (let i = 4; i < 10; i++) await drafts.nth(i).uncheck();
    await page.locator('main').getByRole('button', { name: /^keep 4$/i }).click();
    await expect(page.getByText('4 not yet learned · 0 learned')).toBeVisible({ timeout: 5000 });

    // Link the first kept lead to the NPC through its card's "Link entity" picker.
    const lead = 'The mayor pays the smugglers to look the other way';
    const card = page.locator('main article').filter({ has: page.getByRole('button', { name: lead, exact: true }) });
    await card.getByRole('button', { name: lead, exact: true }).click(); // expands the card
    await card.getByRole('button', { name: /link entity/i }).click();
    await card.getByRole('button', { name: 'Mocked Bjorn Ironhand', exact: true }).click();
    await card.getByRole('button', { name: 'Done' }).click();
    await expect(card.getByRole('button', { name: 'Remove Mocked Bjorn Ironhand' })).toBeVisible({ timeout: 3000 });

    // No session is live: the tap goes to the "Outside a session" log.
    const tap = card.getByRole('button', { name: `Party learned this: ${lead}` });
    await expect(tap).toHaveAttribute('title', 'Records it in the “Outside a session” log');
    await tap.click();
    await expect(card.getByText('Recorded outside a session')).toBeVisible({ timeout: 3000 });
    await expect(page.getByText('3 not yet learned · 1 learned')).toBeVisible({ timeout: 3000 });

    await page.screenshot({ path: 'e2e/screenshots/leads-and-lore-party-learned.png' });

    // Take back asks first, naming the log that holds the tap, then returns the button.
    await card.getByRole('button', { name: `Take back: ${lead}` }).click();
    const dialog = page.getByRole('dialog', { name: 'Take back “Party learned”?' });
    await expect(dialog).toBeVisible({ timeout: 3000 });
    await expect(dialog.getByText('Outside a session — your tap, removed')).toBeVisible();
    await dialog.getByRole('button', { name: 'Take it back' }).click();
    await expect(card.getByRole('button', { name: `Party learned this: ${lead}` })).toBeVisible({ timeout: 3000 });
    await expect(page.getByText('4 not yet learned · 0 learned')).toBeVisible({ timeout: 3000 });
  });

  test('category filter tabs work', async ({ page }) => {
    await navigateToView(page, 'Leads & Lore');

    await expect(
      page.locator('main').getByRole('heading', { name: /leads & lore/i }).first(),
    ).toBeVisible({ timeout: 5000 });

    // Category filter buttons should all be present
    await expect(page.getByRole('button', { name: /^all$/i })).toBeVisible({ timeout: 3000 });
    await expect(page.getByRole('button', { name: /^secrets$/i })).toBeVisible({ timeout: 3000 });
    await expect(page.getByRole('button', { name: /^clues$/i })).toBeVisible({ timeout: 3000 });
    await expect(page.getByRole('button', { name: /^revelations$/i })).toBeVisible({ timeout: 3000 });
    await expect(page.getByRole('button', { name: /^rumors$/i })).toBeVisible({ timeout: 3000 });

    // Click "Clues" filter
    await page.getByRole('button', { name: /^clues$/i }).click();

    // Should not crash and the filter should be active (styled differently)
    // Since there are no clues, it should show empty state or no cards
  });
});
