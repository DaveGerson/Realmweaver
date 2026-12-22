import { describe, it, expect } from 'vitest';
import { autoLinkScenes, linkFactionMentions } from '../../../services/linking/autoLinker';

describe('autoLinkScenes', () => {
  const npcs = [
    { id: 'npc1', name: 'Kalli Alran' },
    { id: 'npc2', name: 'Brackle' },
  ];
  const locations = [
    { id: 'loc1', name: 'Salvation' },
    { id: 'loc2', name: 'The Mournland' },
  ];

  it('populates empty npcIds from scene text', () => {
    const scene = { id: 's1', title: 'Test', npcIds: [] as string[], locationId: undefined as string | undefined, readAloudText: 'Kalli Alran greets the party at Salvation.', gmNotes: 'Brackle is hiding nearby.' };
    autoLinkScenes([scene], npcs, locations);
    expect(scene.npcIds).toContain('npc1');
    expect(scene.npcIds).toContain('npc2');
  });

  it('does not overwrite existing npcIds', () => {
    const scene = { id: 's1', title: 'Test', npcIds: ['npc1'], locationId: undefined as string | undefined, readAloudText: 'Kalli Alran and Brackle are here.', gmNotes: '' };
    autoLinkScenes([scene], npcs, locations);
    expect(scene.npcIds).toContain('npc1');
    expect(scene.npcIds).toContain('npc2');
  });

  it('sets empty locationId from scene text', () => {
    const scene = { id: 's1', title: 'Test', npcIds: [] as string[], locationId: undefined as string | undefined, readAloudText: 'The party enters Salvation.', gmNotes: '' };
    autoLinkScenes([scene], npcs, locations);
    expect(scene.locationId).toBe('loc1');
  });

  it('does not overwrite existing locationId', () => {
    const scene = { id: 's1', title: 'Test', npcIds: [] as string[], locationId: 'loc2', readAloudText: 'The party is in Salvation.', gmNotes: '' };
    autoLinkScenes([scene], npcs, locations);
    expect(scene.locationId).toBe('loc2');
  });
});

describe('linkFactionMentions', () => {
  const factions = [{ id: 'f1', name: 'Emerald Claw', aliases: ['The Claw'] }, { id: 'f2', name: 'Dark Lanterns' }];

  it('records every named faction as a mention and never as a membership', () => {
    const npc = { id: 'npc1', name: 'Hunter', factionId: undefined as string | undefined, description: 'Hunts the Emerald Claw for the Dark Lanterns.', backstory: '', mentionedEntityIds: ['loc1'] };
    expect(linkFactionMentions([npc], factions)).toEqual({ npcsUpdated: 1 });
    expect(npc.mentionedEntityIds).toEqual(['loc1', 'f1', 'f2']);
    expect(npc.factionId).toBeUndefined();
  });

  it('leaves out the faction the NPC already belongs to', () => {
    const npc = { id: 'npc1', name: 'Agent', factionId: 'f1', description: 'An operative of the Emerald Claw.', backstory: '', mentionedEntityIds: undefined as string[] | undefined };
    expect(linkFactionMentions([npc], factions)).toEqual({ npcsUpdated: 0 });
    expect(npc.mentionedEntityIds).toBeUndefined();
  });
});
