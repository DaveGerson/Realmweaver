
import React, { useEffect, useState, useRef, useId } from 'react';
import { twMerge } from 'tailwind-merge';
import type { PlayerCharacter } from '@/types/index';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { inputBaseClasses, textareaBaseClasses } from '@/components/common/Textarea';
import { useDashboardCreationWorkspace } from '@/components/common/DashboardCreationWorkspace';
import { DraftReviewPanel, type ManifestStore } from './manifestImport/DraftReviewPanel';
import { readPdfAs55e, type PdfOutcome, type ReadPdfPages } from './manifestImport/readPdfFile';
import { useAiRequest } from '@/hooks/useAiRequest';
import { DirectDdbImport } from './DirectDdbImport';
import { NewCharacterSheet } from './NewCharacterSheet';
import { recordBytes, RECORD_MAX_BYTES } from '@/utils/build5e/importPlan';
import { readPdfPages as readPdfPagesLocally } from '@/services/sheetReader';
import { campaignService } from '@/services/campaignService';
import type { ManifestDraft } from '@/utils/build5e/import';

interface PlayerCharacterImporterProps {
  onImport: (file: File) => Promise<void>;
  documentId?: string;
  onBusyChange?: (busy: boolean) => void;
  isMockMode: boolean;
  /**
   * Optional callback for the Quick Add path. When provided, a "Quick Add" tab
   * is shown alongside the PDF import tab. When absent the component behaves
   * exactly as it did before this change.
   */
  onPlayerCharacterCreated?: (pc: Omit<PlayerCharacter, 'id'>) => void | Promise<void>;
  /**
   * Opens a character's sheet by id. When provided, "Import PDF" reads a D&D Beyond export as a 5.5e sheet: the
   * owner reviews what the page read and accepts it as a new character or onto an existing one ,
   * and the sheet opens by id. When absent every PDF goes to `onImport` (the AI reader).
   */
  onOpenSheet?: (id: string) => void;
  /** The party, for the review's "an existing character". */
  playerCharacters?: readonly PlayerCharacter[];
  /** A toast (the app's `onAddToast`): the import's result and its failures. */
  onToast?: (message: string, variant?: 'success' | 'error' | 'info') => void;
  /** The store the review's Accept saves to (`campaignService` by default). */
  manifestStore?: ManifestStore;
  /**
   * The local PDF reader (`services/sheetReader` by default): a PDF's page texts by `pdftotext`, no AI. With
   * `onOpenSheet`, "Import PDF" reads a D&D Beyond export as a 5.5e sheet through it, with the review step. A
   * PDF plainly no D&D Beyond sheet goes to `onImport` (the AI reader); one that may be (its copyright line,
   * or a PDF the reader couldn't read) goes to it only when the owner says so.
   */
  readPdfPages?: ReadPdfPages;
}

type Tab = 'pdf' | 'manual' | 'new' | 'ddb';

const DEFAULT_ABILITY_SCORES = { strength: 10, dexterity: 10, constitution: 10, intelligence: 10, wisdom: 10, charisma: 10 };

const ABILITY_LABELS: Array<{ key: keyof typeof DEFAULT_ABILITY_SCORES; label: string }> = [
  { key: 'strength',     label: 'STR' },
  { key: 'dexterity',    label: 'DEX' },
  { key: 'constitution', label: 'CON' },
  { key: 'intelligence', label: 'INT' },
  { key: 'wisdom',       label: 'WIS' },
  { key: 'charisma',     label: 'CHA' },
];

const DEFAULT_SKILLS = {
  acrobatics: 'none', animal_handling: 'none', arcana: 'none', athletics: 'none',
  deception: 'none', history: 'none', insight: 'none', intimidation: 'none',
  investigation: 'none', medicine: 'none', nature: 'none', perception: 'none',
  performance: 'none', persuasion: 'none', religion: 'none', sleight_of_hand: 'none',
  stealth: 'none', survival: 'none',
} as const;

const PDF_TAB = { id: 'pdf', label: 'Import PDF' } as const;
const MANUAL_TAB = { id: 'manual', label: 'Quick Add' } as const;

const NOT_DDB = 'This PDF isn’t a D&D Beyond export, so the AI reads it into a simpler character.';
const OR_AI = 'You can let the AI read this PDF into a simpler character instead.';
/** The PDF review's own line: a PDF brings no gap list of its own. */
const PDF_REVIEW_NOTE = 'A PDF carries no earlier gap list, so the sheet’s Decisions tab shows only what this importer found.';
const SERVER_AWAY = 'Realmweaver’s local server isn’t answering, so this PDF can’t be read as a 5.5e sheet. Start it with “npm run dev” and pick the PDF again.';

const LABEL = 'block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400 mb-1.5';
const FIELD = `${inputBaseClasses} w-full h-10 px-3 text-sm`;

function SheetCreationPanel({ tab, locked, idFor, create, party, open }: React.ComponentProps<typeof DirectDdbImport> & {
  tab: Tab; locked: boolean; idFor: (name: string) => string;
}) {
  if (tab !== 'new' && tab !== 'ddb') return null;
  return (
    <fieldset disabled={locked} role="tabpanel" id={idFor('panel-' + tab)}
      aria-labelledby={idFor('tab-' + tab)} data-creation-active-panel="true" className="min-w-0">
      {tab === 'new' ? <NewCharacterSheet create={create} /> : <DirectDdbImport create={create} party={party} open={open} />}
    </fieldset>
  );
}

export const PlayerCharacterImporter: React.FC<PlayerCharacterImporterProps> = ({
  onImport,
  documentId,
  onBusyChange,
  isMockMode,
  onPlayerCharacterCreated,
  onOpenSheet,
  playerCharacters = [],
  onToast,
  manifestStore,
  readPdfPages = readPdfPagesLocally,
}) => {
  const [targetDocumentId] = useState(() => documentId ?? (manifestStore ?? campaignService).getState().activeCampaignId ?? undefined);
  // PDF import state
  const [isLoading, setIsLoading] = useState(false);
  const workspace = useDashboardCreationWorkspace();
  const [pdfError, setPdfError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Tab state — the tabs show only when there is more than the PDF door: Quick Add needs onPlayerCharacterCreated.
  const hasManualPath = Boolean(onPlayerCharacterCreated);
  const tabs: ReadonlyArray<{ id: Tab; label: string }> = hasManualPath
    ? [PDF_TAB, { id: 'ddb', label: 'D&D Beyond' }, { id: 'new', label: 'New sheet' }, MANUAL_TAB]
    : [PDF_TAB];
  const tabbed = tabs.length > 1;
  const [activeTab, setActiveTab] = useState<Tab>('pdf');
  // "Import PDF" as 5.5e: the draft under review, the line saying the AI reads it instead, or a choice to make.
  const [pdfDraft, setPdfDraft] = useState<ManifestDraft | null>(null);
  const [pdfSaving, setPdfSaving] = useState(false);
  const [pdfNote, setPdfNote] = useState<string | null>(null);
  const [pdfAsk, setPdfAsk] = useState<{ message: string; file: File } | null>(null);
  // The local read (pdftotext): Cancel, and leaving the importer, abort it (`useAiRequest`'s pattern).
  const pdfRead = useAiRequest<PdfOutcome>();
  const unmounted = useRef(false);
  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
    };
  }, []);
  const reportBusy = workspace?.reportBusy;
  useEffect(() => {
    if (pdfSaving) reportBusy?.(true);
    return () => {
      if (pdfSaving) reportBusy?.(false);
    };
  }, [pdfSaving, reportBusy]);
  const locked = isLoading || pdfSaving;
  useEffect(() => { onBusyChange?.(locked); }, [locked, onBusyChange]);
  const uid = useId();
  const idFor = (name: string) => `${uid}-${name}`;
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ pdf: null, manual: null, new: null, ddb: null });

  // Arrow keys move between the tabs (the tablist pattern); Tab leaves the list.
  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    if (locked) return;
    const index = tabs.findIndex(t => t.id === activeTab);
    const nextIndex =
      e.key === 'Home' ? 0 :
      e.key === 'End' ? tabs.length - 1 :
      (index + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    const next = tabs[nextIndex].id;
    setActiveTab(next);
    tabRefs.current[next]?.focus();
  };

  // Quick Add form state
  const [name, setName] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [species, setSpecies] = useState('');
  const [charClass, setCharClass] = useState('');
  const [level, setLevel] = useState<number | ''>(1);
  const [abilityScores, setAbilityScores] = useState({ ...DEFAULT_ABILITY_SCORES });
  const [notes, setNotes] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  // PDF handlers: the busy state and the error around one read.
  const readingPdf = async (read: () => Promise<void>) => {
    workspace?.reportBusy(true);
    setIsLoading(true);
    setPdfError(null);
    try {
      await read();
    } catch (err) {
      if (!unmounted.current) setPdfError(`Failed to import character sheet. ${err instanceof Error ? err.message : 'The PDF might be in an unsupported format.'}`);
      console.error(err);
    } finally {
      workspace?.reportBusy(false);
      if (!unmounted.current) setIsLoading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // A D&D Beyond export is read locally (pdftotext, no AI) and the page's importer, then reviewed. A PDF that is
  // plainly no D&D Beyond sheet goes to the AI reader, saying so; one that may be is the owner's choice
  // (`readPdfFile.ts`). Without the 5.5e path (no sheet to open) every PDF goes to the AI reader.
  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || isLoading) return;
    setPdfNote(null);
    setPdfAsk(null);
    await readingPdf(async () => {
      if (!onOpenSheet) {
        await onImport(file);
        return;
      }
      const read = await pdfRead.run((signal) => readPdfAs55e(file, readPdfPages, { signal }));
      if (read.status === 'cancelled' || unmounted.current) return;
      if (read.status === 'error') throw read.error;
      const outcome = read.data;
      switch (outcome.kind) {
        case 'draft':
          setPdfDraft(outcome.draft);
          return;
        case 'not-ddb':
          setPdfNote(NOT_DDB);
          await onImport(file);
          return;
        case 'server-away':
          // Mock mode has a stand-in reader; otherwise the GM chooses.
          if (isMockMode) await onImport(file);
          else setPdfAsk({ message: SERVER_AWAY, file });
          return;
        case 'no-pdftotext':
          setPdfAsk({ message: `${outcome.message} Or let the AI read this PDF into a simpler character.`, file });
          return;
        case 'unread':
        case 'server-error':
          setPdfAsk({ message: `${outcome.message} ${OR_AI}`, file });
          return;
      }
    });
  };

  /** The owner chose the AI reader for a PDF that could not be read as 5.5e. */
  const readWithAi = () => {
    if (!pdfAsk || isLoading) return;
    const { file } = pdfAsk;
    setPdfAsk(null);
    void readingPdf(() => onImport(file));
  };

  const handleButtonClick = () => {
    if (isLoading) return;
    fileInputRef.current?.click();
  };

  // Quick Add handler
  async function createSheet(pc: Omit<PlayerCharacter, 'id'>) {
    if (!onPlayerCharacterCreated || locked) return;
    if (recordBytes(pc) > RECORD_MAX_BYTES - 128) throw new Error('This character exceeds the 1 MB record limit.');
    setPdfSaving(true);
    try { await onPlayerCharacterCreated(pc); }
    finally { setPdfSaving(false); }
  }

  const handleManualSubmit = async () => {
    if (isLoading) return;
    if (!name.trim()) {
      setManualError('Character name is required.');
      return;
    }
    if (!onPlayerCharacterCreated) return;
    setManualError(null);

    const newPc: Omit<PlayerCharacter, 'id'> = {
      playerName: playerName.trim() || 'Unknown Player',
      characterSocial: {
        characterName: name.trim(),
        species: species.trim(),
        background: '',
        personality: '',
        appearance: '',
        backstory: notes.trim(),
        ideals: '',
        bonds: '',
        flaws: '',
      },
      characterStatistics: {
        classes: {
          charClass: charClass.trim() || 'Unknown',
          level: typeof level === 'number' && level > 0 ? level : 1,
        },
        attributes: { ...abilityScores },
        skills: { ...DEFAULT_SKILLS },
        actions: [],
        specialActions: [],
      },
    };
    setIsLoading(true);
    workspace?.reportBusy(true);
    try { await onPlayerCharacterCreated(newPc); }
    catch (error) { setManualError(error instanceof Error ? error.message : 'The character could not be saved. Try again.'); return; }
    finally { setIsLoading(false); workspace?.reportBusy(false); }

    // Reset form
    setName('');
    setPlayerName('');
    setSpecies('');
    setCharClass('');
    setLevel(1);
    setAbilityScores({ ...DEFAULT_ABILITY_SCORES });
    setNotes('');
  };

  const updateAbilityScore = (key: keyof typeof DEFAULT_ABILITY_SCORES, raw: string) => {
    const parsed = parseInt(raw, 10);
    setAbilityScores((prev) => ({ ...prev, [key]: isNaN(parsed) ? 0 : Math.max(1, Math.min(30, parsed)) }));
  };

  const showPdf = activeTab === 'pdf' || !tabbed;

  return (
    <div className="relative max-w-2xl space-y-5">
      {isLoading && (
        <div className="absolute -inset-2 bg-slate-900/80 backdrop-blur-sm flex flex-col items-center justify-center rounded-xl z-10">
          <div role="status" className="flex flex-col items-center">
            <Icons.Sparkles className="w-9 h-9 text-amber-300 animate-spin" aria-hidden="true" />
            <p className="mt-4 text-base text-slate-200">{activeTab === 'manual' ? 'Saving Character…' : 'Reading Character Sheet...'}</p>
            <p className="text-xs text-slate-400">(This may take a moment)</p>
          </div>
          {pdfRead.isLoading && (
            <Button variant="secondary" onClick={pdfRead.cancel} className="mt-4">
              Cancel
            </Button>
          )}
        </div>
      )}

      {/* A quiet panel header: the name of the job and one line about it. */}
      <div>
        <h2 className="font-serif text-xl font-semibold text-slate-50">Add Character</h2>
        <p className="mt-1 text-sm text-slate-400">Bring in a character sheet, or jot down the basics and fill in the rest later.</p>
      </div>

      {/* Tabs — only rendered when there is more than the PDF door */}
      {tabbed && (
        <div
          role="tablist"
          aria-label="How to add a character"
          aria-busy={locked}
          className="grid w-full grid-cols-2 sm:grid-cols-4 gap-0.5 rounded-lg border border-white/[0.08] bg-slate-950/60 p-0.5"
        >
          {tabs.map(tab => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={el => { tabRefs.current[tab.id] = el; }}
                type="button"
                role="tab"
                id={idFor(`tab-${tab.id}`)}
                aria-selected={selected}
                aria-controls={idFor(`panel-${tab.id}`)}
                tabIndex={selected ? 0 : -1}
                disabled={locked}
                onClick={() => { if (!locked) setActiveTab(tab.id); }}
                onKeyDown={handleTabKeyDown}
                className={twMerge(
                  'h-9 whitespace-nowrap rounded-md px-3 text-sm font-semibold transition-colors sm:px-4 pointer-coarse:h-11',
                  'focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70',
                  selected
                    ? 'bg-white/[0.08] text-amber-100 shadow-[inset_0_0_0_1px_rgb(246_212_126/0.45)]'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* PDF import panel */}
      {showPdf && (
        <div
          {...(tabbed
            ? { role: 'tabpanel', id: idFor('panel-pdf'), 'aria-labelledby': idFor('tab-pdf') }
            : {})}
          data-creation-active-panel="true"
          className="space-y-4"
        >
          {pdfDraft && onOpenSheet ? (
            <DraftReviewPanel
              draft={pdfDraft}
              documentId={targetDocumentId}
              source="PDF"
              note={PDF_REVIEW_NOTE}
              playerCharacters={playerCharacters}
              onOpenSheet={onOpenSheet}
              onToast={onToast}
              store={manifestStore}
              onStartOver={() => setPdfDraft(null)}
              onDone={() => setPdfDraft(null)}
            />
          ) : (
            <>
              <p className="text-sm leading-relaxed text-slate-300">
                {onOpenSheet
                  ? `Upload a D&D Beyond character sheet PDF. It is read on this computer as a 5.5e sheet, with no AI, and you review it before saving. Add details from a public character link or local JSON during review. Other PDFs can use the AI reader.`
                  : 'Upload a character sheet PDF from D&D Beyond. The AI will parse it and add the character to your campaign.'}
              </p>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                className="hidden"
                accept="application/pdf"
                disabled={isLoading}
              />
              {pdfError && <p role="alert" className="text-xs text-red-300">{pdfError}</p>}
              {pdfNote && <p role="status" className="text-sm leading-snug text-amber-200">{pdfNote}</p>}
              {pdfAsk && (
                <div role="group" aria-label="The PDF wasn’t read as a 5.5e sheet" className="space-y-3 rounded-xl border border-amber-400/25 bg-amber-400/[0.06] p-4">
                  <p role="alert" className="text-sm leading-relaxed text-amber-100">{pdfAsk.message}</p>
                  <Button variant="secondary" onClick={readWithAi} disabled={isLoading}>
                    Read it with the AI
                  </Button>
                </div>
              )}
              <Button onClick={handleButtonClick} disabled={isLoading} data-creation-first-field="true" className="h-11 w-full sm:w-auto sm:px-6">
                <Icons.FileUp className="w-4 h-4 mr-2" aria-hidden="true" />
                {isLoading ? 'Importing...' : 'Import from PDF'}
              </Button>
            </>
          )}
        </div>
      )}

      <SheetCreationPanel tab={activeTab} locked={locked} idFor={idFor} create={createSheet}
        party={playerCharacters} open={onOpenSheet} />

      {/* Quick Add panel */}
      {activeTab === 'manual' && hasManualPath && (
        <div
          role="tabpanel"
          id={idFor('panel-manual')}
          aria-labelledby={idFor('tab-manual')}
          data-creation-active-panel="true"
          className="flex flex-col gap-4"
        >
          <fieldset disabled={isLoading} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
            <legend className="sr-only">Quick Add character details</legend>
            <p className="text-sm text-slate-300">Quick Add saves the basics. For hit points, spells and gear, open their sheet later and choose Upgrade to full sheet.</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label htmlFor={idFor('name')} className={LABEL}>
                  Character Name <span className="text-amber-300" aria-hidden="true">*</span>
                </label>
                <input
                  id={idFor('name')}
                  type="text"
                  data-creation-first-field="true"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Aldric Ironveil"
                  aria-required="true"
                  className={FIELD}
                />
              </div>
              <div>
                <label htmlFor={idFor('player')} className={LABEL}>Player Name</label>
                <input
                  id={idFor('player')}
                  type="text"
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="e.g., Alex"
                  className={FIELD}
                />
              </div>
              <div>
                <label htmlFor={idFor('species')} className={LABEL}>Species / Race</label>
                <input
                  id={idFor('species')}
                  type="text"
                  value={species}
                  onChange={(e) => setSpecies(e.target.value)}
                  placeholder="e.g., Half-Elf"
                  className={FIELD}
                />
              </div>
              <div>
                <label htmlFor={idFor('class')} className={LABEL}>Class</label>
                <input
                  id={idFor('class')}
                  type="text"
                  value={charClass}
                  onChange={(e) => setCharClass(e.target.value)}
                  placeholder="e.g., Paladin"
                  className={FIELD}
                />
              </div>
              <div>
                <label htmlFor={idFor('level')} className={LABEL}>Level</label>
                <input
                  id={idFor('level')}
                  type="number"
                  min={1}
                  max={20}
                  value={level}
                  onChange={(e) => setLevel(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                  className={`${FIELD} tabular-nums`}
                />
              </div>
            </div>

            <fieldset>
              <legend className={LABEL}>Ability Scores</legend>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {ABILITY_LABELS.map(({ key, label }) => (
                  <div key={key} className="text-center">
                    <label htmlFor={idFor(`ability-${key}`)} className="block text-[11px] font-semibold text-slate-400 mb-1 uppercase tracking-wider">
                      {label}
                    </label>
                    <input
                      id={idFor(`ability-${key}`)}
                      type="number"
                      min={1}
                      max={30}
                      value={abilityScores[key]}
                      onChange={(e) => updateAbilityScore(key, e.target.value)}
                      className={`${inputBaseClasses} w-full h-10 px-2 text-sm text-center font-mono tabular-nums`}
                    />
                  </div>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor={idFor('notes')} className={LABEL}>Notes</label>
              <textarea
                id={idFor('notes')}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Backstory, personality traits, equipment, or anything else..."
                rows={3}
                className={`${textareaBaseClasses} w-full px-3 py-2 text-sm`}
              />
            </div>

            {manualError && <p role="alert" className="text-xs text-red-300">{manualError}</p>}

            <Button
              onClick={() => void handleManualSubmit()}
              disabled={isLoading || !name.trim()}
              className="h-11 w-full sm:w-auto sm:self-start sm:px-6"
            >
              <Icons.UserPlus className="w-4 h-4 mr-2" aria-hidden="true" />
              Add Character
            </Button>
          </fieldset>
        </div>
      )}
    </div>
  );
};
