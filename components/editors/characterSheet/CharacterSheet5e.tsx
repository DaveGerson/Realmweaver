/**
 * The 5.5e character sheet (step 1, plan S8): what a PC with a readable `mechanicalBuild` opens
 * instead of the legacy editor. Tabs include the shared story and separate system sheets.
 * The Sheet tab edits the numbers, proficiencies, classes, species and background; Features, Spells
 * and Inventory add, edit and remove their lines; the Decisions tab dismisses a live check; and the
 * Story tab edits identity and the story profile.
 *
 * `build` is the PC's stored build already read through `readBuild`; the editor decides that. The
 * tabs show and edit a draft of it (`useBuildDraft`): each edit lands on the draft at once and the
 * whole draft is committed, debounced, as `onUpdate(pc.id, { mechanicalBuild })`. The draft starts
 * from `readBuild`'s copy, so a line it left out is saved without on the first edit: the sheet says
 * how many (`unreadLines` of the stored build) until that save lands. It is a notice, not a gate.
 */
import type { SheetSection } from '@/components/characterLibrary/catalog';
import { isNativeSystem } from '@/utils/nativeSheet';
import React, { useMemo, useState } from 'react';
import type { PlayerCharacter } from '../../../types/index';
import type { MechanicalBuild } from '../../../types/MechanicalBuild';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { UNNAMED_CHARACTER } from '@/utils/characterNames';
import { pcSummary } from '../../../utils/build5e/pcSummary';
import { computed } from '../../../utils/build5e/derive';
import { decisionCount } from '../../../utils/build5e/decisions';
import { unreadLines } from '../../../utils/build5e/readBuild';
import { Icons } from '../../common/Icons';
import { Button } from '../../common/Button';
import { PageHeader } from '../../common/PageHeader';
import { BacklinksPanel } from '../../common/BacklinksPanel';
import { TabLayout, type TabDefinition } from '../../common/TabLayout';
import type { QuickCardEntityType } from '../../common/EntityQuickCard';
import type { StoryEntityChoice } from '../StoryProfileEditor';
import { SaveStatusIndicator } from '../SaveStatusIndicator';
import { characterNameOf, signed } from './sheetParts';
import { SystemSheets } from '../SystemSheets';
import { SheetTab } from './SheetTab';
import { FeaturesTab } from './FeaturesTab';
import { SpellsTab } from './SpellsTab';
import { InventoryTab } from './InventoryTab';
import { StoryTab } from './StoryTab';
import { DecisionsTab } from './DecisionsTab';
import { useBuildDraft } from './useBuildDraft';
import { ReimportSheetDialog, type ReimportSheetStore } from './ReimportSheetDialog';
import type { PdfOutcome, ReadPdfPages } from '../../generators/manifestImport/readPdfFile';

export interface CharacterSheet5eProps {
  pc: PlayerCharacter;
  embedded?: boolean;
  /** Player-safe live editor: only the build, with an explicit external save action. */
  buildOnly?: boolean;
  build: MechanicalBuild;
  documentId?: string;
  onUpdate: (id: string, updatedData: Partial<PlayerCharacter>) => void;
  onDelete: (id: string) => void;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
  localEntities?: StoryEntityChoice[];
  readPdfPages?: ReadPdfPages;
  importPdf?: (file: File, signal?: AbortSignal) => Promise<PdfOutcome>;
  initialSection?: SheetSection;
  reimportStore?: ReimportSheetStore;
}

type SheetTabId = 'sheet' | 'features' | 'spells' | 'inventory' | 'story' | 'decisions' | 'systems';

function sheetTabs(buildOnly: boolean, waiting: number): TabDefinition[] {
  return [
    { id: 'sheet', label: 'Sheet' },
    { id: 'features', label: 'Features' },
    { id: 'spells', label: 'Spells' },
    { id: 'inventory', label: 'Inventory' },
    ...(!buildOnly ? [{ id: 'story', label: 'Story' }] : []),
    { id: 'systems', label: 'Other systems' },
    { id: 'decisions', label: waiting > 0 ? `Decisions (${waiting})` : 'Decisions' },
  ];
}

function initialTab(section: SheetSection | undefined, buildOnly: boolean): SheetTabId {
  if (isNativeSystem(section)) return 'systems';
  return section === 'story' && !buildOnly ? 'story' : 'sheet';
}

export const CharacterSheet5e: React.FC<CharacterSheet5eProps> = ({
  pc,
  embedded = false,
  buildOnly = false,
  build: storedBuild,
  documentId,
  onUpdate,
  onDelete,
  onNavigate,
  localEntities = [],
  readPdfPages,
  importPdf,
  reimportStore,
  initialSection,
}) => {
  const [activeTab, setActiveTab] = useState<SheetTabId>(() => initialTab(initialSection, buildOnly));
  const [reimportOpen, setReimportOpen] = useState(false);
  const { build, edit, flush, adopt } = useBuildDraft(pc.id, storedBuild, onUpdate);
  const { confirm } = useConfirmDialog();

  const openReimportDialog = () => {
    flush();
    setReimportOpen(true);
  };
  const summary = pcSummary({ mechanicalBuild: build });
  const derived = useMemo(() => computed(build), [build]);
  const name = characterNameOf(pc);
  const waiting = decisionCount(build);
  // What the stored build still holds that `build` (readBuild's copy) lacks; 0 once an edit has saved the copy.
  const unread = useMemo(() => unreadLines(pc.mechanicalBuild), [pc.mechanicalBuild]);

  const tabs = sheetTabs(buildOnly, waiting);

  const handleDelete = async () => {
    const confirmed = await confirm(
      'Delete Character',
      `Are you sure you want to delete ${name || pc.playerName || 'this character'}?`,
      { variant: 'danger' },
    );
    if (confirmed) onDelete(pc.id);
  };

  const subtitle = [summary?.species, summary?.background, summary?.classLine].filter(Boolean).join(' · ');
  const vitalsPills = [
    `AC ${build.ac}`,
    `${build.hpMax} HP`,
    `Init ${signed(build.printed.initiative ?? derived.initiative)}`,
    `Prof ${signed(derived.proficiencyBonus)}`,
    `Speed ${build.speed.trim() || 'not recorded'}`,
  ];

  return (
    <div data-testid="character-sheet" className="p-4 sm:p-6 md:p-8 h-full overflow-y-auto custom-scrollbar space-y-6 animate-fade-in">
      {!embedded && <PageHeader
        eyebrow={'Player character \u00b7 5.5e sheet'}
        icon="PlayerCharacters"
        title={name || UNNAMED_CHARACTER}
        description={subtitle ? <span data-testid="sheet-subtitle">{subtitle}</span> : undefined}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            {!buildOnly && (
              <Button variant="secondary" size="sm" onClick={openReimportDialog}>
                <Icons.Advanced className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                Update / Level Up Sheet
              </Button>
            )}
            <Button variant="danger" size="sm" onClick={handleDelete}>
              <Icons.Trash className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
              Delete Character
            </Button>
          </div>
        )}
      />}
      <div className={`${embedded ? '' : '-mt-3 '}space-y-2 border-b border-white/[0.06] pb-3 sm:border-b-0 sm:pb-0`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" data-testid="sheet-vitals-strip" aria-label="Combat vitals" className="flex flex-wrap items-center gap-1.5">
            {vitalsPills.map((pill) => (
              <span
                key={pill}
                className="rounded-md border border-white/[0.07] bg-slate-900/70 px-2 py-0.5 font-mono text-xs tabular-nums text-slate-300"
              >
                {pill}
              </span>
            ))}
          </div>
          {embedded && !buildOnly ? (
            <Button variant="secondary" size="sm" onClick={openReimportDialog}>
              <Icons.Advanced className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
              Update / Level Up Sheet
            </Button>
          ) : null}
        </div>
        {build.imported ? (
          <p className="text-xs tabular-nums text-slate-400">
            Imported from <span className="font-mono text-slate-300">{build.imported.fileName}</span>
            {build.imported.at ? ` on ${build.imported.at.slice(0, 10)}` : ''}
          </p>
        ) : null}
        {!buildOnly && <SaveStatusIndicator />}
        {unread > 0 ? (
          <p
            role="status"
            data-testid="unread-lines-notice"
            className="rounded-lg border border-amber-300/25 bg-amber-400/10 px-3 py-2 text-sm leading-relaxed text-amber-100"
          >
            {unread === 1
              ? '1 line of this sheet could not be read; your next edit saves the sheet without it.'
              : `${unread} lines of this sheet could not be read; your next edit saves the sheet without them.`}
          </p>
        ) : null}
      </div>

      <TabLayout key={pc.id} tabs={tabs} activeTab={activeTab} onTabChange={(id) => setActiveTab(id as SheetTabId)} label="Character sheet sections" phoneGrid>
        {activeTab === 'sheet' && <SheetTab build={build} onEdit={edit} />}
        {activeTab === 'features' && <FeaturesTab build={build} onEdit={edit} />}
        {activeTab === 'spells' && <SpellsTab build={build} onEdit={edit} />}
        {activeTab === 'inventory' && <InventoryTab build={build} onEdit={edit} />}
        {activeTab === 'story' && (
          <StoryTab pc={pc} localEntities={localEntities} onUpdate={onUpdate} />
        )}
        {activeTab === 'systems' && <SystemSheets initialSystem={initialSection} pc={pc} onUpdate={onUpdate} sheetOnly={buildOnly} />}
        {activeTab === 'decisions' && <DecisionsTab build={build} onEdit={edit} />}
      </TabLayout>

      {!embedded && <BacklinksPanel entityId={pc.id} entityType="player-character" onNavigate={onNavigate} />}

      {!buildOnly && (
        <ReimportSheetDialog
          isOpen={reimportOpen}
          pc={{ ...pc, mechanicalBuild: build }}
          documentId={documentId}
          onClose={() => setReimportOpen(false)}
          onUpdate={onUpdate}
          onApplied={(mergedBuild) => adopt(mergedBuild)}
          readPdfPages={readPdfPages}
          importPdf={importPdf}
          store={reimportStore}
        />
      )}
    </div>
  );
};
