
import React, { useState, useEffect } from 'react';
import type {
  Article,
  Campaign,
  Faction,
  Location,
  LocationConnection,
  PointOfInterest,
  PoiInteraction,
  LootItem,
  SessionLog,
} from '../../types/index';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { PageTitle } from '../common/PageHeader';
import { inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import { fieldLabelClasses } from '../common/fieldStyles';
import { MentionInput } from '../common/MentionInput';
import { generateNpc } from '../../services/aiService';
import { EntityHistoryManager } from '../common/EntityHistoryManager';
import { RegenerateButton } from '../common/RegenerateButton';
import { buildEntityContext } from '../../utils/entityUtils';
import { EntityLink } from '../common/EntityLink';
import { LinkedTextWell } from '../common/LinkedTextWell';
import { campaignService } from '../../services/campaignService';
import { GenerateHerePanel } from '../common/GenerateHerePanel';
import { useGenerateHere } from '../common/useGenerateHere';
import { BacklinksPanel } from '../common/BacklinksPanel';
import { TabLayout } from '../common/TabLayout';
import type { TabDefinition } from '../common/TabLayout';
import { BattlefieldPanel } from './BattlefieldPanel';
import { MAX_LOCATION_ASPECTS, dedupeAspects, useLocationAspects } from './place/useLocationAspects';
import { useDrawnPoint } from './place/useDrawnPoint';
import { newId } from '@/utils/newId';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { EntityAliasesField } from './EntityAliasesField';
import { useRecordDraft, type RecordDraft } from './record/useRecordDraft';

const LOCATION_TABS: TabDefinition[] = [
  { id: 'overview',     label: 'Overview',     icon: Icons.Locations },
  { id: 'details',      label: 'Details',      icon: Icons.Puzzle },
  { id: 'connections',  label: 'Connections',  icon: Icons.Link },
  { id: 'battlefield',  label: 'Battlefield',  icon: Icons.Combat },
  { id: 'history',      label: 'History',      icon: Icons.Clock },
];

interface LocationAspectsProps {
  draft: RecordDraft<Location>;
  suggestions: ReturnType<typeof useLocationAspects>;
  newAspect: string;
  setNewAspect: (value: string) => void;
}

/** A removable list of sensory lines. The parent keeps the input and request alive across tabs. */
const LocationAspects: React.FC<LocationAspectsProps> = ({ draft, suggestions, newAspect, setNewAspect }) => {
  const { suggest, suggesting, cancel, error } = suggestions;
  const aspects = draft.form.aspects ?? [];
  const full = aspects.length >= MAX_LOCATION_ASPECTS;
  // --- Aspects (Lazy DM step 5 — "develop fantastic locations") ---
  // A short list of removable one-liners, lighter than the full description.
  // An empty list commits `undefined`, never `[]` — Location.aspects is meant
  // to be entirely absent when the GM hasn't bothered with it (types/Location.ts).
  const commitAspects = (next: string[]) => {
    const stored = next.length > 0 ? next : undefined;
    draft.writeNow({ aspects: stored });
  };

  const handleAddAspect = () => {
    const trimmed = newAspect.trim();
    if (!trimmed) return;
    if (full) return;
    commitAspects(dedupeAspects([...aspects, trimmed]));
    setNewAspect('');
  };

  const handleAspectInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddAspect();
    }
  };

  const handleRemoveAspect = (index: number) => {
    commitAspects(aspects.filter((_, i) => i !== index));
  };

  return (
    <div>
      <div className="flex flex-wrap justify-between items-center gap-2 mb-1.5">
        <label className={fieldLabelClasses}>Aspects</label>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void suggest()}
          disabled={suggesting || full}
        >
          {suggesting ? (
            <Icons.Loader className="w-3.5 h-3.5 mr-1.5 animate-spin" />
          ) : (
            <Icons.Sparkles className="w-3.5 h-3.5 mr-1.5" />
          )}
          Suggest aspects
        </Button>
        {suggesting && (
          <Button type="button" variant="ghost" size="sm" onClick={cancel}>Cancel</Button>
        )}
      </div>
      <p className="text-xs text-slate-500 mb-2">
        Two or three sensory one-liners you can read aloud or paraphrase — lighter than the full description.
      </p>
      {error && (
        <p role="alert" className="text-xs text-red-300 mb-1.5">{error}</p>
      )}
      {aspects.length > 0 && (
        <ul className="space-y-1.5 mb-2">
          {aspects.map((aspect, index) => (
            <li
              key={`${index}-${aspect}`}
              className="flex items-start gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] py-1.5 pl-3 pr-1.5"
            >
              <span className="flex-1 py-1 font-serif text-[15px] leading-snug text-slate-200">{aspect}</span>
              <Button
                variant="icon"
                onClick={() => handleRemoveAspect(index)}
                className="text-slate-500 hover:text-red-300 flex-shrink-0"
                aria-label={`Remove aspect: ${aspect}`}
              >
                <Icons.X className="w-3.5 h-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!full && (
        <div className="flex gap-2">
          <input
            type="text"
            value={newAspect}
            onChange={(e) => setNewAspect(e.target.value)}
            onKeyDown={handleAspectInputKeyDown}
            placeholder="A sensory one-liner… (Enter to add)"
            aria-label="New aspect"
            className={`${inputBaseClasses} min-w-0 flex-1 px-3 py-2 text-sm`}
          />
          <Button variant="ghost" size="sm" onClick={handleAddAspect} disabled={!newAspect.trim()}>
            <Icons.Plus className="w-3.5 h-3.5 mr-1" /> Add
          </Button>
        </div>
      )}
    </div>
  );
};

/** The wait for a point of interest drawn from loot, with its Cancel, or why it failed. */
function DrawnPointStatus({ drawingFor, stop, error }: Pick<ReturnType<typeof useDrawnPoint>, 'drawingFor' | 'stop' | 'error'>) {
  if (error) return <p role="alert" className="text-xs text-red-300 mb-1.5">{error}</p>;
  if (!drawingFor) return null;
  return (
    <div role="status" className="mb-1.5 flex items-center gap-2 text-xs text-slate-400">
      Drawing a point of interest…
      <Button type="button" variant="ghost" size="sm" onClick={stop}>Cancel</Button>
    </div>
  );
}

interface LocationEditorProps {
  /**
   * Rendered as the live preview of an unsaved draft (chat generator, generator preview dialogs, RealmChat): no
   * page title of its own, no Delete, and nothing that needs a saved place. The synthetic `id: 'preview'` those
   * previews use counts too.
   */
  isPreview?: boolean;
  location: Location;
  allLocations: Location[];
  allFactions?: Faction[];
  sessionLogs?: SessionLog[];
  articles?: Article[];
  campaign?: Campaign;
  onUpdate: (id: string, updatedData: Partial<Location>) => void;
  onDelete: (id: string) => void;
  isMockMode: boolean;
  campaignContext?: string;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

/** The text fields that take `@` mentions. */
const MENTION_FIELDS = ['description', 'secrets'] as const;

export const LocationEditor: React.FC<LocationEditorProps> = ({
  location,
  allLocations,
  allFactions = [],
  campaign,
  onUpdate,
  onDelete,
  isMockMode,
  campaignContext,
  onNavigate,
  isPreview = false,
}) => {
  const draft = useRecordDraft<Location>({ record: location, onUpdate, campaign, mentionFields: MENTION_FIELDS });
  const { form: formData, mentionCandidates, onMentionedIds: handleMentionedIdsChange } = draft;
  const drawnPoint = useDrawnPoint({ draft, isMockMode, campaignContext });
  const npcRequest = useGenerateHere<Awaited<ReturnType<typeof generateNpc>>>(location.id);
  const [npcGenerationSuccess, setNpcGenerationSuccess] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [newAspect, setNewAspect] = useState('');
  const suggestions = useLocationAspects({ draft, isMockMode, campaignContext });
  const { confirm } = useConfirmDialog();
  // True when rendering LocationDashboard's unsaved chat-generator draft
  // (synthetic id 'preview'), which must not fire "generate here" writes —
  // the NPC would be committed against a location that doesn't exist yet.
  const isDraftPreview = isPreview || location.id === 'preview';

  // Reset to first tab when the entity changes
  useEffect(() => {
    setActiveTab('overview');
    setNewAspect('');
  }, [location.id]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    draft.hold({ [name]: value });
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (formData[e.target.name as keyof Location] !== location[e.target.name as keyof Location]) {
        onUpdate(location.id, { [e.target.name]: e.target.value });
    }
  };

  const handleParentChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const { name, value } = e.target;
    const newParentId = value === "none" ? undefined : value;
    draft.writeNow({ [name]: newParentId });
  };

  const handleFactionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const { value } = e.target;
    const newFactionId = value === "none" ? undefined : value;
    draft.writeNow({ controllingFactionId: newFactionId });
  };

  const handleFieldRegenerate = (field: 'description' | 'secrets') => (newValue: string) => {
    draft.writeNow({ [field]: newValue });
  };

  const locationEntityContext = buildEntityContext('location', formData);

  const handleDelete = async () => {
    const confirmed = await confirm('Delete Location', `Are you sure you want to delete ${location.name}? This action cannot be undone.`, { variant: 'danger' });
    if (confirmed) {
      onDelete(location.id);
    }
  };

  // --- Connection Handlers ---
  const handleAddConnection = () => {
    const newConnection: LocationConnection = { id: newId(), targetLocationId: '', description: '' };
    const newConnections = [...(formData.connections || []), newConnection];
    draft.writeNow({ connections: newConnections });
  };

  const handleConnectionChange = (id: string, field: keyof Omit<LocationConnection, 'id'>, value: string) => {
    const newConnections = (formData.connections || []).map(c => c.id === id ? { ...c, [field]: value } : c);
    draft.hold({ connections: newConnections });
  };

  const handleDeleteConnection = (id: string) => {
    const newConnections = (formData.connections || []).filter(c => c.id !== id);
    draft.writeNow({ connections: newConnections });
  };

  const handleConnectionsBlur = () => {
    onUpdate(location.id, { connections: formData.connections });
  };

  // --- Point of Interest Handlers ---
  const handlePoisBlur = () => {
    onUpdate(location.id, { pointsOfInterest: formData.pointsOfInterest });
  };

  const handleAddPoi = () => {
    const newPoi: PointOfInterest = { id: newId(), name: 'New Point of Interest', passivePerceptionDC: 10, description: '', investigationChecks: [], interactions: [] };
    const newPois = [...(formData.pointsOfInterest || []), newPoi];
    draft.writeNow({ pointsOfInterest: newPois });
  };

  const handleDeletePoi = (id: string) => {
    const newPois = (formData.pointsOfInterest || []).filter(p => p.id !== id);
    draft.writeNow({ pointsOfInterest: newPois });
  };

  const handlePoiChange = (id: string, field: keyof Omit<PointOfInterest, 'id' | 'interactions' | 'investigationChecks'>, value: string | number) => {
    const newPois = (formData.pointsOfInterest || []).map(p => p.id === id ? { ...p, [field]: value } : p);
    draft.hold({ pointsOfInterest: newPois });
  };

  const updatePoiInteractions = (poiId: string, updatedInteractions: PoiInteraction[], type: 'interactions' | 'investigationChecks') => {
    const newPois = (formData.pointsOfInterest || []).map(p => p.id === poiId ? { ...p, [type]: updatedInteractions } : p);
    draft.writeNow({ pointsOfInterest: newPois });
  };

  const handleAddPoiSubItem = (poiId: string, type: 'interactions' | 'investigationChecks') => {
    const newInteraction: PoiInteraction = { id: newId(), description: '', outcome: '' };
    const poi = (formData.pointsOfInterest || []).find(p => p.id === poiId);
    if (poi) {
        const newItems = [...poi[type], newInteraction];
        updatePoiInteractions(poiId, newItems, type);
    }
  };

  const handleDeletePoiSubItem = (poiId: string, interactionId: string, type: 'interactions' | 'investigationChecks') => {
    const poi = (formData.pointsOfInterest || []).find(p => p.id === poiId);
    if (poi) {
        const newItems = poi[type].filter(i => i.id !== interactionId);
        updatePoiInteractions(poiId, newItems, type);
    }
  };

  const handlePoiSubItemChange = (poiId: string, interactionId: string, field: keyof Omit<PoiInteraction, 'id'>, value: string, type: 'interactions' | 'investigationChecks') => {
    const newPois = (formData.pointsOfInterest || []).map(p => {
      if (p.id === poiId) {
        const newInteractions = p[type].map(i => i.id === interactionId ? { ...i, [field]: value } : i);
        return { ...p, [type]: newInteractions };
      }
      return p;
    });
    draft.hold({ pointsOfInterest: newPois });
  };

  // --- Loot Handlers ---
  const handleAddLootItem = () => {
    const newItem: LootItem = { id: newId(), description: '', pointOfInterestId: undefined };
    const newLoot = [...(formData.loot || []), newItem];
    draft.writeNow({ loot: newLoot });
  };

  const handleLootItemChange = (id: string, field: keyof Omit<LootItem, 'id'>, value: string) => {
    const newLoot = (formData.loot || []).map(item =>
        item.id === id ? { ...item, [field]: value === 'none' ? undefined : value } : item
    );
    draft.hold({ loot: newLoot });
  };

  const handleDeleteLootItem = (id: string) => {
    const newLoot = (formData.loot || []).filter(item => item.id !== id);
    draft.writeNow({ loot: newLoot });
  };

  const handleLootBlur = () => {
    if (JSON.stringify(formData.loot) !== JSON.stringify(location.loot)) {
        onUpdate(location.id, { loot: formData.loot });
    }
  };

  // --- Generate NPC at this Location ---
  const npcGenerationDefaultPrompt = 'Generate an NPC who frequents the selected location. They should feel at home there and have a reason to be there.';

  const handleGenerateNpcAtLocation = (prompt: string) => {
    setNpcGenerationSuccess(null);
    const contextWithLocation = `${campaignContext || ''}\nCurrent Location: ${location.name}${location.description ? ` — ${location.description}` : ''}`.trim();
    return npcRequest.generate({
      ask: signal => generateNpc(prompt, isMockMode, contextWithLocation, signal),
      add: (npcData) => {
        campaignService.createNpc({ ...npcData, factionId: undefined, relationships: [], history: [] });
        // The created NPC is not linked back into the Location model, so without
        // this the button would be indistinguishable from a no-op on success.
        setNpcGenerationSuccess(`Created ${npcData.name} — find them in the NPCs dashboard.`);
      },
      failure: 'Failed to generate NPC. Please try again.',
    });
  };

  // Filter out the current location and its own children from the list of possible parents.
  // The ancestor walk tracks visited ids: imported or batch-generated data can carry a
  // parent cycle (validation never checks referential cycles), and an unguarded walk
  // would spin forever on the main thread during render.
  const possibleParents = allLocations.filter(l => {
    if (l.id === location.id) return false;
    const visited = new Set<string>([l.id]);
    let current = l;
    while(current.parentLocationId) {
        if(current.parentLocationId === location.id) return false;
        if(visited.has(current.parentLocationId)) break;
        visited.add(current.parentLocationId);
        const parent = allLocations.find(p => p.id === current.parentLocationId);
        if(!parent) break;
        current = parent;
    }
    return true;
  });

  const subLocations = allLocations.filter(l => (location.subLocationIds || []).includes(l.id));
  const possibleConnectionTargets = allLocations.filter(l => l.id !== location.id);
  const inboundConnections = allLocations.filter(l => l.connections?.some(c => c.targetLocationId === location.id));

  return (
    <div className={isDraftPreview ? 'h-full overflow-y-auto custom-scrollbar px-4 py-4 sm:px-5' : 'p-4 sm:p-6 md:p-8 h-full overflow-y-auto custom-scrollbar animate-fade-in'}>
      {!isDraftPreview && (
        <header className="flex flex-wrap justify-between items-start gap-x-4 gap-y-3 mb-6">
          <div className="space-y-2">
              <PageTitle eyebrow="Location" icon="Locations" title={formData.name || 'Unnamed location'} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="danger" size="sm" onClick={handleDelete}>
                <Icons.Trash className="w-3.5 h-3.5 mr-2" />
                Delete Location
            </Button>
          </div>
        </header>
      )}

      {/* In a draft preview the host (chat generator, preview dialog) is the frame. */}
      <div className={isDraftPreview ? undefined : 'bg-slate-900/55 p-4 sm:p-6 rounded-2xl border border-white/[0.06] shadow-card'}>
        <TabLayout tabs={LOCATION_TABS} activeTab={activeTab} onTabChange={setActiveTab}>

          {/* Overview Tab */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <label className={`${fieldLabelClasses} mb-1.5`}>Location Name</label>
                  <input
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    className={`${inputBaseClasses} w-full px-3 py-2`}
                  />
                </div>
                <div className="max-w-full pt-5">
                  <GenerateHerePanel
                    buttonLabel="Generate NPC at this location"
                    defaultPrompt={npcGenerationDefaultPrompt}
                    isGenerating={npcRequest.isGenerating}
                    onCancel={npcRequest.cancel}
                    onGenerate={handleGenerateNpcAtLocation}
                    disabled={isDraftPreview}
                    disabledReason={isDraftPreview ? 'Save this location before generating NPCs here.' : undefined}
                  />
                  {npcRequest.error && (
                    <p role="alert" className="text-xs text-red-300 mt-1.5">{npcRequest.error}</p>
                  )}
                  {npcGenerationSuccess && (
                    <p role="status" className="text-xs text-emerald-300 mt-1.5">{npcGenerationSuccess}</p>
                  )}
                </div>
              </div>

              <EntityAliasesField
                entityId={location.id}
                primaryName={formData.name}
                aliases={formData.aliases}
                onChange={(next) => {
                  draft.writeNow({ aliases: next });
                }}
              />

              <LocationAspects
                draft={draft}
                suggestions={suggestions}
                newAspect={newAspect}
                setNewAspect={setNewAspect}
              />

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <div className="flex items-center">
                    <label className={fieldLabelClasses}>Description</label>
                    <RegenerateButton entityId={location.id} fieldName="description" currentValue={formData.description} entityType="Location" entityContext={locationEntityContext} onRegenerate={handleFieldRegenerate('description')} isMockMode={isMockMode} campaignContext={campaignContext} />
                  </div>
                </div>
                <MentionInput
                  value={formData.description}
                  onChange={(value) => draft.write('description', value)}
                  onMentionedIdsChange={handleMentionedIdsChange('description')}
                  initialMentions={mentionCandidates}
                  rows={5}
                  placeholder="Describe this location... (type @ to mention entities)"
                />
                {formData.description && onNavigate && (
                  <LinkedTextWell className="mt-2" text={formData.description} onNavigate={onNavigate} />
                )}
              </div>

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <div className="flex items-center">
                    <label className={fieldLabelClasses}>Secrets &amp; Hidden Details</label>
                    <RegenerateButton entityId={location.id} fieldName="secrets" currentValue={formData.secrets} entityType="Location" entityContext={locationEntityContext} onRegenerate={handleFieldRegenerate('secrets')} isMockMode={isMockMode} campaignContext={campaignContext} />
                  </div>
                </div>
                <MentionInput
                  value={formData.secrets}
                  onChange={(value) => draft.write('secrets', value)}
                  onMentionedIdsChange={handleMentionedIdsChange('secrets')}
                  initialMentions={mentionCandidates}
                  rows={3}
                  placeholder="Hidden details, secret passages, buried knowledge... (type @ to mention entities)"
                />
                {formData.secrets && onNavigate && (
                  <LinkedTextWell className="mt-2" text={formData.secrets} onNavigate={onNavigate} />
                )}
              </div>
            </div>
          )}

          {/* Details Tab */}
          {activeTab === 'details' && (
            <div className="space-y-6">
              {/* Items & Loot */}
              <div>
                <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
                  <label className={fieldLabelClasses}>Items & Loot</label>
                  <Button size="sm" variant="ghost" onClick={handleAddLootItem}>
                    <Icons.Plus className="w-3 h-3 mr-1.5" /> Add Loot
                  </Button>
                </div>
                <DrawnPointStatus {...drawnPoint} />
                <div className="space-y-2">
                  {(formData.loot || []).map(item => (
                    <div
                      key={item.id}
                      className="grid gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,13rem)_auto] sm:items-center"
                    >
                      <input
                        type="text"
                        placeholder="Loot description (e.g., 200gp, Potion of Healing)"
                        value={item.description}
                        onChange={(e) => handleLootItemChange(item.id, 'description', e.target.value)}
                        onBlur={handleLootBlur}
                        aria-label="Loot description"
                        className={`${inputBaseClasses} w-full min-w-0 px-3 py-2 text-sm`}
                      />
                      <select
                        value={item.pointOfInterestId || 'none'}
                        onChange={(e) => handleLootItemChange(item.id, 'pointOfInterestId', e.target.value)}
                        onBlur={handleLootBlur}
                        aria-label="Where the loot is found"
                        className={`${inputBaseClasses} w-full min-w-0 px-3 py-2 text-sm`}
                      >
                        <option value="none">-- General Location --</option>
                        {(formData.pointsOfInterest || []).map(poi => (
                          <option key={poi.id} value={poi.id}>{poi.name}</option>
                        ))}
                      </select>
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="icon"
                          onClick={() => void drawnPoint.draw(item)}
                          disabled={drawnPoint.drawingFor !== null || !item.description}
                          className="text-amber-300 hover:text-amber-200 group relative"
                          aria-label="Generate Point of Interest from loot"
                        >
                          {drawnPoint.drawingFor === item.id ? <Icons.Sparkles className="w-4 h-4 animate-spin" /> : <Icons.Sparkles className="w-4 h-4" />}
                          {/* Wraps (the Button is nowrap) and anchors to the button's right edge,
                              so it never runs off the right side of the screen. */}
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute bottom-full right-0 z-20 mb-2 w-56 max-w-[90vw] whitespace-normal rounded-lg border border-white/10 bg-slate-900 p-2 text-left text-xs font-normal leading-snug text-slate-300 opacity-0 shadow-float transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                          >
                            Generate an interactive Point of Interest for this loot item.
                          </span>
                        </Button>
                        <Button variant="icon" onClick={() => handleDeleteLootItem(item.id)} className="text-slate-500 hover:text-red-300" aria-label="Delete loot item">
                          <Icons.Trash className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                  {(!formData.loot || formData.loot.length === 0) && (
                    <p className="text-sm text-slate-400 italic px-1 py-1">No loot defined for this location.</p>
                  )}
                </div>
              </div>

              {/* Points of Interest */}
              <div>
                <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
                  <label className={fieldLabelClasses}>Points of Interest</label>
                  <Button size="sm" variant="ghost" onClick={handleAddPoi}>
                    <Icons.Plus className="w-3 h-3 mr-1.5" /> Add Point of Interest
                  </Button>
                </div>
                <div className="space-y-3">
                  {(formData.pointsOfInterest || []).map(poi =>
                      <PointOfInterestEditor
                          key={poi.id}
                          poi={poi}
                          onDelete={handleDeletePoi}
                          onChange={handlePoiChange}
                          onAddSubItem={handleAddPoiSubItem}
                          onDeleteSubItem={handleDeletePoiSubItem}
                          onChangeSubItem={handlePoiSubItemChange}
                          onBlur={handlePoisBlur}
                      />
                  )}
                  {(!formData.pointsOfInterest || formData.pointsOfInterest.length === 0) && (
                    <p className="text-sm text-slate-400 italic px-1 py-1">No points of interest defined for this location.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Connections Tab */}
          {activeTab === 'connections' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Parent Location */}
                <div>
                    <label className={`${fieldLabelClasses} mb-1.5`}>Parent Location</label>
                    <select
                      name="parentLocationId"
                      value={formData.parentLocationId || "none"}
                      onChange={handleParentChange}
                      className={`${inputBaseClasses} w-full px-3 py-2`}
                    >
                        <option value="none">-- None --</option>
                        {possibleParents.map(loc => (<option key={loc.id} value={loc.id}>{loc.name}</option>))}
                    </select>
                    {formData.parentLocationId && onNavigate && (
                        <div className="mt-1.5">
                            <EntityLink
                                entityType="location"
                                entityId={formData.parentLocationId}
                                label={allLocations.find(l => l.id === formData.parentLocationId)?.name}
                                onNavigate={onNavigate}
                            />
                        </div>
                    )}
                </div>

                {/* Controlling Faction */}
                <div>
                    <label className={`${fieldLabelClasses} mb-1.5`}>Controlling Faction</label>
                    <select
                      name="controllingFactionId"
                      value={formData.controllingFactionId || "none"}
                      onChange={handleFactionChange}
                      className={`${inputBaseClasses} w-full px-3 py-2`}
                    >
                        <option value="none">-- None --</option>
                        {allFactions.map(f => (<option key={f.id} value={f.id}>{f.name}</option>))}
                    </select>
                    {formData.controllingFactionId && onNavigate && (
                        <div className="mt-1.5">
                            <EntityLink
                                entityType="faction"
                                entityId={formData.controllingFactionId}
                                label={allFactions.find(f => f.id === formData.controllingFactionId)?.name}
                                onNavigate={onNavigate}
                            />
                        </div>
                    )}
                </div>

                {/* Sub-Locations */}
                <div>
                     <label className={`${fieldLabelClasses} mb-1.5`}>Sub-Locations</label>
                     {subLocations.length > 0 ? (
                        <ul className="space-y-1 mt-2">
                            {subLocations.map(loc => (
                                <li key={loc.id} className="flex items-center gap-1.5 text-sm text-slate-300">
                                    <Icons.Locations className="w-3 h-3 text-slate-500 flex-shrink-0" />
                                    {onNavigate ? (
                                        <EntityLink
                                            entityType="location"
                                            entityId={loc.id}
                                            label={loc.name}
                                            onNavigate={onNavigate}
                                        />
                                    ) : loc.name}
                                </li>
                            ))}
                        </ul>
                     ) : (<p className="text-sm text-slate-400 italic mt-2">No sub-locations assigned.</p>)}
                </div>

                {/* Connected From */}
                <div>
                     <label className={`${fieldLabelClasses} mb-1.5`}>Connected From</label>
                     {inboundConnections.length > 0 ? (
                        <div className="space-y-1 text-sm text-slate-300 mt-2">
                            {inboundConnections.map(loc => {
                                const conn = loc.connections?.find(c => c.targetLocationId === location.id);
                                return conn ? (
                                    <div key={loc.id} className="flex flex-wrap items-center gap-2">
                                        {onNavigate ? (
                                            <EntityLink
                                                entityType="location"
                                                entityId={loc.id}
                                                label={loc.name}
                                                onNavigate={onNavigate}
                                            />
                                        ) : <span className="font-semibold">{loc.name}</span>}
                                        {conn.description && <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-xs text-slate-300">{conn.description}</span>}
                                    </div>
                                ) : null;
                            })}
                        </div>
                     ) : (<p className="text-sm text-slate-400 italic mt-2">No other locations connect to this one.</p>)}
                </div>
              </div>

              {/* Outbound Connections */}
              <div>
                  <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
                      <label className={fieldLabelClasses}>Connections & Relationships</label>
                      <Button size="sm" variant="ghost" onClick={handleAddConnection}>
                        <Icons.Plus className="w-3 h-3 mr-1.5" /> Add Connection
                      </Button>
                  </div>
                  <div className="space-y-2">
                      {(formData.connections || []).map((conn) => (
                          <div key={conn.id} className="flex items-start gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
                              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center">
                                  <input
                                    type="text"
                                    placeholder="Description of connection"
                                    value={conn.description}
                                    onChange={(e) => handleConnectionChange(conn.id, 'description', e.target.value)}
                                    onBlur={handleConnectionsBlur}
                                    aria-label="Description of connection"
                                    className={`${inputBaseClasses} w-full min-w-0 px-3 py-2 text-sm`}
                                  />
                                  <Icons.ArrowRight className="hidden h-4 w-4 text-slate-500 sm:block" aria-hidden="true" />
                                  <select
                                    value={conn.targetLocationId}
                                    onChange={(e) => handleConnectionChange(conn.id, 'targetLocationId', e.target.value)}
                                    onBlur={handleConnectionsBlur}
                                    aria-label="Connected location"
                                    className={`${inputBaseClasses} w-full min-w-0 px-3 py-2 text-sm`}
                                  >
                                      <option value="">-- Select Target --</option>
                                      {possibleConnectionTargets.map(loc => (<option key={loc.id} value={loc.id}>{loc.name}</option>))}
                                  </select>
                              </div>
                              <Button variant="icon" onClick={() => handleDeleteConnection(conn.id)} className="text-slate-500 hover:text-red-300" aria-label="Delete connection">
                                <Icons.Trash className="w-4 h-4" />
                              </Button>
                          </div>
                      ))}
                      {(!formData.connections || formData.connections.length === 0) && (
                        <p className="text-sm text-slate-400 italic px-1 py-1">No connections defined for this location.</p>
                      )}
                  </div>
              </div>

              {/* Backlinks Panel — nothing can reference an unsaved draft yet */}
              {!isDraftPreview && <BacklinksPanel entityId={location.id} entityType="location" onNavigate={onNavigate} />}
            </div>
          )}

          {/* Battlefield Tab: a place's zones and lair */}
          {activeTab === 'battlefield' && <BattlefieldPanel draft={draft} npcs={campaign?.npcs ?? []} />}

          {/* History Tab */}
          {activeTab === 'history' && (
            <div className="space-y-6">
              {campaign && (
                <EntityHistoryManager
                    subjectId={location.id}
                    subjectType="location"
                    campaign={campaign}
                  onUpdateEntity={(_, id, { history }) => onUpdate(id, { history })}
                />
              )}
            </div>
          )}

        </TabLayout>
      </div>
    </div>
  );
};


// --- Point of Interest Sub-Component ---
interface PointOfInterestEditorProps {
    poi: PointOfInterest;
    onDelete: (id: string) => void;
    onChange: (id: string, field: keyof Omit<PointOfInterest, 'id' | 'interactions' | 'investigationChecks'>, value: string | number) => void;
    onAddSubItem: (poiId: string, type: 'interactions' | 'investigationChecks') => void;
    onDeleteSubItem: (poiId: string, interactionId: string, type: 'interactions' | 'investigationChecks') => void;
    onChangeSubItem: (poiId: string, interactionId: string, field: keyof Omit<PoiInteraction, 'id'>, value: string, type: 'interactions' | 'investigationChecks') => void;
    onBlur: () => void;
}

const PointOfInterestEditor: React.FC<PointOfInterestEditorProps> = ({ poi, onDelete, onChange, onAddSubItem, onDeleteSubItem, onChangeSubItem, onBlur }) => {
    const [isExpanded, setIsExpanded] = useState(true);

    return (
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.025]">
            <header className={`flex items-center justify-between gap-2 py-1.5 pl-2 pr-1.5 ${isExpanded ? 'border-b border-white/[0.06]' : ''}`}>
                <button
                    type="button"
                    onClick={() => setIsExpanded(p => !p)}
                    aria-expanded={isExpanded}
                    className="flex min-w-0 flex-grow items-center gap-2 rounded-lg px-1 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                >
                    <Icons.ChevronDown className={`w-4 h-4 flex-shrink-0 text-slate-400 transition-transform ${isExpanded ? 'rotate-0' : '-rotate-90'}`} />
                    <Icons.Puzzle className="w-4 h-4 flex-shrink-0 text-amber-300/90" />
                    <span className="min-w-0 break-words font-serif text-[15px] font-semibold text-slate-100">{poi.name}</span>
                </button>
                <div className="flex flex-shrink-0 items-center gap-1">
                    <span className="whitespace-nowrap text-xs tabular-nums text-slate-400">DC {poi.passivePerceptionDC}</span>
                    <Button variant="icon" onClick={() => onDelete(poi.id)} className="text-slate-500 hover:text-red-300" aria-label={`Delete ${poi.name}`}><Icons.Trash className="w-4 h-4" /></Button>
                </div>
            </header>
            {isExpanded && (
                <div className="p-3 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="min-w-0 sm:col-span-2">
                            <label className={`${fieldLabelClasses} mb-1.5`}>Name</label>
                            <input type="text" value={poi.name} onChange={e => onChange(poi.id, 'name', e.target.value)} onBlur={onBlur} className={`${inputBaseClasses} w-full px-3 py-2 text-sm`} />
                        </div>
                        <div className="min-w-0">
                            <label className={`${fieldLabelClasses} mb-1.5`}>Passive Perception</label>
                            <input type="number" value={poi.passivePerceptionDC} onChange={e => onChange(poi.id, 'passivePerceptionDC', parseInt(e.target.value) || 10)} onBlur={onBlur} className={`${inputBaseClasses} w-full px-3 py-2 text-sm tabular-nums`} />
                        </div>
                    </div>
                    <div>
                        <label className={`${fieldLabelClasses} mb-1.5`}>Description (Read-Aloud)</label>
                        <textarea value={poi.description} onChange={e => onChange(poi.id, 'description', e.target.value)} onBlur={onBlur} rows={3} placeholder="What players notice if they meet the passive perception DC." className={`w-full px-3 py-2 font-serif text-[15px] leading-relaxed resize-y ${textareaBaseClasses}`} />
                    </div>

                    <PoiSubSection
                        title="Investigation Checks"
                        items={poi.investigationChecks}
                        onAdd={() => onAddSubItem(poi.id, 'investigationChecks')}
                        onDelete={(itemId) => onDeleteSubItem(poi.id, itemId, 'investigationChecks')}
                        onChange={(itemId, field, value) => onChangeSubItem(poi.id, itemId, field, value, 'investigationChecks')}
                        onBlur={onBlur}
                        descriptionPlaceholder="Condition / Check (e.g., 'DC 12 Investigation')"
                        outcomePlaceholder="Outcome / Details (e.g., 'The runes are of ancient Dwarven origin.')"
                        emptyText="No special details to find via investigation."
                    />

                    <PoiSubSection
                        title="Player Actions"
                        items={poi.interactions}
                        onAdd={() => onAddSubItem(poi.id, 'interactions')}
                        onDelete={(itemId) => onDeleteSubItem(poi.id, itemId, 'interactions')}
                        onChange={(itemId, field, value) => onChangeSubItem(poi.id, itemId, field, value, 'interactions')}
                        onBlur={onBlur}
                        descriptionPlaceholder="Trigger / Action (e.g., 'If a player pulls the lever')"
                        outcomePlaceholder="Outcome / Result (e.g., 'A secret door grinds open.')"
                        emptyText="No special actions available."
                    />
                </div>
            )}
        </div>
    )
};

interface PoiSubSectionProps {
    title: string;
    items: PoiInteraction[];
    onAdd: () => void;
    onDelete: (id: string) => void;
    onChange: (id: string, field: keyof Omit<PoiInteraction, 'id'>, value: string) => void;
    onBlur: () => void;
    descriptionPlaceholder: string;
    outcomePlaceholder: string;
    emptyText: string;
}

// Inside a POI card (itself inside the editor panel), so the entries are
// separated by hairlines rather than boxed a third level deep.
const PoiSubSection: React.FC<PoiSubSectionProps> = ({ title, items, onAdd, onDelete, onChange, onBlur, descriptionPlaceholder, outcomePlaceholder, emptyText }) => (
    <div>
        <div className="flex flex-wrap justify-between items-center gap-2 mb-1.5">
            <label className={fieldLabelClasses}>{title}</label>
            <Button size="sm" variant="ghost" onClick={onAdd}><Icons.Plus className="w-3 h-3 mr-1" /> Add</Button>
        </div>
        <div className="divide-y divide-white/[0.06]">
            {items.map(item => (
                <div key={item.id} className="space-y-1.5 py-2 first:pt-0 last:pb-0">
                    <div className="flex items-start gap-2">
                        <textarea value={item.description} onChange={e => onChange(item.id, 'description', e.target.value)} onBlur={onBlur} rows={2} placeholder={descriptionPlaceholder} className={`w-full px-3 py-2 text-sm resize-y ${textareaBaseClasses}`} />
                        <Button variant="icon" onClick={() => onDelete(item.id)} className="text-slate-500 hover:text-red-300 mt-1" aria-label="Delete item"><Icons.Trash className="w-3.5 h-3.5" /></Button>
                    </div>
                    <textarea value={item.outcome} onChange={e => onChange(item.id, 'outcome', e.target.value)} onBlur={onBlur} rows={2} placeholder={outcomePlaceholder} className={`w-full px-3 py-2 text-sm resize-y ${textareaBaseClasses}`} />
                </div>
            ))}
            {items.length === 0 && <p className="text-sm text-slate-400 italic px-1 py-1">{emptyText}</p>}
        </div>
    </div>
);
