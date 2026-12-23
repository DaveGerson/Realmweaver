
// types/Faction.ts
export interface Faction {
  id: string;
  name: string;
  /** Other names this record goes by. Matched in prose like `name`. Non-id-bearing; `undefined` when empty. */
  aliases?: string[];
  description: string;
  goals: string;
  leaderId?: string;
  memberIds: string[];
  alignment?: string;
  resources?: string;
  influence?: string;
  headquartersLocationId?: string;
  /** Link to a crest image. */
  crestUrl?: string;
  /** GM organisational tags. Non-id-bearing; `undefined` when empty. */
  tags?: string[];
  mentionedEntityIds?: string[]; // IDs of entities referenced via @-mentions in text fields
}
