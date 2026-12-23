
import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { Faction, NPC, Location, Campaign } from '../../types/index';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { placesControlledBy } from '@/utils/backlinkUtils';
import { recordLabels } from '@/utils/recordLabels';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { PageTitle } from '../common/PageHeader';
import { AiTextarea, inputBaseClasses } from '../common/Textarea';
import { fieldLabelClasses } from '../common/fieldStyles';
import { MentionInput, resolveMentionCandidates, findMentionedIdsInText } from '../common/MentionInput';
import { reconcileEntityFormData } from '../../utils/formReconciliation';
import { generateNpc } from '../../services/aiService';
import { GenerateHerePanel } from '../common/GenerateHerePanel';
import { useGenerateHere } from '../common/useGenerateHere';
import { RegenerateButton } from '../common/RegenerateButton';
import { buildEntityContext } from '../../utils/entityUtils';
import { EntityLink } from '../common/EntityLink';
import { LinkedTextWell } from '../common/LinkedTextWell';
import { campaignService } from '../../services/campaignService';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { BacklinksPanel } from '../common/BacklinksPanel';
import { EntityHistoryManager } from '../common/EntityHistoryManager';
import { TabLayout } from '../common/TabLayout';
import type { TabDefinition } from '../common/TabLayout';
import { useDebouncedFieldCommit } from '../../hooks/useDebouncedFieldCommit';
import { EntityAliasesField } from './EntityAliasesField';
import { PicturePicker } from './PicturePicker';
import { safePortraitUrl } from '@/utils/portraitUrl';

interface FactionEditorProps {
  faction: Faction;
  allNpcs: NPC[];
  allLocations?: Location[];
  campaign?: Campaign;
  onUpdate: (id: string, updatedData: Partial<Faction>) => void;
  onDelete: (id: string) => void;
  isMockMode: boolean;
  campaignContext?: string;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
  /**
   * True when this editor is rendering an unsaved chat-generator draft (e.g.
   * FactionDashboard's live preview), not a real, saved faction. The
   * synthetic `faction.id === 'preview'` id used by those previews is also
   * treated as this signal, so either one disables "generate here" affordances
   * that would otherwise write a real NPC pointing at a faction that doesn't exist yet.
   */
  isPreview?: boolean;
}

const PREVIEW_TABS: TabDefinition[] = [
  { id: 'overview',     label: 'Overview',     icon: Icons.Factions },
  { id: 'members',      label: 'Members',      icon: Icons.NPCs },
];

const FACTION_TABS: TabDefinition[] = [
  ...PREVIEW_TABS,
  { id: 'connections',  label: 'Connections',  icon: Icons.Link },
];

const previewLayout = {
  shell: 'h-full overflow-y-auto custom-scrollbar px-4 py-4 sm:px-5',
  panel: undefined,
  tabs: PREVIEW_TABS,
  memberDisabledReason: 'Save this faction before generating members.',
};
const savedLayout = {
  shell: 'p-4 sm:p-6 md:p-8 h-full overflow-y-auto custom-scrollbar animate-fade-in',
  panel: 'bg-slate-900/55 p-4 sm:p-6 rounded-2xl border border-white/[0.06] shadow-card',
  tabs: FACTION_TABS,
  memberDisabledReason: undefined,
};

// Posting a history event edits another saved record. A preview only has a temporary ID.
function FactionConnections({ faction, campaign, onNavigate, isPreview }:
  Pick<FactionEditorProps, 'faction' | 'campaign' | 'onNavigate' | 'isPreview'>) {
  if (isPreview) return null;
  return (
    <div className="space-y-6">
      <BacklinksPanel entityId={faction.id} entityType="faction" onNavigate={onNavigate} />
      {campaign && (
        <EntityHistoryManager
          subjectId={faction.id}
          subjectType="faction"
          campaign={campaign}
          onUpdateEntity={(type, id, changes) => {
            if (type === 'npc') campaignService.updateNpc(id, changes);
            if (type === 'location') campaignService.updateLocation(id, changes);
          }}
        />
      )}
    </div>
  );
}

type FactionLinkField = 'leaderId' | 'headquartersLocationId';
type SetFactionLink = (field: FactionLinkField, targetId: string | undefined) => void;

function FactionLink({ field, target, records, onSet, onNavigate }: {
  field: FactionLinkField;
  target?: string;
  records: (NPC | Location)[];
  onSet: SetFactionLink;
  onNavigate: FactionEditorProps['onNavigate'];
}) {
  const leader = field === 'leaderId';
  const labels = recordLabels(records);
  const id = React.useId();
  return (
    <div>
      <label htmlFor={id} className={`${fieldLabelClasses} mb-1.5`}>{leader ? 'Leader' : 'Headquarters'}</label>
      <select id={id} name={field} value={target || ''} onChange={e => onSet(field, e.target.value || undefined)}
        className={`${inputBaseClasses} w-full px-3 py-2`}>
        <option value="">{leader ? 'No known leader' : '-- None / Unknown --'}</option>
        {records.map(row => <option key={row.id} value={row.id}>{labels.get(row.id)}</option>)}
      </select>
      {leader && (
        <p className="mt-1.5 text-xs text-slate-400">Choosing a leader leaves faction membership unchanged.</p>
      )}
      {target && onNavigate && (
        <div className="mt-1.5">
          <EntityLink entityType={leader ? 'npc' : 'location'} entityId={target}
            label={labels.get(target)} onNavigate={onNavigate} />
        </div>
      )}
    </div>
  );
}

const MAX_SEATS_OFFERED = 3;

/**
 * Where the faction is based. While that is empty, the places it already holds are offered. Holding a place and being
 * based there are two facts: a press sets the second, and nothing else does.
 */
function FactionSeat({ faction, places, onSet, onNavigate }: {
  faction: Faction;
  places: Location[];
  onSet: SetFactionLink;
  onNavigate: FactionEditorProps['onNavigate'];
}) {
  const seatRef = useRef<HTMLDivElement>(null);
  const ids = React.useId();
  const labels = recordLabels(places);
  const held = faction.headquartersLocationId ? [] : placesControlledBy(places, faction.id).slice(0, MAX_SEATS_OFFERED);
  const choose = (placeId: string) => {
    onSet('headquartersLocationId', placeId);
    // The offer goes with the press, so the focus moves to the choice it made.
    seatRef.current?.querySelector('select')?.focus();
  };
  return (
    <div ref={seatRef}>
      <FactionLink field="headquartersLocationId" target={faction.headquartersLocationId} records={places}
        onSet={onSet} onNavigate={onNavigate} />
      {held.map(place => (
        <p key={place.id} className="mt-1.5 text-sm text-slate-300">
          <span id={`${ids}-${place.id}`}>They hold {labels.get(place.id)}.</span>{' '}
          <button
            type="button"
            onClick={() => choose(place.id)}
            aria-describedby={`${ids}-${place.id}`}
            className="rounded text-left font-medium text-amber-300 underline-offset-4 transition-colors hover:text-amber-200 hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400/70 pointer-coarse:min-h-11"
          >
            Make it their headquarters.
          </button>
        </p>
      ))}
    </div>
  );
}

function FactionRoster({ memberNpcs, onNavigate }: {
  memberNpcs: NPC[];
  onNavigate: FactionEditorProps['onNavigate'];
}) {
  if (!memberNpcs.length) {
    return <p className="text-sm text-slate-400 italic mt-2">No members assigned to this faction. Assign NPCs by setting their faction in the NPC editor, or generate a member above.</p>;
  }
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3 space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
      {memberNpcs.map(npc => (
        <div key={npc.id} className="text-sm text-slate-300 flex items-center gap-2">
          <Icons.NPCs className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" aria-hidden="true" />
          {onNavigate ? (
            <EntityLink entityType="npc" entityId={npc.id} label={npc.name} onNavigate={onNavigate} />
          ) : npc.name}
        </div>
      ))}
    </div>
  );
}

function FactionHeader({
  formData,
  onDelete,
}: {
  formData: Faction;
  onDelete: () => void;
}) {
  const crestSrc = safePortraitUrl(formData.crestUrl);
  return (
    <header className="flex flex-wrap justify-between items-start gap-x-4 gap-y-3 mb-6">
      <div className="flex items-start gap-4">
        {crestSrc && (
          <img
            src={crestSrc}
            alt={`${formData.name || 'Faction'} crest`}
            className="h-14 w-14 shrink-0 rounded-xl border border-white/15 bg-slate-900 aspect-square object-cover object-center"
          />
        )}
        <div className="space-y-2">
          <PageTitle eyebrow="Faction" icon="Factions" title={formData.name || 'Unnamed faction'} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="danger" size="sm" onClick={onDelete}>
          <Icons.Trash className="w-3.5 h-3.5 mr-2" />
          Delete Faction
        </Button>
      </div>
    </header>
  );
}

export const FactionEditor: React.FC<FactionEditorProps> = ({ faction, allNpcs, allLocations = [], campaign, onUpdate, onDelete, isMockMode, campaignContext, onNavigate, isPreview = false }) => {
  const [formData, setFormData] = useState(faction);
  const memberRequest = useGenerateHere<Awaited<ReturnType<typeof generateNpc>>>(faction.id);
  const [activeTab, setActiveTab] = useState('overview');
  const { confirm } = useConfirmDialog();
  const isDraftPreview = isPreview || faction.id === 'preview';
  const layout = isDraftPreview ? previewLayout : savedLayout;

  // Tracks the last `faction` prop we've reconciled against, so incoming prop
  // updates can be merged field-by-field instead of overwriting formData wholesale.
  const prevFactionRef = useRef(faction);

  // Reset to first tab when the entity changes
  useEffect(() => {
    setActiveTab('overview');
  }, [faction.id]);

  useEffect(() => {
    const prevFaction = prevFactionRef.current;
    if (prevFaction !== faction) {
      setFormData(prev => reconcileEntityFormData(prev, prevFaction, faction));
    }
    prevFactionRef.current = faction;
  }, [faction]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (formData[e.target.name as keyof Faction] !== faction[e.target.name as keyof Faction]) {
        onUpdate(faction.id, { [e.target.name]: e.target.value });
    }
  };

  const setLink: SetFactionLink = (field, targetId) => {
    setFormData(prev => ({ ...prev, [field]: targetId }));
    onUpdate(faction.id, { [field]: targetId });
  };

  const handleDelete = async () => {
    const confirmed = await confirm('Delete Faction', `Are you sure you want to delete the faction "${faction.name}"? This will unassign all its members.`, { variant: 'danger' });
    if (confirmed) {
      onDelete(faction.id);
    }
  }

  // Store writes are debounced per field and keyed to the entity id by
  // useDebouncedFieldCommit, which flushes pending edits when the edited
  // entity changes under this same mounted editor or on unmount, so text
  // typed inside the debounce window is committed to the entity it was
  // typed against (finding #70).
  const { commit: commitMentionField } = useDebouncedFieldCommit<Faction>(faction.id, onUpdate);
  const handleMentionFieldChange = (field: keyof Faction) => (value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    commitMentionField(field, value);
  };

  // --- @-mention tracking across all MentionInput fields ---
  // Candidates already known to be mentioned (from a prior session), used both to
  // hydrate MentionInput's internal map and to seed each field's initial ID set.
  const mentionCandidates = useMemo(
    () => resolveMentionCandidates(campaign, faction.mentionedEntityIds),
    [campaign, faction.mentionedEntityIds],
  );
  // Per-field mention ID sets. Kept in a ref, not state — nothing renders off
  // of this value directly, it exists purely so handleMentionedIdsChange can
  // compute the merged set without writing to the store from inside a
  // setState updater (React invokes functional updaters during the render
  // phase, and StrictMode intentionally double-invokes them — doing the
  // store write there fired it twice).
  const mentionedIdsByFieldRef = useRef<Record<string, string[]>>({
    description: findMentionedIdsInText(faction.description, mentionCandidates),
    goals: findMentionedIdsInText(faction.goals, mentionCandidates),
  });
  // Last merged id set actually written to the store. MentionInput reports
  // its field's id set on every keystroke even when that set hasn't changed,
  // so without this the store (and every useSyncExternalStore subscriber)
  // would still churn once per character (finding #70).
  const lastMergedIdsKeyRef = useRef<string>(
    Array.from(new Set(Object.values(mentionedIdsByFieldRef.current).flat())).sort().join(String.fromCharCode(0)),
  );
  // Editors are not remounted when the GM navigates A -> B (ViewRouter renders
  // this editor at a fixed position with no key), so the useRef initialisers
  // above only ever ran for the FIRST entity. Rebuild both refs from the
  // incoming entity on every id change, mirroring the mount-time seeding —
  // otherwise B's first keystroke merges A's stale per-field sets into B's
  // mentionedEntityIds (or A's stale merged key suppresses B's first
  // legitimate write). Keyed on the id ONLY — resetting on every
  // mentionCandidates recompute would discard in-session tracked mentions
  // (same rationale as MentionInput's seedKey resync).
  useEffect(() => {
    mentionedIdsByFieldRef.current = {
      description: findMentionedIdsInText(faction.description, mentionCandidates),
      goals: findMentionedIdsInText(faction.goals, mentionCandidates),
    };
    lastMergedIdsKeyRef.current =
      Array.from(new Set(Object.values(mentionedIdsByFieldRef.current).flat())).sort().join(String.fromCharCode(0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [faction.id]);
  // Reports the merged set of mentioned IDs (across every mention field) whenever any field changes.
  const handleMentionedIdsChange = (field: string) => (ids: string[]) => {
    const next = { ...mentionedIdsByFieldRef.current, [field]: ids };
    mentionedIdsByFieldRef.current = next;
    const merged = Array.from(new Set(Object.values(next).flat()));
    const mergedKey = merged.slice().sort().join(String.fromCharCode(0));
    if (mergedKey === lastMergedIdsKeyRef.current) return;
    lastMergedIdsKeyRef.current = mergedKey;
    setFormData(fd => ({ ...fd, mentionedEntityIds: merged }));
    onUpdate(faction.id, { mentionedEntityIds: merged });
  };

  const handleFieldRegenerate = (field: keyof Omit<Faction, 'id' | 'leaderId' | 'memberIds' | 'headquartersLocationId' | 'alignment'>) => (newValue: string) => {
    setFormData(prev => ({ ...prev, [field]: newValue }));
    onUpdate(faction.id, { [field]: newValue });
  };

  const factionEntityContext = buildEntityContext('faction', formData);

  // --- Generate Member NPC ---
  const memberGenerationDefaultPrompt = 'Generate a member NPC for the selected faction. Give them a clear role and motivation within the faction.';

  const handleGenerateMemberNpc = (prompt: string) => {
    const contextWithFaction = `${campaignContext || ''}\nFaction: ${faction.name}${faction.description ? ` — ${faction.description}` : ''}${faction.goals ? `\nFaction Goals: ${faction.goals}` : ''}`.trim();
    return memberRequest.generate({
      ask: signal => generateNpc(prompt, isMockMode, contextWithFaction, signal),
      add: npcData => campaignService.createNpc({ ...npcData, factionId: faction.id, relationships: [], history: [] }),
      failure: 'Failed to generate member NPC. Please try again.',
    });
  };

  const memberNpcs = allNpcs.filter(npc => (faction.memberIds || []).includes(npc.id));

  return (
    <div className={layout.shell}>
      {!isDraftPreview && (
        <FactionHeader
          formData={formData}
          onDelete={handleDelete}
        />
      )}

      {/* In a draft preview the host (chat generator, preview dialog) is the frame. */}
      <div className={layout.panel}>
        <TabLayout tabs={layout.tabs} activeTab={activeTab} onTabChange={setActiveTab}>

          {/* Overview Tab */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className={`${fieldLabelClasses} mb-1.5`}>Faction Name</label>
                    <input
                      type="text"
                      name="name"
                      value={formData.name}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      className={`${inputBaseClasses} w-full px-3 py-2`}
                    />
                  </div>
                  <div>
                      <label className={`${fieldLabelClasses} mb-1.5`}>Alignment</label>
                      <input
                          type="text"
                          name="alignment"
                          value={formData.alignment || ''}
                          onChange={handleChange}
                          onBlur={handleBlur}
                          placeholder="e.g. Neutral Good, Chaotic Evil"
                          className={`${inputBaseClasses} w-full px-3 py-2`}
                      />
                  </div>
              </div>

              <EntityAliasesField
                entityId={faction.id}
                primaryName={formData.name}
                aliases={formData.aliases}
                onChange={(next) => {
                  setFormData((prev) => ({ ...prev, aliases: next }));
                  onUpdate(faction.id, { aliases: next });
                }}
              />

              {!isDraftPreview && (
                <PicturePicker
                  name={formData.name}
                  noun="crest"
                  url={formData.crestUrl}
                  onChange={(crestUrl) => {
                    setFormData((prev) => (prev.id === faction.id ? { ...prev, crestUrl } : prev));
                    onUpdate(faction.id, { crestUrl });
                  }}
                />
              )}

              {/* Description */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <div className="flex items-center">
                    <label className={fieldLabelClasses}>Description</label>
                    <RegenerateButton entityId={faction.id} fieldName="description" currentValue={formData.description} entityType="Faction" entityContext={factionEntityContext} onRegenerate={handleFieldRegenerate('description')} isMockMode={isMockMode} campaignContext={campaignContext} />
                  </div>
                </div>
                <MentionInput
                  value={formData.description}
                  onChange={handleMentionFieldChange('description')}
                  onMentionedIdsChange={handleMentionedIdsChange('description')}
                  initialMentions={mentionCandidates}
                  rows={4}
                  placeholder="The faction's purpose, public image, and typical members. (type @ to mention entities)"
                />
                {formData.description && onNavigate && (
                  <LinkedTextWell className="mt-2" text={formData.description} onNavigate={onNavigate} />
                )}
              </div>

              <FactionSeat faction={formData} places={allLocations} onSet={setLink} onNavigate={onNavigate} />

              {/* Goals */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <div className="flex items-center">
                    <label className={fieldLabelClasses}>Goals</label>
                    <RegenerateButton entityId={faction.id} fieldName="goals" currentValue={formData.goals} entityType="Faction" entityContext={factionEntityContext} onRegenerate={handleFieldRegenerate('goals')} isMockMode={isMockMode} campaignContext={campaignContext} />
                  </div>
                </div>
                <MentionInput
                  value={formData.goals}
                  onChange={handleMentionFieldChange('goals')}
                  onMentionedIdsChange={handleMentionedIdsChange('goals')}
                  initialMentions={mentionCandidates}
                  rows={3}
                  placeholder="The faction's primary short-term and long-term objectives. (type @ to mention entities)"
                />
                {formData.goals && onNavigate && (
                  <LinkedTextWell className="mt-2" text={formData.goals} onNavigate={onNavigate} />
                )}
              </div>

              {/* Resources */}
              <AiTextarea
                label="Resources & Assets"
                name="resources"
                value={formData.resources || ''}
                onChange={handleChange}
                onBlur={handleBlur}
                rows={3}
                placeholder="Wealth, magic items, safehouses, connections, military might."
                regenerateButton={<RegenerateButton entityId={faction.id} fieldName="resources" currentValue={formData.resources || ''} entityType="Faction" entityContext={factionEntityContext} onRegenerate={handleFieldRegenerate('resources')} isMockMode={isMockMode} campaignContext={campaignContext} />}
              />

              {/* Influence */}
              <AiTextarea
                label="Influence & Power"
                name="influence"
                value={formData.influence || ''}
                onChange={handleChange}
                onBlur={handleBlur}
                rows={3}
                placeholder="Where do they hold sway? Who fears or respects them?"
                regenerateButton={<RegenerateButton entityId={faction.id} fieldName="influence" currentValue={formData.influence || ''} entityType="Faction" entityContext={factionEntityContext} onRegenerate={handleFieldRegenerate('influence')} isMockMode={isMockMode} campaignContext={campaignContext} />}
              />
            </div>
          )}

          {/* Members Tab */}
          {activeTab === 'members' && (
            <div className="space-y-6">
              <FactionLink field="leaderId" target={formData.leaderId} records={allNpcs}
                onSet={setLink} onNavigate={onNavigate} />

              {/* Members list */}
              <div>
                {/* items-start: the "Generate member NPC" panel opens tall, and the
                    label must stay at the top of the row, not float mid-panel. */}
                <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                  <label className={`${fieldLabelClasses} pt-2`}>Members</label>
                  <GenerateHerePanel
                    buttonLabel="Generate member NPC"
                    defaultPrompt={memberGenerationDefaultPrompt}
                    isGenerating={memberRequest.isGenerating}
                    onCancel={memberRequest.cancel}
                    onGenerate={handleGenerateMemberNpc}
                    disabled={isDraftPreview}
                    disabledReason={layout.memberDisabledReason}
                  />
                </div>
                {memberRequest.error && (
                  <p role="alert" className="text-xs text-red-300 mb-1.5">{memberRequest.error}</p>
                )}
                <FactionRoster memberNpcs={memberNpcs} onNavigate={onNavigate} />
              </div>
            </div>
          )}

          {activeTab === 'connections' && (
            <FactionConnections faction={faction} campaign={campaign} onNavigate={onNavigate} isPreview={isDraftPreview} />
          )}
        </TabLayout>
      </div>
    </div>
  );
};
