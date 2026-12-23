
import React, { useState, useEffect, useId } from 'react';
import type {
  NPC,
  Faction,
  EntityRelationship,
  Campaign,
  PlayerCharacter,
  StatBlock5e,
} from '../../types/index';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { PageTitle } from '../common/PageHeader';
import { AiTextarea, inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import { fieldLabelClasses } from '../common/fieldStyles';
import { MentionInput } from '../common/MentionInput';
import { EntityHistoryManager } from '../common/EntityHistoryManager';
import { RegenerateButton } from '../common/RegenerateButton';
import { buildEntityContext } from '../../utils/entityUtils';
import { EntityLink } from '../common/EntityLink';
import { LinkedTextWell } from '../common/LinkedTextWell';
import { campaignService } from '../../services/campaignService';
import { BacklinksPanel } from '../common/BacklinksPanel';
import { TabLayout } from '../common/TabLayout';
import type { TabDefinition } from '../common/TabLayout';
import { useAiRequest } from '../../hooks/useAiRequest';
import { generateNpcStatBlock } from '../../services/aiService';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { newId } from '@/utils/newId';
import { safePortraitUrl } from '@/utils/portraitUrl';
import { LIFE_BADGE, readLifeStatus } from '@/utils/npcLife';
import { EntityAliasesField } from './EntityAliasesField';
import { PicturePicker } from './PicturePicker';
import { StatBlockEditor } from './StatBlockEditor';
import { CreatureRecordSwitch, npcStartTab } from './npc/CreatureRecordSwitch';
import { useRecordDraft } from './record/useRecordDraft';

function formatStatBlockError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return 'Couldn’t build a 5.5e stat block right now. Try again.';
}

const NPC_TABS: TabDefinition[] = [
  { id: 'identity',     label: 'Identity',      icon: Icons.NPCs },
  { id: 'personality',  label: 'Personality',   icon: Icons.Chat },
  { id: 'stats',        label: 'Stats & Combat', icon: Icons.Combat },
  { id: 'connections',  label: 'Connections',   icon: Icons.Link },
];

function NpcHeader({
  formData,
  factions,
  recordedLife,
  onDelete,
}: {
  formData: NPC;
  factions: Faction[];
  recordedLife: ReturnType<typeof readLifeStatus>;
  onDelete: () => void;
}) {
  const portraitSrc = safePortraitUrl(formData.portraitUrl);
  const factionName = formData.factionId
    ? factions.find((faction) => faction.id === formData.factionId)?.name ?? 'an unlisted faction'
    : null;
  return (
    <header className="flex flex-wrap justify-between items-start gap-x-4 gap-y-3 mb-6">
      <div className="flex items-start gap-4">
        {portraitSrc && (
          <img
            src={portraitSrc}
            alt={`${formData.name || 'NPC'} portrait`}
            className="h-16 w-16 shrink-0 rounded-xl border border-white/15 bg-slate-900 aspect-square object-cover object-[50%_20%]"
          />
        )}
        <div className="space-y-2">
          <PageTitle eyebrow="NPC" icon="NPCs" title={formData.name || 'Unnamed NPC'} />
          <p className="text-sm text-slate-400">
            {factionName ? `Member of ${factionName}` : 'No faction assigned'}
          </p>
          {recordedLife && (
            <div className="space-y-1">
              <p className="inline-flex rounded-full border border-slate-500/40 bg-slate-800/70 px-2 py-0.5 text-xs text-slate-200">
                {LIFE_BADGE[recordedLife]}
              </p>
            </div>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="danger" size="sm" onClick={onDelete}>
          <Icons.Trash className="w-3.5 h-3.5 mr-2" />
          Delete NPC
        </Button>
      </div>
    </header>
  );
}

interface NpcEditorProps {
  /**
   * Rendered as the live preview of an unsaved draft (chat generator, generator preview dialogs, RealmChat): no
   * page title of its own, no Delete, and nothing that needs a saved person. The synthetic `id: 'preview'` those
   * previews use counts too.
   */
  isPreview?: boolean;
  npc: NPC;
  factions: Faction[];
  allNpcs?: NPC[];
  playerCharacters?: PlayerCharacter[];
  campaign?: Campaign;
  onUpdate: (id: string, updatedData: Partial<NPC>) => void;
  onDelete: (id: string) => void;
  isMockMode: boolean;
  campaignContext?: string;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

/** The text fields that take `@` mentions. */
const MENTION_FIELDS = ['description', 'traits', 'motivations', 'secrets', 'backstory'] as const;

export const NpcEditor: React.FC<NpcEditorProps> = ({
  npc,
  factions,
  allNpcs = [],
  playerCharacters = [],
  campaign: campaignProp,
  onUpdate,
  onDelete,
  isMockMode,
  campaignContext,
  onNavigate,
  isPreview = false,
}) => {
  const isDraftPreview = isPreview || npc.id === 'preview';
  const recordedLife = readLifeStatus(npc.lifeStatus);
  const draft = useRecordDraft<NPC>({ record: npc, onUpdate, campaign: campaignProp, mentionFields: MENTION_FIELDS });
  const { form: formData, mentionCandidates, onMentionedIds: handleMentionedIdsChange } = draft;
  const [activeTab, setActiveTab] = useState(npcStartTab(npc));
  const statBlockReq = useAiRequest<StatBlock5e>();
  const [statBlockErrorNpcId, setStatBlockErrorNpcId] = useState<string | null>(null);
  const { confirm } = useConfirmDialog();
  // Each label names its box (`htmlFor`), so a screen reader, and a test, find the box by its label.
  const fieldIds = useId();
  const fieldId = (field: string) => `${fieldIds}-${field}`;

  // Reset to first tab and cancel any in-flight stat-block build when the entity changes
  useEffect(() => {
    // Only another record moves the tab; marking or unmarking this one (the switch on the stat tab) leaves the GM
    // where they are.
    setActiveTab(npcStartTab(npc));
    statBlockReq.cancel();
    setStatBlockErrorNpcId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [npc.id, statBlockReq.cancel]);

  const handleBuildStatBlock = async () => {
    if (!campaignProp || isDraftPreview || statBlockReq.isLoading) return;
    const docId = campaignProp.id;
    const targetNpcId = npc.id;
    setStatBlockErrorNpcId(targetNpcId);
    const outcome = await statBlockReq.run((signal) => generateNpcStatBlock(formData, isMockMode, campaignContext, signal));
    if (outcome.status !== 'success') return;
    const nextStatBlock = outcome.data;
    draft.hold({ statBlock: nextStatBlock });
    campaignService.inDocument(docId, () => onUpdate(targetNpcId, { statBlock: nextStatBlock }));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    draft.hold({ [name]: value });
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (formData[e.target.name as keyof NPC] !== npc[e.target.name as keyof NPC]) {
        onUpdate(npc.id, { [e.target.name]: e.target.value });
    }
  };

  const handleFactionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const { name, value } = e.target;
    const newFactionId = value === "none" ? undefined : value;
    draft.writeNow({ [name]: newFactionId });
  };

  const handleDelete = async () => {
    const confirmed = await confirm('Delete NPC', `Are you sure you want to delete ${npc.name}? This action cannot be undone.`, { variant: 'danger' });
    if (confirmed) {
      onDelete(npc.id);
    }
  }

  const handleFieldRegenerate = (field: keyof Omit<NPC, 'id' | 'factionId' | 'knowsPlayerHistory' | 'relationships' | 'history'>) => (newValue: string) => {
    draft.writeNow({ [field]: newValue });
  };

  const npcEntityContext = buildEntityContext('npc', formData, { factions });

  // --- Relationship Handlers ---
  const handleAddRelationship = () => {
    const newRel: EntityRelationship = { id: newId(), targetId: '', relationType: '', description: '' };
    const newRelationships = [...(formData.relationships || []), newRel];
    draft.writeNow({ relationships: newRelationships });
  };

  const handleRelationshipChange = (index: number, field: keyof EntityRelationship, value: string) => {
    const newRelationships = [...(formData.relationships || [])];
    newRelationships[index] = { ...newRelationships[index], [field]: value };
    draft.hold({ relationships: newRelationships });
  };

  const handleRelationshipBlur = () => {
    onUpdate(npc.id, { relationships: formData.relationships });
  };

  const handleDeleteRelationship = (index: number) => {
    const newRelationships = (formData.relationships || []).filter((_, i) => i !== index);
    draft.writeNow({ relationships: newRelationships });
  };

  const possibleTargets = [
      ...playerCharacters.map(pc => ({ id: pc.id, name: `${pc.characterSocial.characterName} (PC)` })),
      ...allNpcs.filter(n => n.id !== npc.id).map(n => ({ id: n.id, name: n.name }))
  ];

  return (
    <div className={isDraftPreview ? 'h-full overflow-y-auto custom-scrollbar px-4 py-4 sm:px-5' : 'p-4 sm:p-6 md:p-8 h-full overflow-y-auto custom-scrollbar animate-fade-in'}>
      {!isDraftPreview && (
        <NpcHeader
          formData={formData}
          factions={factions}
          recordedLife={recordedLife}
          onDelete={handleDelete}
        />
      )}

      {/* In a draft preview the host (chat generator, preview dialog) is the frame. */}
      <div className={isDraftPreview ? undefined : 'max-w-6xl'}>
        <TabLayout tabs={NPC_TABS} activeTab={activeTab} onTabChange={setActiveTab} label="NPC editor sections">

          {/* Identity Tab */}
          {activeTab === 'identity' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Name */}
                <div>
                  <label htmlFor={fieldId('name')} className={`${fieldLabelClasses} mb-1.5`}>NPC Name</label>
                  <input
                    id={fieldId('name')}
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    className={`${inputBaseClasses} w-full px-3 py-2`}
                  />
                </div>
                {/* Faction */}
                <div>
                    <label htmlFor={fieldId('faction')} className={`${fieldLabelClasses} mb-1.5`}>Faction</label>
                    <select
                        id={fieldId('faction')}
                        name="factionId"
                        value={formData.factionId || "none"}
                        onChange={handleFactionChange}
                        className={`${inputBaseClasses} w-full px-3 py-2`}
                    >
                        <option value="none">-- None --</option>
                        {factions.map(faction => (
                            <option key={faction.id} value={faction.id}>{faction.name}</option>
                        ))}
                    </select>
                    {formData.factionId && onNavigate && (
                        <div className="mt-1.5">
                            <EntityLink
                                entityType="faction"
                                entityId={formData.factionId}
                                label={factions.find(f => f.id === formData.factionId)?.name}
                                onNavigate={onNavigate}
                            />
                        </div>
                    )}
                </div>
              </div>

              <EntityAliasesField
                entityId={npc.id}
                primaryName={formData.name}
                aliases={formData.aliases}
                onChange={(next) => {
                  draft.writeNow({ aliases: next });
                }}
                placeholder="e.g. Brand, Master Seneschal… (Enter or comma to add)"
              />

              {!isDraftPreview && (
                <PicturePicker
                  name={formData.name}
                  noun="portrait"
                  url={formData.portraitUrl}
                  onChange={(portraitUrl) => draft.writeNow({ portraitUrl })}
                />
              )}

              {/* Description */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <div className="flex items-center">
                    <label htmlFor={fieldId('description')} className={fieldLabelClasses}>Description</label>
                    <RegenerateButton entityId={npc.id} fieldName="description" currentValue={formData.description} entityType="NPC" entityContext={npcEntityContext} onRegenerate={handleFieldRegenerate('description')} isMockMode={isMockMode} campaignContext={campaignContext} />
                  </div>
                </div>
                <MentionInput
                  id={fieldId('description')}
                  value={formData.description}
                  onChange={(value) => draft.write('description', value)}
                  onMentionedIdsChange={handleMentionedIdsChange('description')}
                  initialMentions={mentionCandidates}
                  rows={4}
                  placeholder="Physical appearance, typical attire, mannerisms... (type @ to mention entities)"
                />
                {formData.description && onNavigate && (
                  <LinkedTextWell className="mt-2" text={formData.description} onNavigate={onNavigate} />
                )}
              </div>

              {/* Traits */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <div className="flex items-center">
                    <label htmlFor={fieldId('traits')} className={fieldLabelClasses}>Personality Traits</label>
                    <RegenerateButton entityId={npc.id} fieldName="traits" currentValue={formData.traits} entityType="NPC" entityContext={npcEntityContext} onRegenerate={handleFieldRegenerate('traits')} isMockMode={isMockMode} campaignContext={campaignContext} />
                  </div>
                </div>
                <MentionInput
                  id={fieldId('traits')}
                  value={formData.traits}
                  onChange={(value) => draft.write('traits', value)}
                  onMentionedIdsChange={handleMentionedIdsChange('traits')}
                  initialMentions={mentionCandidates}
                  rows={2}
                  placeholder="e.g., 'Taps fingers when impatient, speaks in riddles.' (type @ to mention entities)"
                />
              </div>
            </div>
          )}

          {/* Personality Tab */}
          {activeTab === 'personality' && (
            <div className="space-y-6">
              {/* Motivations */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <div className="flex items-center">
                    <label htmlFor={fieldId('motivations')} className={fieldLabelClasses}>Motivations</label>
                    <RegenerateButton entityId={npc.id} fieldName="motivations" currentValue={formData.motivations} entityType="NPC" entityContext={npcEntityContext} onRegenerate={handleFieldRegenerate('motivations')} isMockMode={isMockMode} campaignContext={campaignContext} />
                  </div>
                </div>
                <MentionInput
                  id={fieldId('motivations')}
                  value={formData.motivations}
                  onChange={(value) => draft.write('motivations', value)}
                  onMentionedIdsChange={handleMentionedIdsChange('motivations')}
                  initialMentions={mentionCandidates}
                  rows={2}
                  placeholder="What drives this character? (type @ to mention entities)"
                />
                {formData.motivations && onNavigate && (
                  <LinkedTextWell className="mt-2" text={formData.motivations} onNavigate={onNavigate} />
                )}
              </div>

              {/* Secrets */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <div className="flex items-center">
                    <label htmlFor={fieldId('secrets')} className={fieldLabelClasses}>Secrets</label>
                    <RegenerateButton entityId={npc.id} fieldName="secrets" currentValue={formData.secrets} entityType="NPC" entityContext={npcEntityContext} onRegenerate={handleFieldRegenerate('secrets')} isMockMode={isMockMode} campaignContext={campaignContext} />
                  </div>
                </div>
                <MentionInput
                  id={fieldId('secrets')}
                  value={formData.secrets}
                  onChange={(value) => draft.write('secrets', value)}
                  onMentionedIdsChange={handleMentionedIdsChange('secrets')}
                  initialMentions={mentionCandidates}
                  rows={3}
                  placeholder="What are they hiding? What important information do they know? (type @ to mention entities)"
                />
                {formData.secrets && onNavigate && (
                  <LinkedTextWell className="mt-2" text={formData.secrets} onNavigate={onNavigate} />
                )}
              </div>

              {/* Example Quote */}
              <AiTextarea
                label="Example Quote"
                name="exampleQuote"
                value={formData.exampleQuote}
                onChange={handleChange}
                onBlur={handleBlur}
                rows={2}
                placeholder="An optional voice sample for a particular situation."
                regenerateButton={<RegenerateButton entityId={npc.id} fieldName="exampleQuote" currentValue={formData.exampleQuote} entityType="NPC" entityContext={npcEntityContext} onRegenerate={handleFieldRegenerate('exampleQuote')} isMockMode={isMockMode} campaignContext={campaignContext} />}
              />

              {/* Voice (Wave 2 / P3) — how they sound, next to what they say.
                  `AiTextarea`'s <label> isn't linked via htmlFor/id, so an explicit
                  aria-label is required for an accessible name of "Voice". */}
              <AiTextarea
                label="Voice"
                name="voiceNotes"
                aria-label="Voice"
                value={formData.voiceNotes ?? ''}
                onChange={handleChange}
                onBlur={handleBlur}
                rows={2}
                placeholder="What accent or cadence fits them? How does their wording change with the listener?"
              />

              {/* Backstory */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <div className="flex items-center">
                    <label htmlFor={fieldId('backstory')} className={fieldLabelClasses}>Backstory</label>
                    <RegenerateButton entityId={npc.id} fieldName="backstory" currentValue={formData.backstory} entityType="NPC" entityContext={npcEntityContext} onRegenerate={handleFieldRegenerate('backstory')} isMockMode={isMockMode} campaignContext={campaignContext} />
                  </div>
                </div>
                <MentionInput
                  id={fieldId('backstory')}
                  value={formData.backstory}
                  onChange={(value) => draft.write('backstory', value)}
                  onMentionedIdsChange={handleMentionedIdsChange('backstory')}
                  initialMentions={mentionCandidates}
                  rows={5}
                  placeholder="The character's history and background... (type @ to mention entities)"
                />
              </div>
            </div>
          )}

          {/* Stats & Combat Tab */}
          {activeTab === 'stats' && (() => {
            const statBlockError =
              statBlockErrorNpcId === npc.id && statBlockReq.error
                ? formatStatBlockError(statBlockReq.error)
                : null;

            return (
              <div className="space-y-6">
                <section
                  aria-label="5.5e Combat Stat Block"
                  className="rounded-xl border border-white/[0.08] bg-slate-950/45 p-4 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Icons.Combat className="h-4 w-4 text-amber-300" aria-hidden="true" />
                        <h3 className="font-serif text-base font-semibold text-slate-100">5.5e Combat Stat Block</h3>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">
                        The numbers this NPC fights with. The combat tracker and encounter planner read them from here.
                      </p>
                      <CreatureRecordSwitch draft={draft} helpId={fieldId('creature-help')} />
                    </div>
                    {!isDraftPreview && (
                      <div className="flex items-center gap-2">
                        {statBlockReq.isLoading && (
                          <Button type="button" variant="ghost" size="sm" onClick={statBlockReq.cancel}>
                            Cancel
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={!campaignProp || statBlockReq.isLoading}
                          onClick={() => void handleBuildStatBlock()}
                        >
                          {statBlockReq.isLoading ? (
                            <>
                              <Icons.Loader className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              Building…
                            </>
                          ) : (
                            <>
                              <Icons.Sparkles className="mr-1.5 h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                              Build 5.5e Stat Block
                            </>
                          )}
                        </Button>
                      </div>
                    )}
                  </div>

                  {statBlockError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-red-400/25 bg-red-500/[0.08] px-3 py-2 text-xs text-red-200"
                    >
                      <Icons.AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-300" aria-hidden="true" />
                      <span>{statBlockError}</span>
                    </div>
                  )}

                  <StatBlockEditor
                    npc={formData}
                    campaign={campaignProp}
                    isMockMode={isMockMode}
                    campaignContext={campaignContext}
                    onUpdate={onUpdate}
                    isPreview={isDraftPreview}
                  />
                </section>

                <AiTextarea
                  label="Stats / Game Info"
                  name="stats"
                  value={formData.stats}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  rows={6}
                  placeholder="e.g., 'Veteran warrior (use Knight stat block)' or 'Skilled archer, but clumsy.'"
                  regenerateButton={<RegenerateButton entityId={npc.id} fieldName="stats" currentValue={formData.stats} entityType="NPC" entityContext={npcEntityContext} onRegenerate={handleFieldRegenerate('stats')} isMockMode={isMockMode} campaignContext={campaignContext} />}
                />
              </div>
            );
          })()}

          {/* Connections Tab */}
          {activeTab === 'connections' && (
            <div className="space-y-6">
              {/* Relationships Section */}
              <div>
                  <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
                      <label className={fieldLabelClasses}>Relationships</label>
                      <Button size="sm" variant="ghost" onClick={handleAddRelationship}>
                          <Icons.Plus className="w-3 h-3 mr-1.5" /> Add Relationship
                      </Button>
                  </div>
                  <div className="space-y-2">
                      {(formData.relationships || []).map((rel, index) => (
                          <div key={rel.id} className="flex items-start gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
                              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                                  <div className="min-w-0">
                                      <select
                                          value={rel.targetId}
                                          onChange={(e) => handleRelationshipChange(index, 'targetId', e.target.value)}
                                          onBlur={handleRelationshipBlur}
                                          aria-label="Relationship target"
                                          className={`${inputBaseClasses} w-full px-3 py-2 text-sm`}
                                      >
                                          <option value="">-- Select Target --</option>
                                          {possibleTargets.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                                      </select>
                                      {rel.targetId && onNavigate && (() => {
                                          const isPc = playerCharacters.some(pc => pc.id === rel.targetId);
                                          return isPc ? null : (
                                              <div className="mt-1.5 text-sm">
                                                  <EntityLink
                                                      entityType="npc"
                                                      entityId={rel.targetId}
                                                      label={possibleTargets.find(t => t.id === rel.targetId)?.name}
                                                      onNavigate={onNavigate}
                                                  />
                                              </div>
                                          );
                                      })()}
                                  </div>
                                  <input
                                      type="text"
                                      placeholder="Type (e.g. Rival)"
                                      value={rel.relationType}
                                      onChange={(e) => handleRelationshipChange(index, 'relationType', e.target.value)}
                                      onBlur={handleRelationshipBlur}
                                      aria-label="Relationship type"
                                      className={`${inputBaseClasses} w-full min-w-0 self-start px-3 py-2 text-sm`}
                                  />
                                  <textarea
                                      placeholder="Details about the relationship..."
                                      value={rel.description}
                                      onChange={(e) => handleRelationshipChange(index, 'description', e.target.value)}
                                      onBlur={handleRelationshipBlur}
                                      rows={2}
                                      aria-label="Relationship details"
                                      className={`${textareaBaseClasses} w-full resize-y px-3 py-2 text-sm sm:col-span-2`}
                                  />
                              </div>
                              <Button variant="icon" onClick={() => handleDeleteRelationship(index)} className="text-slate-500 hover:text-red-300" aria-label="Delete relationship">
                                  <Icons.Trash className="w-4 h-4" />
                              </Button>
                          </div>
                      ))}
                      {(!formData.relationships || formData.relationships.length === 0) && (
                          <p className="text-sm text-slate-400 italic px-1 py-1">No relationships defined.</p>
                      )}
                  </div>
              </div>

              {/* History Manager */}
              {campaignProp && (
                <EntityHistoryManager
                    subjectId={npc.id}
                    subjectType="npc"
                    campaign={campaignProp}
                  onUpdateEntity={(_, id, { history }) => onUpdate(id, { history })}
                />
              )}

              {/* Backlinks Panel — nothing can reference an unsaved draft yet */}
              {!isDraftPreview && <BacklinksPanel entityId={npc.id} entityType="npc" onNavigate={onNavigate} />}
            </div>
          )}

        </TabLayout>
      </div>
    </div>
  );
};
