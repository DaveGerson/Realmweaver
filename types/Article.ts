
// types/Article.ts
export type ArticleCategory = 'lore' | 'history' | 'cosmology';

export interface Article {
  id: string;
  title: string;
  /** Other names this record goes by. Matched in prose like `title`. Non-id-bearing; `undefined` when empty. */
  aliases?: string[];
  category: ArticleCategory;
  content: string;
  parentArticleId?: string;
  subArticleIds: string[];
  relatedEntityIds?: string[]; // IDs of NPCs, Locations, Factions, Items linked to this lore
  mentionedEntityIds?: string[]; // IDs of entities referenced via @-mentions in text fields
}
