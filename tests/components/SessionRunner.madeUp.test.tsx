// @vitest-environment jsdom
/**
 * SPEC: someone made up in the middle of a scene of a prepared session, on the real store.
 *
 * 1. They are in the scene at once, and still there when the party leaves it and comes back the same night. Someone the
 *    party has not met is not shown on stage until the GM adds them; "Add someone" offers them first.
 * 2. They can be taken off stage like anyone the GM added: with or without a list of people for the night, and after
 *    the scene was set aside, left or entered again. They leave the scene they were made in with it.
 * 3. A session prepared without a list of people gains none.
 * 4. A log line made canon says the party met them only when the GM ticks it.
 * 5. Someone whose log lines the GM deleted can still be taken off stage.
 * 6. Folding Quick NPC loses nothing, and saving leaves it empty.
 * 7. A Quick NPC saved, or an extra promoted, with a scene open joins the scene, and nothing says the party met them.
 *    With no scene open they go on the Stage.
 * 8. A deleted beat can be brought back to its place with Undo.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { campaignService } from '@/services/campaignService';
import { addNpc, liveLog, night, showRunner, startNight } from '@/tests/helpers/fightNight';
import { TEST_TIMEOUT } from '@/tests/helpers/waits';
import { createDefaultScene, createDefaultSession } from '@/utils/entityUtils';
import { sessionsNaming } from '@/components/common/textMentions';
import { getSessionAppearanceIds } from '@/utils/storyDerivations';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
vi.mock(import('@/services/campaignService'), async importOriginal => {
  const mod = await importOriginal();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});

afterEach(cleanup);

const stagePanel = () => within(screen.getByRole('region', { name: 'On stage' }));
/** Who the scene has and does not show, each offered with one tap. */
const offered = () => stagePanel().queryByRole('group', { name: 'Also in this scene as written' })?.textContent ?? '';
/** What the Stage says is there, without whom it only offers. */
const stage = () => screen.getByRole('region', { name: 'On stage' }).textContent!.replace(offered() || '\0', '');
const takeOff = (name: string) => fireEvent.click(stagePanel().getByRole('button', { name: `Take ${name} off stage` }));
/** Everyone written into the scene, by name. */
const castOf = (sceneId: string) => night().adventures.flatMap(adventure => adventure.scenes)
  .find(scene => scene.id === sceneId)!.npcIds.map(id => night().npcs.find(npc => npc.id === id)!.name);

/** A live scene with Old Pell in it, who is all of tonight's list unless there is none, and a second scene to step out to. */
function openNight({ listed = true } = {}) {
  const { sessionId, sceneId } = startNight({ encounter: null });
  const pell = addNpc('Old Pell');
  campaignService.updateScene(night().adventures[0].id, sceneId, { npcIds: [pell] });
  const alleyId = campaignService.createFullAdventure({
    title: 'Back streets', hook: '', theme: '', level: 3, scenes: [{ ...createDefaultScene(), title: 'The alley' }],
  })!;
  const nextId = night().adventures.find(one => one.id === alleyId)!.scenes[0].id;
  if (listed) campaignService.updateSessionLog(sessionId, { plannedSceneIds: [sceneId, nextId], plannedNpcIds: [pell] });
  showRunner(sessionId);
  const outAndBack = () => act(() => { campaignService.enterScene(nextId); campaignService.enterScene(sceneId); });
  return { sessionId, sceneId, nextId, outAndBack };
}

/** The ways a GM makes someone up mid-scene. Each gives the new person's name. */
const WAYS = {
  'a name typed in Add someone': async () => {
    const opener = screen.getByRole('button', { name: /add someone/i });
    fireEvent.click(opener);
    const search = screen.getByLabelText('Search NPCs');
    fireEvent.change(search, { target: { value: 'Ketta Low' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    fireEvent.click(opener); // closed: its list names people who are not on stage
    return 'Ketta Low';
  },
  'a Quick NPC': async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Quick NPC' }));
    fireEvent.change(screen.getByLabelText('Who do you need?'), { target: { value: 'a ferry pilot' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    return night().npcs.at(-1)!.name;
  },
  'a line made canon': async () => {
    act(() => { campaignService.addSessionRunnerNote('Marta, the barkeep, waters the ale.', [], 'manual'); });
    fireEvent.click(screen.getByRole('button', { name: 'Make this canon' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    return 'Marta';
  },
  'an extra promoted in Quick Tools': async () => {
    fireEvent.click(screen.getByRole('button', { name: /^extras$/i }));
    fireEvent.click(screen.getByRole('button', { name: /generate extras/i }));
    fireEvent.click((await screen.findAllByRole('button', { name: /promote to npc/i }))[0]);
    return night().npcs.at(-1)!.name;
  },
};

/** "Add someone", open while `look` reads it. Closed again: its list names people who are not on stage. */
function inPicker<T>(look: () => T): T {
  const opener = screen.getByRole('button', { name: /add someone/i });
  fireEvent.click(opener);
  const seen = look();
  fireEvent.click(opener);
  return seen;
}
/** The names offered ahead of everyone else, as people of the scene who are not shown. */
const offeredFirst = () => inPicker(() => {
  const list = screen.queryByRole('list', { name: 'Also in this scene as written' });
  return list ? within(list).getAllByRole('button').map(row => row.textContent) : [];
});
const putOnStage = (name: string) => inPicker(() => {
  fireEvent.click(stagePanel().getAllByRole('button').find(row => row.textContent!.startsWith(name) && row.closest('ul'))!);
});

/** Everywhere the page says whom the party met, from the saved record. */
const saysMet = (sessionId: string, npc: { id: string; name: string }) => ({
  appeared: getSessionAppearanceIds(night(), liveLog(sessionId)).has(npc.id),
  card: sessionsNaming(night(), npc.id, 'npc').map(entry => entry.relationshipLabel),
});
const UNMET = { appeared: false, card: ['Mentioned in'] };

/** Where the party goes between someone being made up and being taken off stage, and how it comes back. */
const MEANWHILE = {
  'after the scene was set aside': (sceneId: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'Set Aside' }));
    return () => act(() => campaignService.enterScene(sceneId));
  },
  'after the party left and came back': (sceneId: string, nextId: string) => {
    const outAndBack = () => act(() => { campaignService.enterScene(nextId); campaignService.enterScene(sceneId); });
    outAndBack();
    return outAndBack;
  },
};

describe.each(Object.entries(WAYS))('Someone made up in a prepared scene, once on stage: %s', (_way, make) => {
  /** Makes them up. The GM puts on stage anyone the party has not met. */
  const makeUp = async () => {
    const name = await make();
    if (!stage().includes(name)) putOnStage(name);
    return name;
  };

  describe.each([['with a list of people', true], ['without one', false]])('%s', (_listed, listed) => {
    it.each(Object.entries(MEANWHILE))('can be taken off stage %s, and is gone from the scene', async (_when, meanwhile) => {
      const { sceneId, nextId } = openNight({ listed });
      const name = await makeUp();
      const comeBack = meanwhile(sceneId, nextId);
      takeOff(name);
      expect(stage()).not.toContain(name);
      comeBack();
      expect(stage()).not.toContain(name);
      expect(castOf(sceneId)).toEqual(['Old Pell']);
    });
  });

  it('is still there when the party comes back to it', async () => {
    const { outAndBack } = openNight();
    const name = await makeUp();
    expect(stage()).toContain(name);
    outAndBack();
    expect(stage()).toContain(name);
    expect(stage()).toContain('Old Pell');
  });

  it('leaves when the GM takes them off stage, and stays away', async () => {
    const { outAndBack } = openNight();
    const name = await makeUp();
    fireEvent.click(within(screen.getByRole('region', { name: 'On stage' })).getByRole('button', { name: `Take ${name} off stage` }));
    expect(stage()).not.toContain(name);
    outAndBack();
    expect(stage()).not.toContain(name);
  });

  it('leaves a session without a list of people the same way', async () => {
    const { outAndBack } = openNight({ listed: false });
    const name = await makeUp();
    fireEvent.click(within(screen.getByRole('region', { name: 'On stage' })).getByRole('button', { name: `Take ${name} off stage` }));
    expect(stage()).not.toContain(name);
    outAndBack();
    expect(stage()).not.toContain(name);
    expect(stage()).toContain('Old Pell');
  });

  it('is said once in the log, on a line tied to them', async () => {
    const { sessionId } = openNight();
    const name = await makeUp();
    const made = night().npcs.find(npc => npc.name === name)!;
    const lines = liveLog(sessionId).structuredNotes.filter(note => note.type === 'npc-created');
    expect(lines.map(line => line.taggedEntityIds)).toEqual([[made.id]]);
  });

  it('gives a session without a list of people none', async () => {
    const { sessionId, outAndBack } = openNight({ listed: false });
    const name = await makeUp();
    outAndBack();
    expect(stage()).toContain(name);
    expect(liveLog(sessionId).plannedNpcIds).toBeUndefined();
  });
});

it('keeps someone expected tonight on the list when they only step off the Stage', () => {
  const { sessionId } = openNight();
  const oona = addNpc('Oona Fell');
  act(() => {
    campaignService.updateSessionLog(sessionId, { plannedNpcIds: [...liveLog(sessionId).plannedNpcIds!, oona] });
    campaignService.addNpcToStage(oona);
  });
  fireEvent.click(screen.getByRole('button', { name: 'Take Oona Fell off stage' }));
  expect(stage()).not.toContain('Oona Fell');
  expect(liveLog(sessionId).plannedNpcIds).toContain(oona);
});

describe('A log line made canon', () => {
  const canon = (line: string, met: boolean) => {
    act(() => { campaignService.addSessionRunnerNote(line, [], 'manual'); });
    fireEvent.click(screen.getByRole('button', { name: 'Make this canon' }));
    const asked = screen.getByRole('checkbox', { name: 'The party met them in this session' }) as HTMLInputElement;
    expect(asked.checked).toBe(false);
    if (met) fireEvent.click(asked);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    return night().npcs.at(-1)!;
  };
  it('puts them in the scene, not on stage, and says nothing of the party meeting them', () => {
    const { sessionId, sceneId, outAndBack } = openNight();
    const aldous = canon('Aldous, secretly pays the thugs.', false);
    expect(castOf(sceneId)).toEqual(['Old Pell', 'Aldous']);
    expect(stage()).toContain('Old Pell');
    expect(stage()).not.toContain('Aldous');
    expect(saysMet(sessionId, aldous)).toEqual(UNMET);
    outAndBack();
    expect(stage()).not.toContain('Aldous');
    expect(offeredFirst()).toEqual(['Aldous']);
    expect(saysMet(sessionId, aldous)).toEqual(UNMET);
  });

  it('puts them on stage once the GM adds them, there and when the party comes back', () => {
    const { sessionId, sceneId, outAndBack } = openNight();
    const aldous = canon('Aldous, secretly pays the thugs.', false);
    putOnStage('Aldous');
    expect(stage()).toContain('Aldous');
    expect(saysMet(sessionId, aldous).appeared).toBe(true);
    outAndBack();
    expect(stage()).toContain('Aldous');
    takeOff('Aldous');
    expect(castOf(sceneId)).toEqual(['Old Pell']);
  });

  it('does not put them in front of the party when the scene is set aside, and offers them again on return', () => {
    const { sessionId, sceneId } = openNight();
    const aldous = canon('Aldous, secretly pays the thugs.', false);
    fireEvent.click(screen.getByRole('button', { name: 'Set Aside' }));
    expect(stage()).toContain('Old Pell');
    expect(stage()).not.toContain('Aldous');
    expect(saysMet(sessionId, aldous)).toEqual(UNMET);
    act(() => campaignService.enterScene(sceneId));
    expect(stage()).not.toContain('Aldous');
    expect(offeredFirst()).toEqual(['Aldous']);
  });

  it('keeps them in a scene put back on the shelf and pulled again', () => {
    const { sessionId, sceneId } = openNight();
    const aldous = canon('Aldous, secretly pays the thugs.', false);
    act(() => {
      campaignService.removePlannedScene(sceneId);
      campaignService.addPlannedScene(sceneId);
      campaignService.enterScene(sceneId);
    });
    expect(castOf(sceneId)).toEqual(['Old Pell', 'Aldous']);
    expect(liveLog(sessionId).plannedNpcIds).toContain(aldous.id);
    expect(offeredFirst()).toEqual(['Aldous']);
  });

  it('shows them as the scene\'s own cast in a later session', () => {
    const { sceneId } = openNight();
    canon('Aldous, secretly pays the thugs.', false);
    cleanup();
    act(() => campaignService.endSession());
    const laterId = campaignService.createSessionLog({ ...createDefaultSession(), title: 'Session 5', plannedSceneIds: [sceneId] })!;
    act(() => { campaignService.goLive(laterId); campaignService.enterScene(sceneId); });
    showRunner(laterId);
    expect(stage()).toContain('Aldous');
  });

  it('puts them on the Stage when the GM says the party met them', () => {
    const { sessionId, sceneId } = openNight();
    const marta = canon('Marta, the barkeep, waters the ale.', true);
    expect(liveLog(sessionId).stage?.npcIds).toEqual([marta.id]);
    expect(castOf(sceneId)).toEqual(['Old Pell', 'Marta']);
    expect(saysMet(sessionId, marta)).toEqual({ appeared: true, card: ['Met in'] });
  });
});

describe.each(['a Quick NPC', 'an extra promoted in Quick Tools'] as const)('Someone saved from Quick Tools: %s', way => {
  it('joins the scene open, and nothing says the party met them', async () => {
    const { sessionId, sceneId } = openNight();
    const name = await WAYS[way]();
    const made = night().npcs.find(npc => npc.name === name)!;
    expect(castOf(sceneId)).toEqual(['Old Pell', name]);
    expect(stage()).not.toContain(name);
    expect(offered()).toContain(`+ ${name}`);
    expect(liveLog(sessionId).stage?.npcIds ?? []).toEqual([]);
    expect(saysMet(sessionId, made)).toEqual(UNMET);
  });

  it('goes on the Stage when no scene is open', async () => {
    const { sessionId } = openNight();
    act(() => campaignService.leaveScene({ complete: false }));
    const name = await WAYS[way]();
    const made = night().npcs.find(npc => npc.name === name)!;
    expect(stage()).toContain(name);
    expect(liveLog(sessionId).stage?.npcIds).toContain(made.id);
    expect(getSessionAppearanceIds(night(), liveLog(sessionId)).has(made.id)).toBe(true);
  });
});

describe('Once the GM deletes the log lines that made them', () => {
  const deleteLine = (sessionId: string, content: string) =>
    act(() => { campaignService.deleteSessionNote(liveLog(sessionId).structuredNotes.find(line => line.content === content)!.id); });

  it('someone made up still leaves the scene without the created line', async () => {
    const { sessionId, sceneId, outAndBack } = openNight({ listed: false });
    const name = await WAYS['a name typed in Add someone']();
    deleteLine(sessionId, `NPC created: ${name}`);
    outAndBack();
    takeOff(name);
    expect(stage()).not.toContain(name);
    expect(castOf(sceneId)).toEqual(['Old Pell']);
    expect(liveLog(sessionId).plannedNpcIds).toBeUndefined();
  });

  it.each([true, false])('without either line they are gone for tonight, with a list of people or without (%s)', async listed => {
    const { sessionId, outAndBack } = openNight({ listed });
    const name = await WAYS['a name typed in Add someone']();
    deleteLine(sessionId, `NPC created: ${name}`);
    deleteLine(sessionId, `${name} enters the scene`);
    takeOff(name);
    expect(stage()).not.toContain(name);
    outAndBack();
    expect(stage()).not.toContain(name);
    expect(stage()).toContain('Old Pell');
  });
});

it('keeps someone the GM picked and then wrote into the scene, though they leave tonight', () => {
  const { sceneId, outAndBack } = openNight({ listed: false });
  const oona = addNpc('Oona Fell');
  act(() => {
    campaignService.addNpcToStage(oona);
    campaignService.updateScene(night().adventures[0].id, sceneId, { npcIds: [...night().adventures[0].scenes[0].npcIds, oona] });
  });
  takeOff('Oona Fell');
  expect(stage()).not.toContain('Oona Fell');
  outAndBack();
  expect(stage()).not.toContain('Oona Fell');
  expect(castOf(sceneId)).toEqual(['Old Pell', 'Oona Fell']);
});

describe('Quick NPC folded away', () => {
  const quickNpc = () => screen.getByRole('button', { name: 'Quick NPC' });
  const prompt = () => screen.getByLabelText('Who do you need?') as HTMLInputElement;

  it('keeps the words typed, the draft and the changes to it, and is empty again once they are saved', async () => {
    openNight();
    fireEvent.click(quickNpc());
    fireEvent.change(prompt(), { target: { value: 'a ferry pilot' } });
    fireEvent.click(quickNpc());
    expect(screen.queryByLabelText('Who do you need?')).toBeNull();
    fireEvent.click(quickNpc());
    expect(prompt().value).toBe('a ferry pilot');
    expect(document.activeElement).toBe(prompt());

    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('NPC name'), { target: { value: 'Tamsin Reed' } });
    fireEvent.click(quickNpc());
    fireEvent.click(quickNpc());
    expect((screen.getByLabelText('NPC name') as HTMLInputElement).value).toBe('Tamsin Reed');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(night().npcs.at(-1)!.name).toBe('Tamsin Reed');
    expect(quickNpc().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(quickNpc());
    expect(prompt().value).toBe('');
  });
});

it('brings a deleted beat back to its place with Undo', () => {
  const { sessionId } = openNight();
  act(() => { for (const beat of ['A bell rings', 'The lamp goes out', 'Rain']) campaignService.addBeat(beat); });
  const before = liveLog(sessionId).beats;
  fireEvent.click(screen.getByRole('button', { name: 'Delete beat: The lamp goes out' }));
  expect(liveLog(sessionId).beats).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(liveLog(sessionId).beats).toEqual(before);
});
