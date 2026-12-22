// types/NativeSheet.ts

/** System-specific facts live alongside a shared character identity. No 5e scores are implied. */
export type NativeSystem = 'kids-on-bikes' | 'blades-in-the-dark' | 'draw-steel';

/** Durable facts for one ruleset. Character identity and story belong to the parent record. */
export interface NativeSheet {
  format: 'rw.native-sheet/1';
  system: NativeSystem;
  stats: Record<string, number>;
  tracks: Record<string, number>;
  details: Record<string, string>;
  abilities: string[];
  gear: string[];
  notes: string;
}
