/**
 * Portable Character Core & Table-scoped Character Fork types.
 *
 * Separates a character's durable narrative identity (`CharacterCore`) from its
 * Game-System-specific mechanical sheet branch (`CharacterFork`), enabling the same
 * character to move across Campaigns, prologues, flashbacks, and Game Systems.
 */

export interface CharacterCore {
  id: string;
  name: string;
  playerName?: string;
  pronouns?: string;
  backstory: string;
  personality: string;
  bonds: string;
  flaws: string;
  portraitUrl?: string;
  tags?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CharacterFork {
  id: string;
  /** Parent `CharacterCore.id`. */
  coreId: string;
  /** Game System id (e.g. `dnd5e-2024`, `blades-in-the-dark`, `kids-on-bikes`). */
  gameSystemId: string;
  campaignId?: string;
  tableId?: string;
  /** Opaque system-specific mechanical sheet payload. */
  sheetData: Record<string, unknown>;
  forkedAt: string;
  notes?: string;
}
