/** Running a night from the live scene: what is on screen, what stays put, and what Undo brings back. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Adventure, Location, NPC, SessionLog } from '../types';
import saltmere from './fixtures/saltmere.json' with { type: 'json' };
import { enableMockMode, openMobileSidebar, savedCampaigns, seedCampaign } from './helpers';

type SeededCampaign = Record<string, unknown> & { id: string; title: string };
const saltmereCopy = () => structuredClone(saltmere) as unknown as SeededCampaign;

/** Opens the fixture campaign's planned session live in Mock Mode, on its first scene unless `change` says otherwise. */
async function openLiveScene(page: Page, change: (session: SessionLog, campaign: SeededCampaign) => void = () => {}): Promise<{ runner: Locator }> {
  const campaign = saltmereCopy();
  const session = (campaign.sessionLogs as SessionLog[]).find(log => log.status === 'planned');
  if (!session) throw new Error('The fixture needs a planned session to run');
  Object.assign(session, { title: 'Friday at the lighthouse', status: 'active', startedAt: new Date().toISOString() });
  campaign.activeSessionId = session.id;
  campaign.activeSceneId = session.plannedSceneIds[0];
  change(session, campaign);
  await seedCampaign(page, campaign);
  await enableMockMode(page);
  await openMobileSidebar(page);
  await page.locator('aside').getByRole('button', { name: /Session live.*Friday at the lighthouse/i }).click();
  const runner = page.getByRole('region', { name: 'Live session workspace' });
  await expect(runner).toBeVisible({ timeout: 45_000 });
  return { runner };
}

const topOf = async (part: Locator) => (await part.boundingBox())?.y ?? Number.POSITIVE_INFINITY;

// A GM opening the night on a laptop or a phone: the words to read aloud are on screen before any scrolling.
test('with a scene open, its read-aloud text is on screen above the running log', async ({ page }) => {
  test.setTimeout(90_000);
  const { runner } = await openLiveScene(page, session => {
    session.prepNotes = '=== STRONG START ===\nThe bell rings with nobody at the rope.\n=== END STRONG START ===';
  });
  const aloud = runner.getByRole('heading', { name: 'Read Aloud', exact: true });
  const log = runner.getByRole('heading', { name: 'Running Log', exact: true });
  for (const [name, size] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(size);
    await expect(aloud).toBeVisible();
    await expect.poll(async () => await topOf(aloud) < await topOf(log)).toBe(true);
    await page.screenshot({ path: `e2e/screenshots/runner-reading-order-${name}.png` });
  }
});

// A GM runs the table from a phone turned on its side: the scene keeps the screen, and the log opens when it is wanted.
test('on a phone held sideways the scene has room for its prepared fight, and the log is one tap away', async ({ page }) => {
  test.setTimeout(90_000);
  const { runner } = await openLiveScene(page, (session, campaign) => {
    session.structuredNotes = [...Array.from({ length: 12 }, (_, i) => `Something happened, ${i}`), 'They took the back stairs.'].map((content, i) => (
      { id: `n${i}`, timestamp: new Date().toISOString(), content, taggedEntityIds: [], type: 'manual' as const }
    ));
    const scene = (campaign.adventures as Adventure[]).flatMap(adventure => adventure.scenes).find(one => one.id === campaign.activeSceneId)!;
    scene.encounter = { format: 'rw.encounter-plan/1', title: 'The lamp goes out', groups: [{ template: 'Dock Guard', count: 2, side: 'enemies' }] };
  });
  const start = runner.getByRole('button', { name: 'Start this fight', exact: true });
  const logLine = runner.getByText('They took the back stairs.', { exact: true });
  const composer = runner.getByLabel('Session note input', { exact: true });
  const openLog = runner.getByRole('button', { name: 'Add session note', exact: true });

  const upright = async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(runner.getByRole('heading', { name: 'Running Log', exact: true })).toBeInViewport({ ratio: 1 });
    await expect(composer).toBeInViewport({ ratio: 1 });
    await expect(openLog).toBeHidden();
  };

  await upright();
  await page.setViewportSize({ width: 844, height: 390 });
  await start.scrollIntoViewIfNeeded();
  await expect(start).toBeInViewport({ ratio: 1 });
  await expect(openLog).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: 'e2e/screenshots/runner-phone-sideways.png' });

  await openLog.click();
  await expect(composer).toBeFocused();
  await expect(composer).toBeInViewport({ ratio: 1 });
  await expect(logLine).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: 'e2e/screenshots/runner-phone-sideways-log.png' });
  await composer.fill('The lamp is out.');
  await composer.press('Enter');
  await expect(openLog).toBeFocused();
  await expect(start).toBeInViewport({ ratio: 1 });

  await expect(runner.getByText('The lamp is out.', { exact: true })).toHaveCount(1);
  await upright();
});

// A GM asks for a twist mid-scene: it starts on screen, under the button, and Use It is a short scroll away.
test('GM Intrusion answers under its button, starting on screen', async ({ page }) => {
  test.setTimeout(90_000);
  const { runner } = await openLiveScene(page);
  for (const [name, size] of [['tablet', { width: 1180, height: 820 }], ['phone', { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(size);
    await runner.getByRole('button', { name: 'Tools', exact: true }).click();
    await runner.getByRole('button', { name: 'GM Intrusion', exact: true }).click();
    const useIt = runner.getByRole('button', { name: /^Use it/ });
    await expect(useIt).toBeEnabled({ timeout: 15_000 });
    await expect(runner.getByRole('heading', { name: 'GM Intrusion', exact: true })).toBeInViewport({ ratio: 1 });
    await useIt.scrollIntoViewIfNeeded();
    await expect(useIt).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `e2e/screenshots/runner-twist-${name}.png` });
  }
});

// A GM reaches for Combat Tracker as a twist lands: every tool is where it was, from the press until the card is closed.
for (const [name, size] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
  test.describe(name, () => {
    test.use(name === 'desktop' ? { isMobile: false, hasTouch: false } : {});
    test(`no tool moves while a twist is asked for, answered and closed`, async ({ page }) => {
      test.setTimeout(90_000);
      const { runner } = await openLiveScene(page);
      await page.setViewportSize(size);
      if (name === 'phone') await runner.getByRole('button', { name: 'Tools', exact: true }).click();
      // The last of its name: on a desktop the header has a DM Coach too.
      const tool = (label: string) => runner.getByRole('button', { name: label, exact: true }).last();
      const tools = [
        'DM Coach', 'Combat Tracker', 'Dice Roller', 'Quick Tables', 'Quick NPC', 'Extras', 'Leads & Lore',
        'Complicate This', 'GM Intrusion',
      ];
      const places = async () => {
        const tops: Record<string, number> = {};
        for (const label of tools) tops[label] = Math.round((await tool(label).boundingBox())?.y ?? Number.NaN);
        return tops;
      };
      for (const label of tools) await expect(tool(label)).toBeVisible();
      const before = await places();
      // On screen already, so a press scrolls nothing.
      for (const label of tools) await expect(tool(label)).toBeInViewport({ ratio: 1 });

      for (const [label, card] of [['Complicate This', 'complication'], ['GM Intrusion', 'intrusion']]) {
        await tool(label).click();
        await expect(runner.getByRole('group', { name: label, exact: true })).toBeVisible();
        expect.soft(await places(), `waiting for ${label}`).toEqual(before);
        // The newest answer starts right under the two buttons, on screen without a scroll.
        await expect(tool(`Close this ${card}`)).toBeInViewport({ timeout: 15_000 });
        expect.soft(await places(), `${label} has answered`).toEqual(before);
        await page.screenshot({ path: `e2e/screenshots/runner-twist-tools-${card}-${name}.png` });
      }
      // The newest is on top; the other takes its place.
      for (const [label, card] of [['GM Intrusion', 'intrusion'], ['Complicate This', 'complication']]) {
        // A desktop's column is short: the scroll to reach Close is the GM's own.
        await tool(`Close this ${card}`).scrollIntoViewIfNeeded();
        const reached = await places();
        await tool(`Close this ${card}`).click();
        await expect(tool(`Use it — this ${card}`)).toHaveCount(0);
        await expect(tool(label)).toBeFocused();
        expect.soft(await places(), `the ${card} is closed`).toEqual(reached);
      }
    });
  });
}

// A GM taps a name twice by habit, on a phone or a laptop: the next name slides under the finger and must not walk in.
test.describe('whoever the scene was written with', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('a double tap brings on one person, and two taps bring on two', async ({ page }) => {
    test.setTimeout(90_000);
    const { runner } = await openLiveScene(page, (session, campaign) => {
      const npcs = campaign.npcs as NPC[];
      const crowd = [1, 2, 3, 4, 5, 6, 7].map(i => ({ ...npcs[0], id: `lamp-${i}`, name: `Lamplighter ${i}` }));
      npcs.push(...crowd);
      const scene = (campaign.adventures as Adventure[]).flatMap(adventure => adventure.scenes).find(one => one.id === campaign.activeSceneId)!;
      scene.npcIds = crowd.map(npc => npc.id);
      session.plannedNpcIds = [];
    });
    const offer = (i: number) => runner.getByRole('button', { name: `+ Lamplighter ${i}`, exact: true });
    const onStage = runner.getByRole('button', { name: /^Take Lamplighter \d off stage$/ });
    const middleOf = async (part: Locator) => {
      const box = (await part.boundingBox())!;
      return [box.x + box.width / 2, box.y + box.height / 2] as const;
    };
    await offer(1).scrollIntoViewIfNeeded();

    const first = await middleOf(offer(1));
    await page.touchscreen.tap(...first);
    await page.touchscreen.tap(...first);
    await expect(offer(1)).toBeHidden();
    await expect(onStage).toHaveCount(1);

    await offer(2).dblclick();
    await expect(offer(2)).toBeHidden();
    await expect(onStage).toHaveCount(2);

    // Two people in different places, as fast as fingers go: the later name first, so the other stays put.
    await offer(4).tap();
    await offer(3).tap();
    await expect(onStage).toHaveCount(4);

    // The same spot again, once the GM has read who slid into it: no longer a double tap.
    const spot = await middleOf(offer(5));
    await page.waitForTimeout(600);
    await page.touchscreen.tap(...spot);
    await expect(onStage).toHaveCount(5);
    await page.waitForTimeout(600);
    await page.touchscreen.tap(...await middleOf(offer(6)));
    await expect(onStage).toHaveCount(6);

    await offer(7).press('Enter');
    await expect(onStage).toHaveCount(7);
    await expect(runner.getByRole('button', { name: 'Add someone', exact: true })).toBeFocused();
  });
});

// A GM invents a ferrymaster and a ferry mid-sentence: both are in the campaign, with nothing made up for them.
test('someone new and an improvised place are saved from the Stage by name alone', async ({ page }) => {
  test.setTimeout(90_000);
  const { runner } = await openLiveScene(page, (session, campaign) => {
    delete campaign.activeSceneId;
    session.stage = { npcIds: [], place: 'a rope ferry', focus: 'The party offers to buy the debt' };
  });
  await runner.getByRole('button', { name: 'Add someone', exact: true }).click();
  const search = runner.getByLabel('Search NPCs', { exact: true });
  await search.fill('Marta Reed');
  await search.press('Enter');
  await expect(runner.getByRole('button', { name: 'Take Marta Reed off stage' })).toBeVisible();
  await expect(search).toBeFocused();
  await search.fill('marta reed');
  await expect(runner.getByRole('status').filter({ hasText: 'Marta Reed' })).toBeVisible();
  await runner.getByRole('button', { name: /Save as a location/ }).click();
  await expect(runner.getByLabel("What's happening right now")).toHaveValue('The party offers to buy the debt');

  await expect.poll(async () => {
    const [campaign] = await savedCampaigns(page);
    const person = campaign.npcs.find((npc: NPC) => npc.name === 'Marta Reed');
    const place = campaign.locations.find((location: Location) => location.name === 'a rope ferry');
    const stage = campaign.sessionLogs.find((log: SessionLog) => log.id === campaign.activeSessionId)?.stage;
    if (!person || !place || !stage) return null;
    return { person: person.description, place: place.description, onStage: stage.npcIds.includes(person.id), there: stage.locationId === place.id };
  }, { timeout: 20_000 }).toEqual({ person: '', place: '', onStage: true, there: true });
});

const dockGuard = {
  id: 'npc-dock-guard', name: 'Dock Guard', kind: 'creature', role: 'Hired muscle',
  statBlock: {
    format: 'rw.stat-block-5e/1', name: 'Dock Guard', cr: '1/2', ac: { value: 15 }, hp: { average: 19 }, speed: { walk: 30 },
    actions: [{ name: 'Boat hook', text: 'Melee attack: +4 to hit, reach 10 ft. Hit: 7 piercing damage.' }],
  },
};
const cellarFight = {
  format: 'rw.encounter-plan/1', title: 'The lamp goes out', stakes: 'The ledger burns if the guards reach the stove.',
  groups: [{ template: 'Dock Guard', count: 5, side: 'enemies' }, { template: 'Vesk', side: 'enemies' }],
  phases: [{ id: 'bell', title: 'The bell', trigger: 'when the lamp breaks', cue: 'A bell rings under the floor.' }],
};

/** The play world with its cellar scene live and a fight prepared in it. */
function nightWithAFight(): SeededCampaign {
  const campaign = saltmereCopy();
  const scenes = (campaign.adventures as Adventure[]).flatMap(adventure => adventure.scenes);
  Object.assign(scenes.find(scene => scene.id === 'scene-cellar')!, { encounter: cellarFight });
  (campaign.npcs as unknown[]).push(dockGuard);
  const session = (campaign.sessionLogs as SessionLog[]).find(log => log.status === 'planned')!;
  Object.assign(session, { title: 'Friday in the cellar', status: 'active', startedAt: new Date().toISOString(), plannedSceneIds: ['scene-cellar'] });
  return { ...campaign, activeSessionId: session.id, activeSceneId: 'scene-cellar' };
}

// A GM on a phone brings in the fight they prepared, always sees whose turn it is, and takes a mistaken End Combat back.
test('a prepared fight: started from the live scene, followed turn by turn on a phone, ended and taken back', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await seedCampaign(page, nightWithAFight());
  await openMobileSidebar(page);
  await page.locator('aside').getByRole('button', { name: /Session live.*Friday in the cellar/i }).click();

  const prepared = page.getByRole('region', { name: 'Prepared fight', exact: true });
  await expect(prepared).toContainText('5 x Dock Guard, Vesk', { timeout: 45_000 });
  await prepared.getByRole('button', { name: 'Start this fight', exact: true }).click();

  const drawer = page.getByRole('dialog', { name: /combat tracker/i });
  const rows = drawer.getByRole('region', { name: 'Initiative order', exact: true }).getByRole('listitem');
  const current = drawer.locator('[aria-current="step"]');
  const turnBar = drawer.getByRole('button', { name: /next turn/i });
  await expect(drawer.getByLabel(/^Initiative for /)).toHaveCount(8);
  for (const name of ['Dock Guard 2', 'Dock Guard 5', 'Vesk']) {
    while (await current.getByLabel('Combatant name').inputValue() !== name) await turnBar.click();
    await expect.poll(async () => {
      const [row, bar, sheet] = await Promise.all([current.boundingBox(), turnBar.boundingBox(), drawer.boundingBox()]);
      return !!row && !!bar && !!sheet && row.y >= sheet.y && row.y < bar.y - 120;
    }, { message: `${name} is in view on their turn` }).toBe(true);
    await expect(current.getByLabel(`Notes for ${name}`)).toBeVisible();
  }
  await expect(rows.first().getByRole('button', { name: /^More about / })).toBeAttached();

  await drawer.getByRole('button', { name: 'End Combat', exact: true }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByText(/^How the fight stood/)).toBeAttached();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(current.getByLabel('Combatant name')).toHaveValue('Vesk');
  await expect(current).toBeInViewport({ ratio: 0.5 });
  await page.keyboard.press('Escape');
  await expect(page.getByText(/^How the fight stood/)).toHaveCount(0);
  await expect(prepared.getByRole('button', { name: 'Open the fight', exact: true })).toBeVisible();
});

const overlaps = async (one: Locator, other: Locator): Promise<boolean> => {
  const [a, b] = await Promise.all([one.boundingBox(), other.boundingBox()]);
  if (!a || !b) throw new Error('Both must be on screen');
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
};

// A GM ends a fight and starts writing down what happened while Undo is still offered.
test("Undo after End Combat leaves the log's mic and Add free at desktop widths", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const campaign = saltmereCopy();
  const session = (campaign.sessionLogs as SessionLog[]).find(log => log.status === 'planned')!;
  Object.assign(session, { title: 'Friday at the lighthouse', status: 'active', startedAt: new Date().toISOString() });
  const thug = { id: 'thug', name: 'Wharf Thug', type: 'monster', hp: 12, maxHp: 12, initiative: 8, conditions: [], notes: '' };
  await seedCampaign(page, {
    ...campaign, activeSessionId: session.id, activeSceneId: session.plannedSceneIds[0],
    activeEncounter: { id: 'wharf', sessionId: session.id, round: 1, turnIndex: 0, combatants: [thug] },
  });
  await openMobileSidebar(page);
  await page.locator('aside').getByRole('button', { name: /Session live.*Friday at the lighthouse/i }).click();
  const runner = page.getByRole('region', { name: 'Live session workspace' });
  await expect(runner).toBeVisible({ timeout: 45_000 });

  const message = page.getByRole('alert').filter({ hasText: 'Combat ended' });
  for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(size);
    await runner.getByRole('button', { name: 'Combat Tracker', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: /combat tracker/i });
    await drawer.getByRole('button', { name: 'End Combat', exact: true }).click();
    await expect(drawer).toHaveCount(0);
    await expect(message).toBeVisible();
    // The message slides in: measure it where it comes to rest.
    await message.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
    await page.screenshot({ path: `e2e/screenshots/undo-clear-of-log-${size.width}.png` });
    for (const control of [
      runner.getByRole('button', { name: 'Start voice capture', exact: true }),
      runner.getByRole('button', { name: 'Add', exact: true }).last(),
      runner.getByLabel('Session note input'),
    ]) expect(await overlaps(message, control)).toBe(false);
    await message.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(drawer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
  }
});
