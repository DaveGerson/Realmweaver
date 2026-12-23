/**
 * The page for one player character: the 5.5e sheet when its build reads, a notice when the stored build cannot be
 * read, and the older editor when there is no build. Open it when a PC page shows the wrong view.
 *
 */

import type { SheetSection } from '@/components/characterLibrary/catalog';
import React, { useState, useEffect, useMemo, useRef, useId } from 'react';
import { reconcileEntityFormData } from '../../utils/formReconciliation';
import type { PlayerCharacter, AbilityScores } from '../../types/index';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { PageTitle } from '../common/PageHeader';
import { BacklinksPanel } from '../common/BacklinksPanel';
import { inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { createDefaultPlayerCharacter, normalizePlayerCharacter } from '../../utils/entityUtils';
import { StoryProfileEditor, type StoryEntityChoice } from './StoryProfileEditor';
import { PcPortraitSection } from './PcPortraitSection';
import { SaveStatusIndicator } from './SaveStatusIndicator';
import { manualBuild } from '../../utils/build5e/manualBuild';
import { readBuild } from '../../utils/build5e/readBuild';
import { SystemSheets } from './SystemSheets';
import { StoryTab } from './characterSheet/StoryTab';
import { CharacterSheet5e } from './characterSheet/CharacterSheet5e';
import { ReimportSheetDialog, type ReimportSheetStore } from './characterSheet/ReimportSheetDialog';
import { UnreadableBuildNotice } from './characterSheet/UnreadableBuildNotice';
import type { PdfOutcome, ReadPdfPages } from '../generators/manifestImport/readPdfFile';

// ─── Look ─────────────────────────────────────────────────────────────────────

/** A raised section card. */
const PANEL = 'surface-card rounded-xl p-4 md:p-5';
/** A section title: Literata, primary ink. */
const PANEL_TITLE = 'font-serif text-lg font-semibold text-slate-100';

/** Proficiency chips: teal (the PC accent) for proficient, gold for expertise. */
const PROFICIENCY_CLASSES: Record<string, string> = {
  proficient: 'border border-teal-400/30 bg-teal-400/10 text-teal-200',
  expertise: 'border border-amber-300/35 bg-amber-400/10 text-amber-200',
};

// ─── Props ────────────────────────────────────────────────────────────────────

interface PlayerCharacterEditorProps {
  pc: PlayerCharacter;
  /** Embedded sheet editing keeps navigation and destructive management outside the dialog. */
  embedded?: boolean;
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

// ─── Editor ───────────────────────────────────────────────────────────────────

const LegacyPlayerCharacterEditor: React.FC<PlayerCharacterEditorProps> = ({ pc, onUpdate, onDelete, onNavigate, localEntities = [], embedded = false }) => {
  // `pc` may be an already-persisted PC that predates defensive normalization
  // (e.g. an AI-parsed sheet whose model response omitted required nested
  // fields — see finding #63/#34). Normalize once here so every read below
  // (classes/attributes/skills/characterSocial) can assume the full shape.
  const [formData, setFormData] = useState(() => normalizePlayerCharacter(pc));
  const [showEditStats, setShowEditStats] = useState(false);
  const { confirm } = useConfirmDialog();
  const uid = useId();

  // Tracks the last raw `pc` prop AND the normalized value we reconciled
  // against, so incoming prop updates can be merged field-by-field instead of
  // overwriting formData wholesale (see reconcileEntityFormData's docstring).
  const prevPcRef = useRef(pc);
  const prevNormalizedRef = useRef(formData);

  useEffect(() => {
    const prevPc = prevPcRef.current;
    if (prevPc !== pc) {
      const normalizedIncoming = normalizePlayerCharacter(pc);
      setFormData(prev => reconcileEntityFormData(prev, prevNormalizedRef.current, normalizedIncoming));
      prevNormalizedRef.current = normalizedIncoming;
    }
    prevPcRef.current = pc;
  }, [pc]);

  const handleDelete = async () => {
    const confirmed = await confirm('Delete Character', `Are you sure you want to delete ${formData.characterSocial.characterName || pc.playerName || 'this character'}?`, { variant: 'danger' });
    if (confirmed) {
      onDelete(pc.id);
    }
  };

  // ── Social trait handlers ──────────────────────────────────────────────────

  const handleSocialChange = (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      characterSocial: { ...prev.characterSocial, [name]: value },
    }));
  };

  const handleSocialBlur = (e: React.FocusEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    const { name } = e.target;
    if (formData.characterSocial[name as keyof typeof formData.characterSocial] !==
        pc.characterSocial?.[name as keyof typeof pc.characterSocial]) {
      onUpdate(pc.id, { characterSocial: formData.characterSocial });
    }
  };

  // ── Ability score handlers ─────────────────────────────────────────────────

  const handleAbilityChange = (ability: keyof AbilityScores, raw: string) => {
    const value = parseInt(raw, 10);
    if (isNaN(value)) return;
    setFormData(prev => ({
      ...prev,
      characterStatistics: {
        ...prev.characterStatistics,
        attributes: { ...prev.characterStatistics.attributes, [ability]: value },
      },
    }));
  };

  const handleAbilityBlur = () => {
    onUpdate(pc.id, { characterStatistics: formData.characterStatistics });
  };

  // ── Player flags (Table Pulse) ─────────────────────────────────────────────
  // Free text, one appetite per line — deliberately not a fancier chip-input
  // widget (lazy-dm-research.md §4.3 "Table Pulse"). `formData.playerFlags`
  // mirrors NoteEditor's `tags` convention: onChange keeps the raw per-line
  // split (so a fresh blank line the DM is about to type into doesn't vanish
  // out from under them mid-edit); trimming and blank-line removal happen on
  // commit. An emptied-out textarea commits `undefined`, not `[]`, so a PC
  // nobody has annotated stays exactly as unset as one that was never
  // touched — this is never a gap to flag or a field to require.
  const handlePlayerFlagsChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const lines = e.target.value.split('\n');
    setFormData(prev => ({ ...prev, playerFlags: lines }));
  };

  const handlePlayerFlagsBlur = () => {
    const cleaned = (formData.playerFlags ?? []).map(line => line.trim()).filter(Boolean);
    const nextFlags = cleaned.length > 0 ? cleaned : undefined;
    setFormData(prev => ({ ...prev, playerFlags: nextFlags }));
    // `pc` is the raw prop (formData is the normalised copy), so tolerate a
    // non-array here too.
    const committed = Array.isArray(pc.playerFlags) ? pc.playerFlags : [];
    if (committed.join('\n') !== cleaned.join('\n')) {
      onUpdate(pc.id, { playerFlags: nextFlags });
    }
  };

  const getModifier = (score: number) => {
    const mod = Math.floor((score - 10) / 2);
    return mod >= 0 ? `+${mod}` : `${mod}`;
  };

  const actions = formData.characterStatistics.actions ?? [];
  const specialActions = formData.characterStatistics.specialActions ?? [];
  const hasActions = actions.length > 0 || specialActions.length > 0;

  return (
    <div className="p-6 md:p-8 h-full overflow-y-auto custom-scrollbar space-y-8 animate-fade-in">
      <header className="flex flex-wrap justify-between items-start gap-4">
        <div className="space-y-1 min-w-0">
          <div>
            <PageTitle eyebrow="Player character" icon="PlayerCharacters" title={formData.characterSocial.characterName} />
            <p className="mt-1.5 text-slate-400">{formData.characterSocial.species} {formData.characterStatistics.classes.charClass} {formData.characterStatistics.classes.level}</p>
          </div>
          <SaveStatusIndicator />
        </div>
        {!embedded && <Button variant="danger" size="sm" onClick={handleDelete}>
          <Icons.Trash className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
          Delete Character
        </Button>}
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Stats & Skills */}
        <div className="lg:col-span-1 space-y-6">
          {/* Ability Scores */}
          <section className={PANEL}>
            <div className="flex justify-between items-center mb-3">
              <h3 className={PANEL_TITLE}>Ability Scores</h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowEditStats(v => !v)}
              >
                <Icons.Edit className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                {showEditStats ? 'Done' : 'Edit'}
              </Button>
            </div>
            <div className="grid grid-cols-3 gap-2.5 text-center">
              {(Object.entries(formData.characterStatistics.attributes) as [keyof AbilityScores, number][]).map(([ability, score]) => (
                <div key={ability} className="rounded-lg border border-white/[0.07] bg-slate-950/50 px-1.5 py-2">
                  <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{ability.substring(0, 3)}</div>
                  {showEditStats ? (
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={score}
                      onChange={e => handleAbilityChange(ability, e.target.value)}
                      onBlur={handleAbilityBlur}
                      aria-label={`${ability.charAt(0).toUpperCase()}${ability.slice(1)} score`}
                      className={`${inputBaseClasses} mt-1 w-full h-10 px-1 text-center font-mono text-lg font-semibold tabular-nums`}
                    />
                  ) : (
                    <div className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-slate-50">{score}</div>
                  )}
                  <div className="font-mono text-sm tabular-nums text-amber-300">{getModifier(score)}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Skills */}
          <section className={PANEL}>
            <h3 className={`${PANEL_TITLE} mb-3`}>Skills</h3>
            <div className="space-y-0.5 text-sm">
              {Object.entries(formData.characterStatistics.skills).map(([skill, proficiency]) => (
                <div key={skill} className="flex justify-between items-center gap-2 rounded-md px-1.5 py-1 hover:bg-white/[0.03]">
                  <span className="text-slate-300 capitalize">{skill.replace(/_/g, ' ')}</span>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${PROFICIENCY_CLASSES[proficiency] ?? 'text-slate-500'}`}>{proficiency}</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right Column: Social & Backstory */}
        <div className="lg:col-span-2 space-y-6">
          {/* Player flags (Table Pulse) — optional, never a nag */}
          <section className={PANEL}>
            <h3 className={`${PANEL_TITLE} mb-1`}>What This Player Wants More Of</h3>
            <p className="text-sm leading-relaxed text-slate-400 mb-3">
              Optional. Jot down what you've noticed this player wants more of — one line each, in your own words. Think Robin Laws' player types if that's a useful lens (the Tactician wants tough fights, the Storyteller wants worldbuilding) — but there's no list to fill in, just what you'd say out loud.
            </p>
            <textarea
              name="playerFlags"
              value={(formData.playerFlags ?? []).join('\n')}
              onChange={handlePlayerFlagsChange}
              onBlur={handlePlayerFlagsBlur}
              rows={4}
              placeholder={'e.g.\nwants more tactical combat\ncame for the mystery, not the fighting\nloves it when NPCs remember them'}
              aria-label="What this player wants more of"
              className={`${textareaBaseClasses} w-full px-3 py-2 text-sm leading-relaxed`}
            />
          </section>

          {/* Social Traits — now editable */}
          <section className={PANEL}>
            <h3 className={`${PANEL_TITLE} mb-3`}>Social Traits</h3>
            <div className="space-y-4">
              {(
                [
                  { name: 'personality', label: 'Personality' },
                  { name: 'ideals', label: 'Ideals' },
                  { name: 'bonds', label: 'Bonds' },
                  { name: 'flaws', label: 'Flaws' },
                ] as { name: keyof typeof formData.characterSocial; label: string }[]
              ).map(({ name, label }) => (
                <div key={name}>
                  <label htmlFor={`${uid}-${name}`} className="block text-[11px] text-slate-400 font-semibold uppercase tracking-[0.12em] mb-1.5">{label}</label>
                  <textarea
                    id={`${uid}-${name}`}
                    name={name}
                    value={formData.characterSocial[name] as string}
                    onChange={handleSocialChange}
                    onBlur={handleSocialBlur}
                    rows={2}
                    className={`${textareaBaseClasses} w-full px-3 py-2 text-sm leading-relaxed`}
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Backstory — now editable */}
          <section className={PANEL}>
            <h3 className={`${PANEL_TITLE} mb-3`}>
              <label htmlFor={`${uid}-backstory`}>Backstory</label>
            </h3>
            <textarea
              id={`${uid}-backstory`}
              name="backstory"
              value={formData.characterSocial.backstory}
              onChange={handleSocialChange}
              onBlur={handleSocialBlur}
              rows={8}
              className={`${textareaBaseClasses} w-full px-3 py-2 text-sm leading-relaxed`}
            />
          </section>

          <StoryProfileEditor
            key={pc.id}
            profile={formData.storyProfile}
            seed={formData.characterSocial}
            localEntities={localEntities}
            onChange={(storyProfile) => {
              if (storyProfile) {
                setFormData(prev => ({ ...prev, storyProfile }));
              } else {
                setFormData(prev => {
                  const next = { ...prev };
                  delete next.storyProfile;
                  return next;
                });
              }
              onUpdate(pc.id, { storyProfile });
            }}
          />

          {/* Actions & Features — read-only display */}
          <section className={PANEL}>
            <h3 className={`${PANEL_TITLE} mb-2`}>Actions & Features</h3>
            {hasActions ? (
              <ul className="text-sm text-slate-300 space-y-1 list-disc list-inside marker:text-slate-500">
                {actions.map((action, i) => <li key={`a-${i}`}>{action}</li>)}
                {specialActions.map((action, i) => <li key={`s-${i}`}>{action}</li>)}
              </ul>
            ) : (
              <p className="text-sm italic leading-relaxed text-slate-400">
                Nothing listed yet. Import this character's sheet and their attacks, spells and class features gather here.
              </p>
            )}
          </section>
        </div>
      </div>

      {/* Backlinks Panel */}
      {!embedded && <BacklinksPanel entityId={pc.id} entityType="player-character" onNavigate={onNavigate} />}
    </div>
  );
};

/**
 * A PC whose `mechanicalBuild` reads opens the 5.5e sheet; one with no build keeps this editor; one
 * with a stored build the page cannot read gets a notice (never this editor, which would show blank
 * statistics and invite edits over the real ones). The host stores the build unchecked, so it is
 * read here, defensively, every time it changes.
 */
export const PlayerCharacterEditor: React.FC<PlayerCharacterEditorProps> = (props) => {
  const { pc } = props;
  const [legacyReimportOpen, setLegacyReimportOpen] = useState(false);
  const stored = pc.mechanicalBuild;
  const hasStoredBuild = stored !== undefined && stored !== null;
  const build = useMemo(() => (hasStoredBuild ? readBuild(stored) : null), [hasStoredBuild, stored]);

  if (!hasStoredBuild && pc.nativeSheets && Object.keys(pc.nativeSheets).length) {
    return <IndependentCharacter key={pc.id} {...props} />;
  }
  if (!hasStoredBuild) return <>
    <section aria-label="Complete character sheet" className="m-4 rounded-xl border border-teal-300/20 bg-teal-300/[0.04] p-4">
      <h3 className="font-serif text-lg text-slate-100">Make this a full playable sheet</h3>
      <p className="mt-1 mb-3 text-sm text-slate-300">Keep the details you have and open the full editor for HP, armor class, attacks, spells and equipment.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => props.onUpdate(pc.id, { mechanicalBuild: manualBuild(pc) })}>Upgrade to full sheet</Button>
        <Button variant="secondary" onClick={() => setLegacyReimportOpen(true)}>
          <Icons.Advanced className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
          Update / Level Up Sheet
        </Button>
      </div>
    </section>
    <div className="mx-4">
      <PcPortraitSection pc={pc} onUpdate={props.onUpdate} />
    </div>
    <LegacyPlayerCharacterEditor {...props} />
    <ReimportSheetDialog
      isOpen={legacyReimportOpen}
      pc={pc}
      documentId={props.documentId}
      onClose={() => setLegacyReimportOpen(false)}
      onUpdate={props.onUpdate}
      readPdfPages={props.readPdfPages}
      importPdf={props.importPdf}
      store={props.reimportStore}
    />
  </>;
  if (!build) return <UnreadableCharacter {...props} />;
  return <CharacterSheet5e key={pc.id} {...props} build={build} />;
};

function UnreadableCharacter(props: PlayerCharacterEditorProps) {
  const { pc } = props;
  return <>
    {props.embedded
      ? <p role="status" className="p-5 text-sm text-amber-200">This saved sheet cannot be read. Import a current character sheet from Party &amp; Characters to repair it. The saved character has not been changed.</p>
      : (
        <UnreadableBuildNotice
          pc={pc}
          documentId={props.documentId}
          onUpdate={props.onUpdate}
          onDelete={props.onDelete}
          readPdfPages={props.readPdfPages}
          importPdf={props.importPdf}
          reimportStore={props.reimportStore}
        />
      )}
    {pc.nativeSheets && Object.keys(pc.nativeSheets).length > 0 && <div className="p-4">
      <SystemSheets pc={pc} onUpdate={props.onUpdate} initialSystem={props.initialSection} />
    </div>}
  </>;
}

/** A native-only character has no D&D numbers until the player starts that sheet. */
function IndependentCharacter({pc,onUpdate,localEntities=[],embedded,onDelete,initialSection}:PlayerCharacterEditorProps) {
  const { confirm } = useConfirmDialog();
  async function remove() {
    if (await confirm('Delete Character', 'Delete this character and all their sheets?', {variant:'danger'})) onDelete(pc.id);
  }
  return <div className="h-full space-y-5 overflow-y-auto p-4 sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-serif text-2xl text-slate-100">{pc.characterSocial.characterName}</h2>
      {!embedded && <Button variant="danger" size="sm" onClick={()=>void remove()}>Delete Character</Button>}
    </header>
    <details className="space-y-4" open={initialSection === 'story' || undefined}>
      <summary className="cursor-pointer py-3 text-amber-200">Identity and story</summary>
      <StoryTab pc={pc} localEntities={localEntities} onUpdate={onUpdate} />
    </details>
    <SystemSheets pc={pc} onUpdate={onUpdate} initialSystem={initialSection} />
    <div className="space-y-2 rounded-xl border border-white/10 p-4 text-sm text-slate-300">
      <p>To play D&amp;D, start a separate 2024 sheet. Enter its class, scores, HP and armor class. You can return here from Other systems.</p>
      <Button variant="secondary" onClick={()=>onUpdate(pc.id,{mechanicalBuild:manualBuild(createDefaultPlayerCharacter())})}>Add D&amp;D 2024 sheet</Button>
    </div>
  </div>;
}
