import { type Locator, type Page, expect } from '@playwright/test';
import saltmere from './fixtures/saltmere.json' with { type: 'json' };

// ---------------------------------------------------------------------------
// Internal utilities
// ---------------------------------------------------------------------------

/**
 * Genuinely wait for a locator to become visible within `timeout`, resolving
 * to `true`/`false` instead of throwing.
 *
 * Playwright documents `isVisible`'s timeout option as ignored — that call
 * does not wait for the element to become visible and returns immediately,
 * so using it as a boolean probe is a race: the element may appear a moment
 * later and the probe still reports false.
 */
async function isVisibleWithin(locator: Locator, timeout: number): Promise<boolean> {
  return locator.waitFor({ state: 'visible', timeout }).then(
    () => true,
    () => false
  );
}

/**
 * Race a set of mutually-exclusive locators and resolve to the index of
 * whichever becomes visible first, or -1 if none do within their own
 * timeout.
 *
 * Unlike probing candidates one at a time with `isVisibleWithin` (which pays
 * each candidate's full timeout in sequence when an earlier candidate is
 * absent), this waits on all candidates concurrently and settles the moment
 * the first one resolves — the common case (the app is already on one of
 * the expected screens) returns almost instantly instead of after N*timeout.
 * Only resolves -1 once every candidate has genuinely timed out, so it never
 * under-waits relative to the serial version.
 */
async function raceVisible(
  candidates: Array<{ locator: Locator; timeout: number }>
): Promise<number> {
  return new Promise<number>((resolve) => {
    let settled = false;
    let remaining = candidates.length;
    candidates.forEach(({ locator, timeout }, index) => {
      locator.waitFor({ state: 'visible', timeout }).then(
        () => {
          if (!settled) {
            settled = true;
            resolve(index);
          }
        },
        () => {
          remaining -= 1;
          if (!settled && remaining === 0) {
            settled = true;
            resolve(-1);
          }
        }
      );
    });
  });
}

// ---------------------------------------------------------------------------
// Storage helpers
// ---------------------------------------------------------------------------

/**
 * Reset Realmweaver localStorage to a clean "no campaigns" state, then
 * reload so the app re-initialises from scratch.
 *
 * Sets 'realmweaver-campaigns' to '[]' instead of removing the key.
 * When the key is absent, campaignService.init() creates the demo "Winter's
 * Daughter" campaign and jumps to 'editing'. An empty array sends it to the
 * 'welcome' state instead.
 */
export async function gotoFresh(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('realmweaver'))
      .forEach((k) => localStorage.removeItem(k));
    // Empty array -> campaignService.init() -> appStatus = 'welcome'
    localStorage.setItem('realmweaver-campaigns', '[]');
  });
  await page.reload();
  await expect(
    page.getByRole('button', { name: /build and run a campaign/i })
  ).toBeVisible({ timeout: 8000 });
}

// ---------------------------------------------------------------------------
// Mock Mode
// ---------------------------------------------------------------------------

/**
 * Ensure mock mode is ON.
 *
 * The toggle is a <button role="switch" aria-checked={isMockMode}>. It only
 * appears in the header once a campaign is active. Mock mode defaults to true
 * in App.tsx, so this is mainly needed after toggling it off.
 */
export async function enableMockMode(page: Page): Promise<void> {
  const toggle = page.locator('[role="switch"]').first();
  // Every call site in the suite calls this after createCampaign(), which
  // already waits for the sidebar heading — by then the header (and this
  // toggle) is definitely mounted, so a short wait is enough; it only needs
  // to be long enough to survive a paint/effect tick, not a full 2s budget
  // for a "campaign never loads" case that createCampaign already ruled out.
  if (!(await isVisibleWithin(toggle, 500))) {
    return;
  }
  const isChecked = (await toggle.getAttribute('aria-checked')) === 'true';
  if (!isChecked) {
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
  }
}

// ---------------------------------------------------------------------------
// Campaign creation
// ---------------------------------------------------------------------------

type DmStyleOption = 'guided' | 'standard' | 'power';

interface CreateCampaignOptions {
  title?: string;
  dmStyle?: DmStyleOption;
  settingType?: 'official' | 'custom';
  setting?: string;
}

/**
 * Create a campaign starting from any pre-campaign screen or from within an
 * active campaign via the header dropdown.
 *
 * After submission, waits for the sidebar to show the new campaign's title.
 *
 * Flow (Phase F): Welcome → CampaignCreator (template-select step) →
 *   click "Start From Scratch" → campaign-form step → fill form → submit.
 */
export async function createCampaign(
  page: Page,
  options: CreateCampaignOptions = {}
): Promise<void> {
  const {
    title = 'Test Campaign',
    dmStyle = 'standard',
    settingType = 'custom',
    setting = 'A dark fantasy world full of danger and mystery.',
  } = options;

  // Navigate to the creator if not already there.
  // The template-select step shows "Start With a Template?" heading.
  // The campaign-form step shows "Create Your Campaign" heading.
  const templateSelectHeading = page.getByRole('heading', { name: /start with a template/i });
  const creatorHeading = page.getByRole('heading', { name: 'Create Your Campaign' });

  // The two headings are mutually exclusive (at most one screen is showing at
  // a time), so race them instead of probing each serially — the common case
  // (already on one of these screens) resolves almost instantly instead of
  // paying up to 2x500ms.
  const initialScreen = await raceVisible([
    { locator: templateSelectHeading, timeout: 500 },
    { locator: creatorHeading, timeout: 500 },
  ]);
  const isOnTemplateSelect = initialScreen === 0;
  const isOnCreatorForm = initialScreen === 1;

  if (!isOnTemplateSelect && !isOnCreatorForm) {
    // Welcome screen path — button text unchanged
    const createFirstBtn = page.getByRole('button', { name: /build and run a campaign/i });
    // CrossCampaignDashboard path — the "New campaign" button
    const selectorCreateBtn = page.getByRole('button', { name: 'New campaign', exact: true });

    const entryPoint = await raceVisible([
      { locator: createFirstBtn, timeout: 1500 },
      { locator: selectorCreateBtn, timeout: 1500 },
    ]);

    if (entryPoint === 0) {
      await createFirstBtn.click();
    } else if (entryPoint === 1) {
      await selectorCreateBtn.click();
    } else {
      // Already in editing mode — use header to start a new campaign
      await openCampaignDropdown(page);
      await page.getByRole('menuitem', { name: /create new campaign/i }).click();
    }
  }

  // After any of the above paths we land on the template-select step.
  // Skip it by clicking "Start From Scratch" unless we're already on the form.
  if (!isOnCreatorForm) {
    await expect(templateSelectHeading).toBeVisible({ timeout: 5000 });
    // The skip link is a plain <button> with text "Start From Scratch — I'll build my own world"
    // Use the button role scoped to the exact button text to avoid matching the
    // descriptive paragraph that also contains "from scratch".
    await page.getByRole('button', { name: /start from scratch/i }).click();
    await expect(creatorHeading).toBeVisible({ timeout: 5000 });
  }

  // Fill campaign title — the input has no 'for' attribute, match by placeholder
  await page.getByPlaceholder(/the sundered crown/i).fill(title);

  // Setting type (radios ARE wrapped in <label> tags with text)
  if (settingType === 'custom') {
    await page.getByRole('radio', { name: /custom world/i }).check();
    if (setting) {
      await page.locator('textarea').fill(setting);
    }
  } else {
    await page.getByRole('radio', { name: /official setting/i }).check();
  }

  // DM Style card radios (role="radio" with aria-checked)
  const styleLabels: Record<DmStyleOption, RegExp> = {
    guided: /i'm new to dming/i,
    standard: /i keep it simple/i,
    power: /give me everything/i,
  };
  await page.getByRole('radio', { name: styleLabels[dmStyle] }).click();

  // Submit
  await page.getByRole('button', { name: /weave campaign/i }).click();

  const sidebarHeading = page.locator('aside').getByRole('heading', { name: title });
  const skipWizardBtn = page.locator('button[title="Skip wizard"]');

  // Wait for the editing state. Either signal proves the campaign loaded: the
  // sidebar heading, or the FirstCampaignWizard that auto-opens for an empty
  // campaign. The wizard must be raced, not waited out: DialogShell marks the
  // app behind an open dialog `inert` + `aria-hidden` (roadmap X4), and
  // `getByRole` ignores aria-hidden content, so the sidebar heading is not
  // role-visible until the wizard is dismissed.
  await raceVisible([
    { locator: sidebarHeading, timeout: 8000 },
    { locator: skipWizardBtn, timeout: 8000 },
  ]);

  // Dismiss the FirstCampaignWizard if it auto-opened for the empty campaign.
  // It renders as a fixed full-screen overlay with a close button titled "Skip wizard".
  // FirstCampaignWizard auto-opens from a React effect after the campaign
  // transitions to 'editing', so we must genuinely wait for it rather than
  // probe instantly — an instant check can lose that race and leave the
  // overlay covering every later action in the test.
  if (await isVisibleWithin(skipWizardBtn, 2000)) {
    await skipWizardBtn.click();
    // Wait for the overlay to disappear
    await expect(skipWizardBtn).not.toBeVisible({ timeout: 3000 });
  }

  await expect(sidebarHeading).toBeVisible({ timeout: 8000 });
}

// ---------------------------------------------------------------------------
// Navigation helpers
// ---------------------------------------------------------------------------

/**
 * On mobile, the sidebar is a hidden drawer. Open it by clicking the
 * hamburger button in the header (md:hidden class means desktop doesn't show it).
 */
export async function openMobileSidebar(page: Page): Promise<boolean> {
  // The hamburger button sits before the logo in the header — it's md:hidden
  const hamburger = page.locator('header').getByRole('button').first();
  // Only click it if the sidebar is not currently visible in the viewport
  const sidebar = page.locator('aside');
  // Let any in-flight slide transition settle first (CSS transitions are
  // reported by Element.getAnimations()).
  await expect
    .poll(() => sidebar.evaluate(el => el.getAnimations().length), { timeout: 2000 })
    .toBe(0);
  const sidebarBox = await sidebar.boundingBox();
  // On mobile, sidebar is translated -100% left so x is negative
  if (sidebarBox && sidebarBox.x < 0) {
    await hamburger.click();
    // Wait for the slide-in transition to actually finish instead of a fixed
    // sleep: poll the sidebar's bounding box until it has slid on-screen.
    await expect(async () => {
      const box = await sidebar.boundingBox();
      expect(box && box.x >= 0).toBe(true);
    }).toPass({ timeout: 2000 });
    return true;
  }
  return false;
}

/**
 * Click a sidebar navigation button by its visible label text.
 *
 * On mobile, opens the sidebar drawer first (if needed).
 *
 * Common sidebar labels:
 *   "Session Timeline", "Party & Characters", "Combat Tracker",
 *   "Plots & Arcs", "World Graph", "Leads & Lore",
 *   "Adventures", "Setting Overview", "Lorebook",
 *   "NPCs", "Locations", "Factions", "Items"
 */
export async function navigateToView(page: Page, label: string): Promise<void> {
  const openedDrawer = await openMobileSidebar(page);
  const btn = page.locator('aside').getByRole('button', { name: new RegExp(label, 'i') }).first();
  await btn.click();
  if (openedDrawer) await drawerClosed(page);
}

/**
 * Waits for the phone's drawer to slide away after a pick in it. Probed mid-close (x still ≈ 0) it reads as open, so the
 * next `openMobileSidebar` would skip the hamburger and the test would wait forever on a button that slid out of view.
 */
export async function drawerClosed(page: Page): Promise<void> {
  await expect(async () => {
    const box = await page.locator('aside').boundingBox();
    expect(box === null || box.x < 0).toBe(true);
  }).toPass({ timeout: 3000 });
}

/** Wait for the main content area to be rendered. */
export async function waitForDashboard(page: Page): Promise<void> {
  await expect(page.locator('main')).toBeVisible();
}

// ---------------------------------------------------------------------------
// Campaign selector helpers
// ---------------------------------------------------------------------------

/** Opens an entity collection's creation workspace, which starts on the chat draft. */
export async function openEntityCreator(page: Page): Promise<void> {
  await page.locator('main').getByRole('button', { name: /^(?:Create an?|Write a) / }).first().click();
}

/** Opens an entity collection's creation workspace on the quick-generation form. */
export async function openQuickForm(page: Page): Promise<void> {
  await openEntityCreator(page);
  await page.getByRole('button', { name: 'Use quick generation', exact: true }).click();
}

/**
 * Open the campaign dropdown in the header.
 *
 * The trigger is a button inside `header > div > div.relative` that contains
 * the campaign title as text.
 */
async function openCampaignDropdown(page: Page): Promise<void> {
  const dropdownTrigger = page
    .locator('header')
    .locator('button[aria-haspopup="menu"]')
    .first();
  await dropdownTrigger.click();
}

/**
 * Navigate to the campaign selector (CrossCampaignDashboard) via the header
 * campaign dropdown. Phase F replaced CampaignSelector with CrossCampaignDashboard;
 * the heading is now "All Campaigns".
 */
export async function openCampaignSelector(page: Page): Promise<void> {
  await openCampaignDropdown(page);
  // The dropdown items use role="menuitem", not role="button".
  await page.getByRole('menuitem', { name: 'All Campaigns', exact: true }).click();
  await expect(page.getByRole('heading', { name: /all campaigns|your campaigns/i })).toBeVisible({ timeout: 3000 });
}

// ---------------------------------------------------------------------------
// Auto-save helpers
// ---------------------------------------------------------------------------

/**
 * Wait for the campaign auto-save to complete.
 *
 * The save indicator shows "Saved" text in the header — but this element
 * is hidden on small screens (hidden sm:flex). Instead, we wait for the
 * localStorage to be written, which happens within ~2.5s of the last change.
 *
 * Approach: wait until 'realmweaver-campaigns' in localStorage contains the
 * expected campaign title (meaning the debounced save fired).
 */
export async function waitForAutoSave(page: Page, expectedTitle: string): Promise<void> {
  await page.waitForFunction(
    (title: string) => {
      const saved = localStorage.getItem('realmweaver-campaigns');
      if (!saved) return false;
      return saved.includes(title);
    },
    expectedTitle,
    { timeout: 8000, polling: 200 }
  );
}

/**
 * In the SessionRunner on mobile, panels live behind a tab bar
 * (Scenes / Active / Tools — md:hidden, so absent on desktop). Switch to the
 * named tab when the bar is present; a no-op on desktop where all panels are
 * visible side by side.
 */
export async function switchMobileSessionTab(
  page: Page,
  label: 'Scenes' | 'Active' | 'Tools'
): Promise<void> {
  const tab = page.getByRole('button', { name: label, exact: true }).first();
  if (await isVisibleWithin(tab, 1000)) {
    await tab.click();
  }
}

/**
 * Opens a ready-made campaign: writes it to localStorage as the only one and loads the app on it.
 * Missing entity arrays are filled in by the app's own migration.
 */
export async function seedCampaign(page: Page, campaign: { id: string; title: string } & Record<string, unknown>): Promise<void> {
  await gotoFresh(page);
  await page.evaluate((seed) => {
    localStorage.setItem('realmweaver-campaigns', JSON.stringify([seed]));
    localStorage.setItem('realmweaver-active-campaign-id', seed.id);
  }, campaign);
  await page.reload();
  await expect(page.locator('aside').getByRole('heading', { name: campaign.title })).toBeAttached({ timeout: 10000 });
}

/** The campaigns as saved in localStorage. */
export async function savedCampaigns(page: Page): Promise<Array<Record<string, any>>> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('realmweaver-campaigns') ?? '[]'));
}

// ---------------------------------------------------------------------------
// A campaign with records in it
// ---------------------------------------------------------------------------

/** Loads the invented Saltmere campaign and opens it at `path` ('tonight', 'npcs/npc-ilsa', ...). */
export async function openSaltmere(page: Page, path = 'tonight'): Promise<typeof saltmere> {
  await gotoFresh(page);
  await page.evaluate((campaign) => {
    localStorage.setItem('realmweaver-campaigns', JSON.stringify([campaign]));
    localStorage.setItem('realmweaver-active-campaign-id', campaign.id);
  }, saltmere);
  await page.goto(`/doc/${saltmere.id}/${path}`);
  await expect(page.locator('[data-workspace-main], [data-record-page]').first()).toBeVisible({ timeout: 15000 });
  return saltmere;
}

/** Moves to another address in the open campaign as the browser's Back does: the page stays loaded. */
export async function visit(page: Page, path: string): Promise<void> {
  const to = `/doc/${saltmere.id}/${path}`;
  await page.evaluate((url) => {
    history.pushState(null, '', url);
    dispatchEvent(new PopStateEvent('popstate'));
  }, to);
  await expect(page.locator('main').first()).toBeVisible();
  await expect(page.getByText(/^(Opening|Loading)\b.*…$/)).toHaveCount(0);
  expect(new URL(page.url()).pathname, 'the address holds, so this screen is the one shown').toBe(to);
}

/** A line of a person's or a place's illustrated page, by the name its "Change: <name>" button carries. */
export const recordLine = (root: Locator, label: string) => root.locator(`[data-record-line="${label}"]`);

/** Opens a line the way the project's reader does, and answers its box on the page. */
export async function openRecordLine(root: Locator, label: string, touch: boolean): Promise<Locator> {
  const box = recordLine(root, label);
  if ((await box.getAttribute('data-open')) === 'true') return box;
  if ((await box.getAttribute('data-empty')) === 'true') {
    await box.getByRole('button').click();
  } else if (touch) {
    // A tap frames the line and shows its Change button; a line already framed is not tapped
    // again (two quick taps are a double tap, which opens the line by itself where the browser
    // reports one).
    const change = box.getByRole('button', { name: `Change: ${label}` });
    if ((await change.textContent()) !== 'Change') await box.locator('p, h1, h2, blockquote').first().tap();
    if ((await box.getAttribute('data-open')) !== 'true') await change.tap();
  } else {
    await box.locator('p, h1, h2, blockquote').first().dblclick();
  }
  await expect(box).toHaveAttribute('data-open', 'true');
  return box;
}

/** Reach the name in the desktop form or open the corresponding line on a touch page. */
export async function openRecordName(main: Locator, touch: boolean): Promise<Locator> {
  if (!touch) return main.locator('input[name="name"]');
  const line = await openRecordLine(main, 'Name', true);
  return line.getByRole('textbox', { name: 'Name', exact: true });
}

// ---------------------------------------------------------------------------
// Header tools
// ---------------------------------------------------------------------------

/**
 * Presses a header tool by its accessible name. Below 640px it is in a menu: "More workspace options", or the campaign
 * menu for the Evocation Wizard and World Simulation (`inCampaignMenu`, the item's own name there).
 */
export async function clickHeaderTool(page: Page, name: RegExp, inCampaignMenu?: string): Promise<void> {
  const header = page.locator('header');
  if ((page.viewportSize()?.width ?? Infinity) >= 640) {
    await header.getByRole('button', { name }).click();
  } else if (inCampaignMenu) {
    await openCampaignDropdown(page);
    await page.getByRole('menuitem', { name: inCampaignMenu }).click();
  } else {
    await header.getByRole('button', { name: 'More workspace options' }).click();
    await page.getByRole('menuitem', { name }).click();
  }
}
