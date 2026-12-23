/**
 * The ties a record's own page shows from what the campaign stores: the notes the GM mentioned a record in, the leads tied to a
 * scene, and the places factions are based at.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import type { Campaign } from '../../types';
import { computeBacklinks, MENTIONED_IN } from '../../utils/backlinkUtils';
import { leadsForScene, scenesHoldingLead } from '../../utils/leadTies';

type Tie = [from: string, to: string];
const CASES = JSON.parse(
  readFileSync(fileURLToPath(new URL('../fixtures/named-ties-cases.json', import.meta.url)), 'utf8'),
) as { world: Campaign; mentionedInNotes: Tie[]; leadsTiedToScenes: Tie[]; seats: Tie[] };
const { world } = CASES;

const TARGETS = [...world.npcs.map(({ id }) => ['npc', id]), ...world.locations.map(({ id }) => ['location', id]), ...world.factions.map(({ id }) => ['faction', id])];

/** Every stored tie of one label, from a kind of record to the records it is shown on. */
const shown = (group: string, label: string): Tie[] =>
  TARGETS.flatMap(([type, id]) => (computeBacklinks(id, type, world)[group] ?? [])
    .filter((entry) => entry.relationshipLabel === label)
    .map((entry): Tie => [entry.id, id]));

it('finds the notes a record is mentioned in, and none where its name was only typed', () => {
  expect(shown('note', MENTIONED_IN).sort()).toEqual(CASES.mentionedInNotes);
});

it('finds the leads tied to a scene, from the scene and from the lead, apart from those of its people', () => {
  const scenes = world.adventures.flatMap(({ scenes: held }) => held);
  const fromScenes = scenes.flatMap((scene) => leadsForScene(world, scene).filter(({ tied }) => tied).map(({ id }): Tie => [scene.id, id]));
  const fromLeads = world.secrets!.flatMap(({ id }) => scenesHoldingLead(world, id).map((scene): Tie => [scene.id, id]));
  expect(fromScenes).toEqual(CASES.leadsTiedToScenes);
  expect(fromLeads).toEqual(CASES.leadsTiedToScenes);
});

it('finds the faction based at a place', () => {
  expect(shown('faction', 'Headquarters of')).toEqual(CASES.seats);
});
