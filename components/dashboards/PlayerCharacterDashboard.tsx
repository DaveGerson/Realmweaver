
import React, { useMemo, useState } from 'react';
import type { PlayerCharacter } from '../../types/index';
import { useEntitySearch } from '@/hooks/useEntitySearch';
import { Button } from '../common/Button';
import { Icons } from '../common/Icons';
import { DashboardFrame } from './DashboardFrame';
import { DashboardCreateShortcut } from '../common/DashboardCreationWorkspace';
import { useRovingTabIndex } from '../../hooks/useRovingTabIndex';
import { useIncrementalList } from '../../hooks/useIncrementalList';
import { IncrementalListFooter } from '../common/IncrementalListFooter';
import { ENTITY_TYPE_CONFIG } from '../../utils/entityUtils';
import { nativeSystemName, isNativeSystem } from '@/utils/nativeSheet';
import { pcSummary } from '../../utils/build5e/pcSummary';
import { PlayerCharacterCreateArea } from './ForkCharacterCorePanel';

const PC_COLOR = ENTITY_TYPE_CONFIG['playerCharacter'].color;

/**
 * Static Tailwind class lookup for the PC card accent, keyed by the same
 * Tailwind color name ENTITY_TYPE_CONFIG uses for `playerCharacter`.
 *
 * This project compiles Tailwind at build time via `@tailwindcss/vite`
 * (index.css does `@import "tailwindcss"`), not the old CDN JIT — so a
 * dynamic `border-l-${color}-500` template literal is invisible to the
 * build-time class scanner and never makes it into the compiled stylesheet.
 * Every class variant that can actually render must exist as a literal
 * string somewhere in source. Extend this map if
 * ENTITY_TYPE_CONFIG['playerCharacter'].color ever changes to something
 * other than 'teal'.
 */
const PC_ACCENT_CLASSES: Record<string, {
  border: string;
  borderHover: string;
  name: string;
  chipBg: string;
  chipText: string;
  chipBorder: string;
}> = {
  teal: {
    border: 'border-l-teal-500',
    borderHover: 'hover:border-l-teal-400',
    name: 'text-teal-400',
    chipBg: 'bg-teal-900/40',
    chipText: 'text-teal-300',
    chipBorder: 'border-teal-500/30',
  },
};

const PC_ACCENT = PC_ACCENT_CLASSES[PC_COLOR] ?? PC_ACCENT_CLASSES.teal;

/** Returns a Tailwind color class for a completeness dot given a percentage 0-100. */
function completenessColor(pct: number): string {
  if (pct >= 67) return 'bg-green-500';
  if (pct >= 33) return 'bg-amber-500';
  return 'bg-red-500';
}

/**
 * The species, class and background a card shows. A PC with a 5.5e build reads them from the build
 * (its legacy fields stay blank); the legacy fields fill whatever the build leaves out.
 */
function cardFacts(pc: PlayerCharacter): { species: string; classLine: string; background: string } {
  const summary = pcSummary(pc);
  const native = Object.keys(pc.nativeSheets ?? {}).filter(isNativeSystem).map(nativeSystemName).join(' · ');
  const legacyClass = pc.characterStatistics?.classes;
  const legacyLine = legacyClass?.charClass
    ? `${legacyClass.subclass ? `${legacyClass.subclass} ` : ''}${legacyClass.charClass} ${legacyClass.level ?? ''}`
    : '';
  return {
    species: summary?.species || pc.characterSocial?.species || '',
    classLine: summary ? summary.classLine : native || legacyLine,
    background: summary?.background || pc.characterSocial?.background || '',
  };
}

/** Key fields for PC completeness: name, species, charClass, background, playerName. */
function pcCompleteness(pc: PlayerCharacter): number {
  const facts = cardFacts(pc);
  const hasBuild = pcSummary(pc) !== null;
  const checks = [
    !!(pc.characterSocial?.characterName?.trim()),
    !!facts.species.trim(),
    !!(hasBuild ? facts.classLine.trim() : pc.characterStatistics?.classes?.charClass?.trim()),
    !!facts.background.trim(),
    !!(pc.playerName?.trim()),
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

interface PlayerCharacterDashboardProps {
  playerCharacters: PlayerCharacter[];
  onImport: (file: File) => Promise<void>;
  onPlayerCharacterCreated?: (pc: PlayerCharacter) => void;
  onSelectPlayerCharacter: (id: string) => void;
  /** The app's toast: the manifest import's result and its failures. */
  onAddToast?: (message: string, variant?: 'success' | 'error' | 'info') => void;
  isMockMode: boolean;
  currentCampaignId?: string;
}

const PrepLibraryDialog = React.lazy(() => import('../characterLibrary/PrepLibraryDialog').then(module => ({ default: module.PrepLibraryDialog })));

/** Browse the party or add a character without losing the current collection view. */
export const PlayerCharacterDashboard: React.FC<PlayerCharacterDashboardProps> = ({ playerCharacters, onImport, onPlayerCharacterCreated, onSelectPlayerCharacter, onAddToast, isMockMode, currentCampaignId }) => {

  const [libraryOpen, setLibraryOpen] = useState(false);
  // Normalize PlayerCharacter nested fields into flat search strings
  const normalizedPCs = useMemo(
    () => (playerCharacters || []).map(pc => {
      const facts = cardFacts(pc);
      return {
        ...pc,
        // name is required by the hook
        name: pc.characterSocial?.characterName ?? '',
        // expose nested fields as flat strings for search
        _species: facts.species,
        _charClass: facts.classLine,
        _playerName: pc.playerName ?? '',
      };
    }),
    [playerCharacters],
  );

  const { filteredEntities: filteredNormalized, searchTerm, setSearchTerm } = useEntitySearch(
    normalizedPCs,
    ['name', '_species', '_charClass', '_playerName'],
  );

  const filteredPCs = useMemo(() => {
    const ids = new Set(filteredNormalized.map(pc => pc.id));
    return (playerCharacters || []).filter(pc => ids.has(pc.id));
  }, [filteredNormalized, playerCharacters]);
  const incremental = useIncrementalList(filteredPCs, { resetKey: searchTerm });
  const { getRovingProps } = useRovingTabIndex({
    direction: 'both', columns: { base: 1, md: 2, xl: 3 },
    // N4: above ~100 cards the grid renders a growing prefix; let arrow /
    // End navigation reach past it (the window grows, then focus lands).
    itemCount: filteredPCs.length,
    onRequestIndex: incremental.ensureIndexVisible,
  });

  // The party first, the importer below — the same list-first frame as the
  // NPC dashboard, so on a phone the characters are not ~600px down the page.
  return (
    <DashboardFrame
      eyebrow="At the table"
      icon="PlayerCharacters"
      title="The Party"
      description="The heroes at your table. Import a character sheet and they step into the story."
      createLabel="Add a character"
      createDescription="Import a character sheet or add the basics by hand."
      busyMessage="Character sheet import is in progress. You can return to the collection when it finishes."
      list={
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h2 className="text-2xl font-semibold font-serif text-slate-100">Player Characters ({(playerCharacters || []).length})</h2>
            {currentCampaignId && <Button variant="secondary" onClick={() => setLibraryOpen(true)}>Character library</Button>}
            {libraryOpen && <React.Suspense fallback={<p role="status">Opening library…</p>}>
              <PrepLibraryDialog onClose={() => setLibraryOpen(false)} />
            </React.Suspense>}
            <div className="relative max-w-xs w-full sm:w-auto">
              <Icons.Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search characters..."
                aria-label="Search characters"
                className="w-full bg-slate-950/70 border border-white/10 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-200 placeholder-slate-500 shadow-[inset_0_1px_2px_rgb(0_0_0/0.4)] hover:border-white/[0.16] focus:outline-none focus:border-amber-400/60 focus:ring-4 focus:ring-amber-400/10"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {incremental.visibleItems.map((pc, index) => {
              const { species, classLine, background } = cardFacts(pc);
              const characterName = pc.characterSocial?.characterName;
              const pct = pcCompleteness(pc);
              return (
                <button
                  key={pc.id}
                  onClick={() => onSelectPlayerCharacter(pc.id)}
                  className={`relative bg-slate-900/60 p-4 rounded-xl border border-white/[0.07] border-l-2 ${PC_ACCENT.border} text-left shadow-card hover:-translate-y-0.5 hover:border-white/[0.12] ${PC_ACCENT.borderHover} transition-all space-y-2`}
                  {...getRovingProps(index)}
                >
                  <span className={`absolute top-2 right-2 w-1.5 h-1.5 rounded-full ${completenessColor(pct)}`} title={`${pct}% complete`} />
                  <h3 className={`font-serif text-[17px] font-semibold ${PC_ACCENT.name} leading-snug pr-4`}>{characterName}</h3>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {species && (
                      <span className={`text-[10px] ${PC_ACCENT.chipBg} ${PC_ACCENT.chipText} border ${PC_ACCENT.chipBorder} rounded-full px-2 py-0.5`}>
                        {species}
                      </span>
                    )}
                    {classLine && (
                      <span className="text-[10px] bg-white/[0.05] text-slate-300 border border-white/10 rounded-full px-2 py-0.5">
                        {classLine}
                      </span>
                    )}
                  </div>
                  {background && (
                    <p className="text-xs text-slate-400 italic line-clamp-1">{background}</p>
                  )}
                  {pc.playerName && (
                    <p className="text-xs text-slate-500">Player: {pc.playerName}</p>
                  )}
                </button>
              );
            })}
            {filteredPCs.length === 0 && (playerCharacters || []).length > 0 && (
                <div className="md:col-span-2 xl:col-span-3 text-center py-10">
                    <Icons.Search className="w-10 h-10 mx-auto mb-3 text-slate-600" aria-hidden="true" />
                    <p className="text-slate-400">No characters match "{searchTerm}"</p>
                </div>
            )}
            {(!playerCharacters || playerCharacters.length === 0) && (
                <div className="md:col-span-2 xl:col-span-3 text-center py-12">
                    <Icons.PlayerCharacters className="w-14 h-14 mx-auto mb-4 text-slate-600" aria-hidden="true" />
                    <p className="text-lg font-serif text-slate-300 mb-2">No characters yet</p>
                    <p className="text-sm text-slate-400">Import a character sheet or add a few details by hand.</p>
                    <DashboardCreateShortcut label="Add your first character" />
                </div>
            )}
          </div>
          <IncrementalListFooter
            hasMore={incremental.hasMore}
            remaining={incremental.remaining}
            visibleCount={incremental.visibleCount}
            totalCount={incremental.totalCount}
            showMore={incremental.showMore}
            sentinelRef={incremental.sentinelRef}
            noun="characters"
          />
        </div>
      }
      create={
        <PlayerCharacterCreateArea
          onImport={onImport}
          onPlayerCharacterCreated={onPlayerCharacterCreated}
          playerCharacters={playerCharacters || []}
          onOpenSheet={onSelectPlayerCharacter}
          onToast={onAddToast}
          isMockMode={isMockMode}
          currentCampaignId={currentCampaignId}
        />
      }
    />
  );
};
