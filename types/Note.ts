
export interface Note {
  id: string;
  title: string;
  content: string;
  tags: string[]; // For categorization like "Plot", "Idea", "Summary"
  createdAt: string; // ISO Date string
  lastModified: string; // ISO Date string
  /** Ids of the records made from this note's words, when an import kept the GM's own text. */
  madeRecordIds?: string[];
  /** Ids of the records the GM picked with `@` while writing. A name typed without a pick is read from the text instead. */
  mentionedEntityIds?: string[];
}
