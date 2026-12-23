
import React, { useState, useEffect, useMemo, useRef, useSyncExternalStore, useId } from 'react';
import { reconcileEntityFormData } from '../../utils/formReconciliation';
import {
  type Scene,
  type SceneType,
  type NPC,
  type Location,
  type SkillCheck,
  type Campaign,
} from '../../types/index';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { PageTitle } from '../common/PageHeader';
import { AiTextarea, inputBaseClasses } from '../common/Textarea';
import { MentionInput } from '../common/MentionInput';
import { sceneMentionTargets } from '../../services/linking/sceneLinks';
import { generateNpc } from '../../services/aiService';
import { GenerateHerePanel } from '../common/GenerateHerePanel';
import { useGenerateHere } from '../common/useGenerateHere';
import { RegenerateButton } from '../common/RegenerateButton';
import { buildEntityContext } from '../../utils/entityUtils';
import { EntityLink } from '../common/EntityLink';
import { LinkedTextWell } from '../common/LinkedTextWell';
import { fieldLabelClasses } from '../common/fieldStyles';
import { campaignService } from '../../services/campaignService';
import { TabLayout } from '../common/TabLayout';
import type { TabDefinition } from '../common/TabLayout';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { SceneResourcesPanel } from '../common/SceneResourcesPanel';
import { SceneSmartLinkBar } from '../common/SceneSmartLinkBar';
import { LinkSuggestionsPanel } from '../common/LinkSuggestionsPanel';
import type { EntityCandidate } from '../../services/linking/matchingEngine';
import { useDebouncedFieldCommit } from '../../hooks/useDebouncedFieldCommit';
import { newId } from '@/utils/newId';
import { SceneEncounterTab } from './EncounterPlanPanel';
import { SceneLeads } from './SceneLeads';

// ─── Save Status Indicator ────────────────────────────────────────────────────

const SaveStatusIndicator: React.FC = () => {
  const { saveStatus } = useSyncExternalStore(
    campaignService.subscribe,
    campaignService.getState,
  );
  const [showSaved, setShowSaved] = useState(false);

  useEffect(() => {
    if (saveStatus === 'saved') {
      setShowSaved(true);
      const t = setTimeout(() => setShowSaved(false), 2000);
      return () => clearTimeout(t);
    }
  }, [saveStatus]);

  if (saveStatus === 'saving') {
    return (
      <span className="flex items-center gap-1 text-xs text-slate-400">
        <Icons.Loader className="w-3 h-3 animate-spin" />
        Saving…
      </span>
    );
  }
  if (saveStatus === 'error') {
    return <span className="text-xs text-red-400">Save error</span>;
  }
  if (showSaved) {
    return <span className="text-xs text-slate-400 transition-opacity duration-500">Saved</span>;
  }
  return null;
};

// ─── Constants ────────────────────────────────────────────────────────────────

const sceneTypeOptions: SceneType[] = ['combat', 'social', 'exploration', 'puzzle'];

const SCENE_TABS: TabDefinition[] = [
  { id: 'narrative',    label: 'Narrative',    icon: Icons.Scenes },
  { id: 'mechanics',   label: 'Mechanics',    icon: Icons.Combat },
  { id: 'encounter',   label: 'Encounter',    icon: Icons.Combat },
  { id: 'connections', label: 'Connections',  icon: Icons.Link },
];

// ─── Props ────────────────────────────────────────────────────────────────────

interface SceneEditorProps {
  /**
   * Rendered as the live preview of an unsaved draft (chat generator, generator
   * preview dialogs, RealmChat): no page header and no Delete. The synthetic
   * `id: 'preview'` those previews use counts too.
   */
  isPreview?: boolean;
  scene: Scene;
  allNpcs: NPC[];
  allLocations: Location[];
  campaign?: Campaign;
  onUpdate: (id: string, updatedData: Partial<Scene>) => void;
  onDelete: (id: string) => void;
  isMockMode: boolean;
  campaignContext?: string;
  isActiveScene?: boolean;
  onSetActive?: (id: string | null) => void;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

// ─── Editor ───────────────────────────────────────────────────────────────────

export const SceneEditor: React.FC<SceneEditorProps> = ({
  scene,
  allNpcs,
  allLocations,
  campaign,
  onUpdate,
  onDelete,
  isMockMode,
  campaignContext,
  isActiveScene,
  onSetActive,
  onNavigate,
  isPreview = false,
}) => {
  const isDraftPreview = isPreview || scene.id === 'preview';
  const [formData, setFormData] = useState(scene);
  const [activeTab, setActiveTab] = useState('narrative');
  const npcRequest = useGenerateHere<Awaited<ReturnType<typeof generateNpc>>>(scene.id);
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<Set<string>>(new Set());
  const { confirm } = useConfirmDialog();
  const fieldIds = useId();
  const fieldId = (field: string) => `${fieldIds}-${field}`;
  const editorRef = useRef<HTMLDivElement>(null);

  // Reflow on rotation can move the focused notes completely outside this scroller.
  // Move just the editor, leaving the selection and the rest of the workspace alone.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const field = document.activeElement;
      if (!(field instanceof HTMLElement) || !editor.contains(field) || !field.matches('input,textarea,select')) return;
      const rect = field.getBoundingClientRect();
      const view = editor.getBoundingClientRect();
      if (rect.top < view.top || rect.bottom > view.bottom) {
        const inset = Math.max(0, (view.height - rect.height) / 2);
        editor.scrollTo({ top: editor.scrollTop + rect.top - view.top - inset });
      }
    });
    observer.observe(editor);
    return () => observer.disconnect();
  }, []);

  // Mirrors formData.npcIds so async handlers (e.g. NPC generation, which spans
  // an await) can read the CURRENT npcIds without a store write inside a
  // setFormData updater — React (and StrictMode double-invocation) requires
  // updaters to be pure, so `onUpdate` must never be called from inside one.
  const npcIdsRef = useRef(formData.npcIds);
  useEffect(() => {
    npcIdsRef.current = formData.npcIds;
  }, [formData.npcIds]);

  // Tracks the last `scene` prop we've reconciled against, so incoming prop
  // updates can be merged field-by-field instead of overwriting formData wholesale.
  const prevSceneRef = useRef(scene);

  // Reset to first tab and clear dismissed suggestions when the entity
  // changes (this editor is not remounted per entity)
  useEffect(() => {
    setActiveTab('narrative');
    setDismissedSuggestionIds(new Set());
  }, [scene.id]);

  useEffect(() => {
    const prevScene = prevSceneRef.current;
    if (prevScene !== scene) {
      setFormData(prev => reconcileEntityFormData(prev, prevScene, scene));
    }
    prevSceneRef.current = scene;
  }, [scene]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (formData[e.target.name as keyof Scene] !== scene[e.target.name as keyof Scene]) {
      onUpdate(scene.id, { [e.target.name]: e.target.value });
    }
  };

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const { name, value } = e.target;
    const finalValue = value === 'none' ? undefined : value;
    setFormData(prev => ({ ...prev, [name]: finalValue }));
    onUpdate(scene.id, { [name]: finalValue });
  };

  // Promotion replaces a mention with the more specific role in the same save.
  const updatePresence = (role: Partial<Pick<Scene, 'npcIds' | 'locationId'>>, promotedId?: string) => {
    const mentions = scene.mentionedEntityIds;
    const patch = promotedId && mentions?.includes(promotedId)
      ? { ...role, mentionedEntityIds: mentions.filter(id => id !== promotedId) }
      : role;
    setFormData(prev => ({ ...prev, ...patch }));
    onUpdate(scene.id, patch);
  };
  const setLocation = (locationId?: string) => updatePresence({ locationId }, locationId);
  const handleNpcToggle = (npcId: string) => {
    if (formData.npcIds.includes(npcId)) {
      updatePresence({ npcIds: formData.npcIds.filter(id => id !== npcId) });
    } else {
      updatePresence({ npcIds: [...formData.npcIds, npcId] }, npcId);
    }
  };

  const handleDelete = async () => {
    const confirmed = await confirm('Delete Scene', `Are you sure you want to delete the scene "${scene.title}"? This action cannot be undone.`, { variant: 'danger' });
    if (confirmed) {
      onDelete(scene.id);
    }
  };

  // Store writes are debounced per field and keyed to the entity id by
  // useDebouncedFieldCommit, which flushes pending edits when the edited
  // entity changes under this same mounted editor or on unmount, so text
  // typed inside the debounce window is committed to the entity it was
  // typed against (finding #70).
  const { commit: commitMentionField } = useDebouncedFieldCommit<Scene>(scene.id, onUpdate);
  // Used by MentionInput fields (onChange receives string, not event)
  const handleMentionFieldChange = (field: keyof Scene) => (value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    commitMentionField(field, value);
  };

  // Both inputs report their seeded IDs and new @ picks. The saved links can
  // also include prep references with no matching prose, or kinds outside the
  // picker. Only an explicit removal in Connections should drop one.
  const savedMentions = useMemo(
    () => sceneMentionTargets(campaign, scene.mentionedEntityIds),
    [campaign, scene.mentionedEntityIds],
  );
  // Keep GM-only titles and PC references in Connections, never in the
  // autocomplete and read-aloud text.
  const mentionCandidates = useMemo(
    () => savedMentions.filter(row => row.type !== 'secret' && row.type !== 'player-character'),
    [savedMentions],
  );
  const handleMentionedIdsChange = (ids: string[]) => {
    const saved = scene.mentionedEntityIds ?? [];
    const additions = ids.filter(id => !saved.includes(id) && !formData.npcIds.includes(id) && id !== formData.locationId);
    if (additions.length) onUpdate(scene.id, { mentionedEntityIds: [...new Set([...saved, ...additions])] });
  };
  const removeMention = (id: string) => {
    onUpdate(scene.id, { mentionedEntityIds: scene.mentionedEntityIds?.filter(saved => saved !== id) });
  };
  // A lead tied to the scene is kept beside the mentions. "Leads here" shows it.
  const toggleLead = (id: string) => {
    const saved = scene.mentionedEntityIds ?? [];
    if (saved.includes(id)) removeMention(id);
    else onUpdate(scene.id, { mentionedEntityIds: [...saved, id] });
  };

  const handleFieldRegenerate = (field: 'readAloudText' | 'gmNotes' | 'rewards') => (newValue: string) => {
    setFormData(prev => ({ ...prev, [field]: newValue }));
    onUpdate(scene.id, { [field]: newValue });
  };

  const sceneEntityContext = buildEntityContext('scene', formData);

  // Stable candidate arrays for the linking panels below. These are useMemo
  // deps (LinkSuggestionsPanel.tsx) for its matching-engine memo — building
  // fresh array literals inline on every render defeats that memo entirely,
  // so `findMatches` would re-run on every keystroke (finding #50).
  const npcCandidates = useMemo<EntityCandidate[]>(
    () => allNpcs.map((n): EntityCandidate => ({
      id: n.id,
      name: n.name,
      type: 'npc',
      ...(n.aliases?.length ? { aliases: n.aliases } : {}),
    })),
    [allNpcs],
  );
  const locationCandidates = useMemo<EntityCandidate[]>(
    () => allLocations.map((l): EntityCandidate => ({
      id: l.id,
      name: l.name,
      type: 'location',
      ...(l.aliases?.length ? { aliases: l.aliases } : {}),
    })),
    [allLocations],
  );
  const allLinkCandidates = useMemo<EntityCandidate[]>(
    () => [...npcCandidates, ...locationCandidates],
    [npcCandidates, locationCandidates],
  );

  // ── Generate NPC for Scene ─────────────────────────────────────────────────
  const npcGenerationDefaultPrompt = 'Generate an NPC for the selected scene. Give them a reason to be there and a role in the encounter.';

  const handleGenerateNpcForScene = (prompt: string) => npcRequest.generate({
    ask: signal => generateNpc(prompt, isMockMode, campaignContext, signal),
    add: (npcData) => {
      const newNpcId = campaignService.createNpc({ ...npcData, factionId: undefined, relationships: [], history: [] });
      // Derive the payload from the CURRENT npcIds via the ref (kept in sync by
      // the effect above), not the `formData` captured in this closure at click
      // time — generation takes seconds and the NPC checkbox list stays
      // interactive, so any NPC ticked while this was in flight must not be
      // dropped. `onUpdate` is called here, outside the setFormData updater, so
      // the updater itself stays a pure function of `prev` (safe under
      // StrictMode's double-invocation of updaters).
      const next = [...npcIdsRef.current, newNpcId];
      npcIdsRef.current = next;
      setFormData(prev => ({ ...prev, npcIds: next }));
      onUpdate(scene.id, { npcIds: next });
    },
    failure: 'Failed to generate NPC. Please try again.',
  });

  // ── Skill Check Handlers ───────────────────────────────────────────────────
  const handleSkillCheckChange = (id: string, field: keyof Omit<SkillCheck, 'id'>, value: string | number) => {
    const newSkillChecks = formData.skillChecks.map(sc => sc.id === id ? { ...sc, [field]: value } : sc);
    setFormData(prev => ({ ...prev, skillChecks: newSkillChecks }));
  };

  const handleSkillCheckBlur = () => {
    onUpdate(scene.id, { skillChecks: formData.skillChecks });
  };

  const handleAddSkillCheck = () => {
    const newSkillCheck: SkillCheck = { id: newId(), skill: 'Perception', dc: 10, description: '' };
    const newSkillChecks = [...formData.skillChecks, newSkillCheck];
    setFormData(prev => ({ ...prev, skillChecks: newSkillChecks }));
    onUpdate(scene.id, { skillChecks: newSkillChecks });
  };

  const handleDeleteSkillCheck = (id: string) => {
    const newSkillChecks = formData.skillChecks.filter(sc => sc.id !== id);
    setFormData(prev => ({ ...prev, skillChecks: newSkillChecks }));
    onUpdate(scene.id, { skillChecks: newSkillChecks });
  };

  return (
    <div ref={editorRef} className={isDraftPreview ? 'h-full overflow-y-auto custom-scrollbar px-4 py-4 sm:px-5' : 'p-2.5 sm:p-6 md:p-8 h-full overflow-y-auto custom-scrollbar animate-fade-in'}>
      {!isDraftPreview && (
        <header className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-2 sm:mb-6">
          <div className="min-w-0 space-y-1">
            <PageTitle eyebrow="Scene" icon="Scenes" title={formData.title || 'Untitled scene'} titleClassName="max-sm:text-2xl" />
            <SaveStatusIndicator />
          </div>
          <div className="flex flex-wrap gap-2">
            {onSetActive && (
              <Button
                variant="secondary"
                size="sm"
                aria-pressed={!!isActiveScene}
                title="The DM Coach works from the current scene. This does not start a session."
                onClick={() => onSetActive(isActiveScene ? null : scene.id)}
              >
                {isActiveScene && <Icons.Check className="mr-2 h-4 w-4" aria-hidden="true" />}
                {isActiveScene ? 'Current scene' : 'Make this the current scene'}
              </Button>
            )}
            <Button variant="danger" size="sm" onClick={handleDelete} title="Delete Scene" className="pointer-coarse:min-w-11">
              <Icons.Trash className="h-3.5 w-3.5 sm:mr-2" aria-hidden="true" />
              <span className="max-sm:sr-only">Delete Scene</span>
            </Button>
          </div>
        </header>
      )}

      {/* In a draft preview the host (chat generator, preview dialog) is the frame. */}
      <div className={isDraftPreview ? undefined : 'rounded-2xl border border-white/[0.06] bg-slate-900 p-2.5 shadow-card sm:p-6'}>
        <TabLayout tabs={SCENE_TABS} activeTab={activeTab} onTabChange={setActiveTab} phoneGrid>

          {/* ── Narrative Tab ─────────────────────────────────────────────── */}
          {activeTab === 'narrative' && (
            <div className="space-y-4 sm:space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2">
                <div>
                  <label htmlFor={fieldId('scene-title')} className={`${fieldLabelClasses} mb-1.5`}>Scene Title</label>
                  <input
                    type="text"
                    id={fieldId('scene-title')}
                    name="title"
                    value={formData.title}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    className={`${inputBaseClasses} w-full px-3 py-2`}
                  />
                </div>
                <div>
                  <label htmlFor={fieldId('scene-type')} className={`${fieldLabelClasses} mb-1.5`}>Type</label>
                  <select
                    id={fieldId('scene-type')}
                    name="type"
                    value={formData.type}
                    onChange={handleSelectChange}
                    className={`${inputBaseClasses} w-full px-3 py-2 capitalize`}
                  >
                    {sceneTypeOptions.map(t => (
                      <option key={t} value={t} className="capitalize">{t}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <div className="flex items-center">
                    <label htmlFor={fieldId('scene-readAloudText')} className={fieldLabelClasses}>Read-Aloud Text</label>
                    <RegenerateButton entityId={scene.id} fieldName="readAloudText" currentValue={formData.readAloudText} entityType="Scene" entityContext={sceneEntityContext} onRegenerate={handleFieldRegenerate('readAloudText')} isMockMode={isMockMode} campaignContext={campaignContext} />
                  </div>
                </div>
                <MentionInput
                  id={fieldId('scene-readAloudText')}
                  textareaClassName="max-h-[max(5rem,calc(100dvh-12rem))]"
                  value={formData.readAloudText}
                  onChange={handleMentionFieldChange('readAloudText')}
                  onMentionedIdsChange={handleMentionedIdsChange}
                  initialMentions={mentionCandidates}
                  rows={5}
                  placeholder="Evocative 'box text' to read to your players to set the scene. (type @ to mention entities)"
                />
              </div>
              <LinkedTextWell className="-mt-3" text={formData.readAloudText} onNavigate={onNavigate} />

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <div className="flex items-center">
                    <label htmlFor={fieldId('scene-gmNotes')} className={fieldLabelClasses}>GM Notes</label>
                    <RegenerateButton entityId={scene.id} fieldName="gmNotes" currentValue={formData.gmNotes} entityType="Scene" entityContext={sceneEntityContext} onRegenerate={handleFieldRegenerate('gmNotes')} isMockMode={isMockMode} campaignContext={campaignContext} />
                  </div>
                </div>
                <MentionInput
                  id={fieldId('scene-gmNotes')}
                  textareaClassName="max-h-[max(5rem,calc(100dvh-12rem))]"
                  value={formData.gmNotes}
                  onChange={handleMentionFieldChange('gmNotes')}
                  onMentionedIdsChange={handleMentionedIdsChange}
                  initialMentions={mentionCandidates}
                  rows={8}
                  placeholder="GM-only notes: scene goals, character motivations, potential outcomes, hidden details... (type @ to mention entities)"
                />
              </div>
            </div>
          )}

          {/* ── Mechanics Tab ─────────────────────────────────────────────── */}
          {activeTab === 'mechanics' && (
            <div className="space-y-6">
              {/* Skill Checks */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className={fieldLabelClasses}>Skill Checks</label>
                  <Button size="sm" variant="ghost" onClick={handleAddSkillCheck}>
                    <Icons.Plus className="w-3 h-3 mr-1.5" /> Add Check
                  </Button>
                </div>
                <div className="space-y-2">
                  {/* Below `sm` a check is two lines — skill, DC and delete on the
                      first, the description under them (`grid-flow-row-dense`
                      back-fills the delete into row one); from `sm` it is one row. */}
                  {formData.skillChecks?.map(sc => (
                    <div
                      key={sc.id}
                      className="grid grid-flow-row-dense grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] p-2 sm:grid-flow-row sm:grid-cols-[minmax(0,11rem)_auto_minmax(0,1fr)_auto]"
                    >
                      <input
                        type="text"
                        placeholder="Skill"
                        aria-label="Skill"
                        value={sc.skill}
                        onChange={(e) => handleSkillCheckChange(sc.id, 'skill', e.target.value)}
                        onBlur={handleSkillCheckBlur}
                        className={`${inputBaseClasses} min-h-10 w-full min-w-0 px-2.5 py-1.5 text-sm sm:min-h-0`}
                      />
                      <label className="flex items-center gap-1.5 text-sm text-slate-400">
                        <span>DC</span>
                        <input
                          type="number"
                          min={0}
                          value={sc.dc}
                          onChange={(e) => handleSkillCheckChange(sc.id, 'dc', parseInt(e.target.value, 10) || 0)}
                          onBlur={handleSkillCheckBlur}
                          className={`${inputBaseClasses} min-h-10 w-16 px-2 py-1.5 text-sm tabular-nums sm:min-h-0`}
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="Description of the check"
                        aria-label="Check description"
                        value={sc.description}
                        onChange={(e) => handleSkillCheckChange(sc.id, 'description', e.target.value)}
                        onBlur={handleSkillCheckBlur}
                        className={`${inputBaseClasses} col-span-3 min-h-10 w-full min-w-0 px-2.5 py-1.5 text-sm sm:col-span-1 sm:min-h-0`}
                      />
                      <Button
                        variant="icon"
                        onClick={() => handleDeleteSkillCheck(sc.id)}
                        className="h-10 w-10 text-slate-400 hover:text-red-300 sm:h-8 sm:w-8"
                        aria-label="Delete skill check"
                        title="Delete skill check"
                      >
                        <Icons.Trash className="w-4 h-4" />
                      </Button>
                    </div>
                  ))}
                  {(!formData.skillChecks || formData.skillChecks.length === 0) && (
                    <p className="text-sm text-slate-400 italic">No skill checks yet — add one when the scene hinges on a roll.</p>
                  )}
                </div>
              </div>

              {/* Rewards */}
              <AiTextarea
                label="Rewards"
                name="rewards"
                value={formData.rewards}
                onChange={handleChange}
                onBlur={handleBlur}
                rows={3}
                placeholder="Loot, treasure, gold, experience points, or other rewards."
                regenerateButton={<RegenerateButton entityId={scene.id} fieldName="rewards" currentValue={formData.rewards} entityType="Scene" entityContext={sceneEntityContext} onRegenerate={handleFieldRegenerate('rewards')} isMockMode={isMockMode} campaignContext={campaignContext} />}
              />
            </div>
          )}

          {/* ── Encounter Tab ─────────────────────────────────────────────── */}
          <SceneEncounterTab activeTab={activeTab} formData={formData} npcs={allNpcs} heroes={campaign?.playerCharacters} setFormData={setFormData} commit={commitMentionField} />

          {/* ── Connections Tab ───────────────────────────────────────────── */}
          {activeTab === 'connections' && (
            <div className="space-y-6">
              {/* Location */}
              <div>
                <label className={`${fieldLabelClasses} mb-1.5`}>Location</label>
                <select
                  name="locationId"
                  value={formData.locationId || 'none'}
                  onChange={e => setLocation(e.target.value === 'none' ? undefined : e.target.value)}
                  className={`${inputBaseClasses} w-full px-3 py-2`}
                >
                  <option value="none">-- None --</option>
                  {allLocations.map(loc => (
                    <option key={loc.id} value={loc.id}>{loc.name}</option>
                  ))}
                </select>
                {formData.locationId && onNavigate && (
                  <div className="mt-1.5">
                    <EntityLink
                      entityType="location"
                      entityId={formData.locationId}
                      label={allLocations.find(l => l.id === formData.locationId)?.name}
                      onNavigate={onNavigate}
                    />
                  </div>
                )}
              </div>

              <SceneLeads key={scene.id} campaign={campaign} scene={scene} onToggle={toggleLead} onNavigate={onNavigate} />

              <SceneMentions mentions={savedMentions.filter(({ type }) => type !== 'secret')} onNavigate={onNavigate} onRemove={removeMention} />

              {/* Smart Link Bar — detects unlinked entity mentions in scene text */}
              <SceneSmartLinkBar
                readAloudText={formData.readAloudText}
                gmNotes={formData.gmNotes}
                currentNpcIds={formData.npcIds}
                currentLocationId={formData.locationId ?? null}
                mentionedEntityIds={scene.mentionedEntityIds}
                allNpcs={npcCandidates}
                allLocations={locationCandidates}
                onAddNpc={handleNpcToggle}
                onSetLocation={setLocation}
              />

              {/* Link Suggestions Panel — broader entity suggestions with user review */}
              <LinkSuggestionsPanel
                textFields={[formData.readAloudText, formData.gmNotes]}
                linkedNpcIds={formData.npcIds}
                linkedLocationId={formData.locationId ?? null}
                mentionedEntityIds={scene.mentionedEntityIds}
                allCandidates={allLinkCandidates}
                onAccept={(entityId, action) => {
                  const npcMatch = allNpcs.find(n => n.id === entityId);
                  if (npcMatch) {
                    handleNpcToggle(entityId);
                    return;
                  }
                  const locationMatch = allLocations.find(l => l.id === entityId);
                  if (locationMatch) {
                    setLocation(entityId);
                    return;
                  }
                  // Generic fallback: log unhandled action for future entity types
                  console.warn('[LinkSuggestionsPanel] Unhandled accept action:', action, entityId);
                }}
                onDismiss={(entityId) => {
                  setDismissedSuggestionIds(prev => new Set([...prev, entityId]));
                }}
                onNavigate={onNavigate}
                dismissedIds={dismissedSuggestionIds}
              />

              {/* NPCs Involved */}
              <div>
                <div className="flex flex-wrap justify-between items-center gap-2 mb-1.5">
                  <label className={fieldLabelClasses}>NPCs Involved</label>
                  <GenerateHerePanel
                    buttonLabel="Generate NPC for this scene"
                    defaultPrompt={npcGenerationDefaultPrompt}
                    isGenerating={npcRequest.isGenerating}
                    onCancel={npcRequest.cancel}
                    onGenerate={handleGenerateNpcForScene}
                  />
                </div>
                {npcRequest.error && (
                  <p role="alert" className="text-xs text-red-400 mb-1.5">{npcRequest.error}</p>
                )}
                <div className="max-h-60 overflow-y-auto rounded-xl border border-white/[0.07] bg-slate-950/40 p-1.5 space-y-0.5 custom-scrollbar">
                  {allNpcs.length > 0 ? allNpcs.map(npc => (
                    <label key={npc.id} className="flex min-h-10 items-center rounded-lg px-2 py-1.5 text-sm text-slate-300 select-none transition-colors hover:bg-white/[0.04] md:min-h-0">
                      <input
                        type="checkbox"
                        checked={formData.npcIds.includes(npc.id)}
                        onChange={() => handleNpcToggle(npc.id)}
                        className="h-4 w-4 mr-3 flex-shrink-0"
                      />
                      {formData.npcIds.includes(npc.id) && onNavigate ? (
                        <EntityLink
                          entityType="npc"
                          entityId={npc.id}
                          label={npc.name}
                          onNavigate={onNavigate}
                        />
                      ) : npc.name}
                    </label>
                  )) : <p className="px-2 py-1.5 text-sm text-slate-400 italic">No NPCs in this campaign yet — generate one for this scene above.</p>}
                </div>
              </div>

              {/* Scene Resources Panel */}
              {campaign && (
                <SceneResourcesPanel
                  npcIds={formData.npcIds}
                  locationId={formData.locationId}
                  campaign={campaign}
                  onNavigate={onNavigate}
                />
              )}
            </div>
          )}

        </TabLayout>
      </div>
    </div>
  );
};

function SceneMentions({ mentions, onNavigate, onRemove }: {
  mentions: ReturnType<typeof sceneMentionTargets>;
  onNavigate: SceneEditorProps['onNavigate'];
  onRemove: (id: string) => void;
}) {
  if (!mentions.length) return null;
  return (
    <section aria-label="Mentions">
      <h3 className={fieldLabelClasses}>Mentions</h3>
      <p className="text-sm text-slate-400">Removing a link keeps your scene text intact.</p>
      <ul>
        {mentions.map(({ id, name, type }) => (
          <li key={id} className="flex items-center justify-between gap-2 text-sm text-slate-300">
            <span className="min-w-0 break-words">
              {onNavigate
                ? <EntityLink entityType={type} entityId={id} label={name} onNavigate={onNavigate} />
                : name}
              <span className="ml-2 text-xs text-slate-400">{type}</span>
            </span>
            <Button type="button" variant="ghost" size="sm" aria-label={`Remove mention of ${name}`} onClick={() => onRemove(id)}>
              Remove
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
