/** Shared navigation types for the app shell, its hooks and its layout. */
export type EditorView = 'tonight' | 'setting' | 'npcs' | 'locations' | 'factions' | 'items' | 'adventures' | 'lorebook' | 'session-logs' | 'player-characters' | 'plots' | 'notes' | 'combat' | 'relationships' | 'session-runner' | 'secrets';
export type GeneratorType = 'npc' | 'location' | 'faction' | 'item' | 'scene' | 'article';

export interface NavStackEntry {
  view: EditorView;
  selectedId: string | null;
  adventureId?: string | null;
  sceneId?: string | null;
  bestiaryOnly?: boolean;
  label: string;
}
