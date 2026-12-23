import type { Campaign, PlayerCharacter } from '@/types/index';
import { characterCoreId } from '@/utils/characterCore';
import { pcSummary } from '@/utils/build5e/pcSummary';
import { isNativeSystem, nativeSystemName, type NativeSystem } from '@/utils/nativeSheet';
import { characterName, classAndLevel } from '@/utils/characterNames';

/** Optional starting point inside the editor, without changing the saved sheet. */
export type SheetSection = 'story' | 'audit' | NativeSystem;
/** Always pin an editor to both the campaign and its specific character record. */
export type EditCharacter = (documentId: string, pcId: string, section?: SheetSection) => void;
/** A loaded document with the party visible in this workspace. */
export type LibraryDocument = Pick<Campaign, 'id' | 'title' | 'playerCharacters'>;
/** The exact saved campaign behind a library row. */
export type CharacterVersion = {
  doc: LibraryDocument;
  pc: PlayerCharacter;
  name: string;
  summary: string;
  systems: string[];
  searchable: string;
};
const DND = 'dnd5e-2024';

/** Disambiguate duplicate campaign titles in both the cards and their destination picker. */
export function labeledDocuments<T extends { id: string; title: string }>(docs: readonly T[]): T[] {
  const counts = new Map<string, number>();
  for (const doc of docs) counts.set(doc.title, (counts.get(doc.title) ?? 0) + 1);
  return docs.map((doc) => (counts.get(doc.title) === 1 ? doc : { ...doc, title: doc.title + ' (' + doc.id + ')' }));
}

/** Every version has its own system set, including old quick-add characters. */
export function systemTitle(id: string) {
  if (isNativeSystem(id)) return nativeSystemName(id);
  return id === DND ? 'D&D 2024' : 'Quick Add';
}

function version(doc: LibraryDocument, pc: PlayerCharacter): CharacterVersion {
  const name = characterName(pc);
  const stats = pcSummary(pc);
  const systems: string[] = Object.keys(pc.nativeSheets ?? {}).filter(isNativeSystem);
  if (pc.mechanicalBuild) systems.unshift(DND);
  if (!systems.length) systems.push('legacy');
  const species = stats?.species || pc.characterSocial?.species;
  const line = pc.mechanicalBuild
    ? stats?.classLine || 'Check D&D sheet'
    : systems[0] === 'legacy'
      ? classAndLevel(pc)
      : '';
  const summary = [species, line].filter(Boolean).join(' · ');
  const searchable = [
    name,
    summary,
    stats?.background,
    pc.characterSocial?.background,
    pc.playerName,
    doc.title,
    ...systems.map(systemTitle),
  ]
    .join(' ')
    .toLocaleLowerCase();
  return { doc, pc, name, summary, systems, searchable };
}

/** Group by durable identity, keeping the exact campaign and sheet for every action. */
export function characterGroups(
  campaigns: readonly LibraryDocument[],
  query: string,
  system: string,
) {
  const groups = new Map<string, CharacterVersion[]>();
  const q = query.trim().toLocaleLowerCase();
  for (const doc of campaigns) {
    for (const pc of doc.playerCharacters ?? []) {
      const row = version(doc, pc);
      if (system && !row.systems.includes(system)) continue;
      if (q && !row.searchable.includes(q)) continue;
      const key = characterCoreId(pc);
      const group = groups.get(key) ?? [];
      group.push(row);
      groups.set(key, group);
    }
  }
  return [...groups].sort(([, a], [, b]) => a[0].name.localeCompare(b[0].name));
}
