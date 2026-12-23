/** Small records for a test, each with every field its type needs. */
import type { Adventure, Article, Campaign, Faction, Location, NPC, Scene, SessionLog } from '../../types/index';

export const npc = (id: string, extra: Partial<NPC> = {}): NPC => ({
  id, name: id, description: '', traits: '', backstory: '', motivations: '', secrets: '', stats: '',
  exampleQuote: '', knowsPlayerHistory: [], relationships: [], history: [], ...extra,
});
export const location = (id: string, extra: Partial<Location> = {}): Location => ({
  id, name: id, description: '', secrets: '', subLocationIds: [], history: [], ...extra,
});
export const faction = (id: string, extra: Partial<Faction> = {}): Faction => ({
  id, name: id, description: '', goals: '', memberIds: [], ...extra,
});
export const article = (id: string, extra: Partial<Article> = {}): Article => ({
  id, title: id, content: '', subArticleIds: [], relatedEntityIds: [], ...extra,
} as Article);
export const scene = (id: string, extra: Partial<Scene> = {}): Scene => ({
  id, title: id, type: 'social', status: 'planned', readAloudText: '', gmNotes: '', skillChecks: [],
  rewards: '', npcIds: [], ...extra,
});
export const adventure = (id: string, scenes: Scene[] = [], extra: Partial<Adventure> = {}): Adventure => ({
  id, title: id, hook: '', theme: '', level: '1', scenes, ...extra,
} as Adventure);
export const session = (id: string, extra: Partial<SessionLog> = {}): SessionLog => ({
  id, title: id, status: 'planned', sessionDate: '', plannedSceneIds: [], prepNotes: '', relatedPlotIds: [],
  runningNotes: '', structuredNotes: [], encounterLog: [], recap: '', notableEvents: '', looseEnds: '', ...extra,
});

/** A campaign with every collection. */
export function campaign(id: string, extra: Partial<Campaign> = {}): Campaign {
  return {
    id, title: id, setting: 'A drowned harbour', settingType: 'custom',
    npcs: [], locations: [], factions: [], items: [], articles: [], adventures: [],
    sessionLogs: [], playerCharacters: [], plots: [], notes: [], secrets: [],
    activeEncounter: { id: `${id}-fight`, round: 1, turnIndex: 0, combatants: [] },
    ...extra,
  };
}


/** A link to a picture kept on this computer, the same for the same name. */
export const pictureUrl = (name: string): string =>
  `/api/pictures/${[...name].map((letter) => letter.charCodeAt(0).toString(16)).join('').padStart(64, '0')}.webp`;
