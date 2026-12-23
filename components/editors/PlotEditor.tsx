
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { reconcileEntityFormData } from '../../utils/formReconciliation';
import type { Plot, PlotStatus, PlotClock, SessionLog, Campaign } from '../../types/index';
import { ClockPips } from '../common/ClockPips';
import { normalizePlotClock, isPlotClockExpired, PLOT_CLOCK_SIZES } from '../../utils/plotClock';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { PageTitle } from '../common/PageHeader';
import { MentionInput, resolveMentionCandidates, findMentionedIdsInText } from '../common/MentionInput';
import { generateScene } from '../../services/aiService';
import { RegenerateButton } from '../common/RegenerateButton';
import { buildEntityContext } from '../../utils/entityUtils';
import { GenerateHerePanel } from '../common/GenerateHerePanel';
import { EntityLink } from '../common/EntityLink';
import { LinkedTextWell } from '../common/LinkedTextWell';
import { fieldLabelClasses } from '../common/fieldStyles';
import { campaignService } from '../../services/campaignService';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { BacklinksPanel } from '../common/BacklinksPanel';
import { inputBaseClasses } from '../common/Textarea';
import { useDebouncedFieldCommit } from '../../hooks/useDebouncedFieldCommit';
import { useAiRequest } from '../../hooks/useAiRequest';

interface PlotEditorProps {
  /**
   * Rendered as the live preview of an unsaved draft: no page header (so no
   * Delete and no scene generation). The synthetic `id: 'preview'` counts too.
   */
  isPreview?: boolean;
  plot: Plot;
  campaign: Campaign;
  onUpdate: (id: string, updatedData: Partial<Plot>) => void;
  onDelete: (id: string) => void;
  isMockMode: boolean;
  campaignContext?: string;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

type GeneratedScene = Awaited<ReturnType<typeof generateScene>>;

/** Where the last "Generate scene for this plot" landed — shown so it is never a silent append. */
interface GeneratedSceneNotice {
  sceneId: string;
  sceneTitle: string;
  adventureTitle: string;
}

export const PlotEditor: React.FC<PlotEditorProps> = ({ plot, campaign, onUpdate, onDelete, isMockMode, campaignContext, onNavigate, isPreview = false }) => {
  const isDraftPreview = isPreview || plot.id === 'preview';
  const [formData, setFormData] = useState(plot);
  const sceneRequest = useAiRequest<GeneratedScene>();
  const [sceneGenerationError, setSceneGenerationError] = useState<string | null>(null);
  const [generatedSceneNotice, setGeneratedSceneNotice] = useState<GeneratedSceneNotice | null>(null);
  // The adventure a generated scene is added to. `null` = the default (the
  // newest adventure, as before); a chosen id that no longer exists falls back
  // to that default too.
  const [chosenAdventureId, setChosenAdventureId] = useState<string | null>(null);
  const { confirm } = useConfirmDialog();

  // Tracks the last `plot` prop we've reconciled against, so incoming prop
  // updates can be merged field-by-field instead of overwriting formData wholesale.
  const prevPlotRef = useRef(plot);

  useEffect(() => {
    const prevPlot = prevPlotRef.current;
    if (prevPlot !== plot) {
      setFormData(prev => reconcileEntityFormData(prev, prevPlot, plot));
    }
    prevPlotRef.current = plot;
  }, [plot]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    if (formData[e.target.name as keyof Plot] !== plot[e.target.name as keyof Plot]) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onUpdate(plot.id, { [e.target.name]: e.target.value } as any);
    }
  };

  const handleEntityToggle = (entityId: string) => {
      const current = formData.relatedEntityIds || [];
      const updated = current.includes(entityId) ? current.filter(id => id !== entityId) : [...current, entityId];
      setFormData(prev => ({ ...prev, relatedEntityIds: updated }));
      onUpdate(plot.id, { relatedEntityIds: updated });
  }

  const handleDelete = async () => {
    const confirmed = await confirm('Delete Plot Arc', 'Are you sure you want to delete this plot arc?', { variant: 'danger' });
    if (confirmed) {
      onDelete(plot.id);
    }
  }
  
  // Store writes are debounced per field and keyed to the entity id by
  // useDebouncedFieldCommit, which flushes pending edits when the edited
  // entity changes under this same mounted editor or on unmount, so text
  // typed inside the debounce window is committed to the entity it was
  // typed against (finding #70).
  const { commit: commitMentionField, flush: flushPendingFields } = useDebouncedFieldCommit<Plot>(plot.id, onUpdate);
  const handleMentionFieldChange = (field: keyof Plot) => (value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    commitMentionField(field, value);
  };

  // --- @-mention tracking across all MentionInput fields ---
  // Candidates already known to be mentioned (from a prior session), used both to
  // hydrate MentionInput's internal map and to seed each field's initial ID set.
  const mentionCandidates = useMemo(
    () => resolveMentionCandidates(campaign, plot.mentionedEntityIds),
    [campaign, plot.mentionedEntityIds],
  );
  // Per-field mention ID sets. Kept in a ref, not state — nothing renders off
  // of this value directly, it exists purely so handleMentionedIdsChange can
  // compute the merged set without writing to the store from inside a
  // setState updater (React invokes functional updaters during the render
  // phase, and StrictMode intentionally double-invokes them — doing the
  // store write there fired it twice, and doing a store write during React's
  // render phase at all is invalid — finding #69).
  const mentionedIdsByFieldRef = useRef<Record<string, string[]>>({
    description: findMentionedIdsInText(plot.description, mentionCandidates),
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
      description: findMentionedIdsInText(plot.description, mentionCandidates),
    };
    lastMergedIdsKeyRef.current =
      Array.from(new Set(Object.values(mentionedIdsByFieldRef.current).flat())).sort().join(String.fromCharCode(0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plot.id]);
  // Reports the merged set of mentioned IDs (across every mention field) whenever any field changes.
  const handleMentionedIdsChange = (field: string) => (ids: string[]) => {
    const next = { ...mentionedIdsByFieldRef.current, [field]: ids };
    mentionedIdsByFieldRef.current = next;
    const merged = Array.from(new Set(Object.values(next).flat()));
    const mergedKey = merged.slice().sort().join(String.fromCharCode(0));
    if (mergedKey === lastMergedIdsKeyRef.current) return;
    lastMergedIdsKeyRef.current = mergedKey;
    setFormData(fd => ({ ...fd, mentionedEntityIds: merged }));
    onUpdate(plot.id, { mentionedEntityIds: merged });
  };

  const handleFieldRegenerate = (field: 'description') => (newValue: string) => {
    setFormData(prev => ({ ...prev, [field]: newValue }));
    onUpdate(plot.id, { [field]: newValue });
  };

  // --- Pressure: the countdown clock + "if ignored" move (unstructured play) ---
  // A clock is optional and never auto-ticks; the DM fills it when the fiction
  // says the world moved. `ifIgnored` is a plain text field: typing sets the form
  // and the debounced commit above (so text typed and never blurred, then a closed
  // tab, is not lost: the hook also flushes on pagehide / hidden), and a blur
  // commits at once.
  const currentClock = normalizePlotClock(formData.clock);
  const clockExpired = isPlotClockExpired(currentClock);

  const commitClock = (clock: PlotClock | undefined) => {
    setFormData(prev => ({ ...prev, clock }));
    onUpdate(plot.id, { clock });
  };

  const handleClockSegments = (value: string) => {
    if (!value) {
      commitClock(undefined);
      return;
    }
    const segments = parseInt(value, 10);
    if (!Number.isInteger(segments) || segments < 1) return;
    commitClock({ segments, filled: Math.min(currentClock?.filled ?? 0, segments) });
  };

  const handleClockFilled = (filled: number) => {
    if (!currentClock) return;
    commitClock({ segments: currentClock.segments, filled: Math.min(Math.max(filled, 0), currentClock.segments) });
  };

  const plotEntityContext = buildEntityContext('plot', formData);

  // --- Generate Scene Advancing this Plot ---
  // The GM picks which adventure receives the scene (defaulting to the newest),
  // and the result says where it went — it used to be appended silently to the
  // last adventure in the list.
  const adventures = campaign.adventures;
  const targetAdventure =
    adventures.find(a => a.id === chosenAdventureId) ?? adventures[adventures.length - 1] ?? null;
  const sceneGenerationDefaultPrompt = targetAdventure
    ? 'Generate a scene that advances the selected plot. Give the players a way to make progress or face a complication in this story arc.'
    : '';

  // The editor is reused across plots (not remounted), so a generation started
  // for one plot must not report into — or keep running under — the next.
  const { cancel: cancelSceneRequest } = sceneRequest;
  useEffect(() => {
    cancelSceneRequest();
    setSceneGenerationError(null);
    setGeneratedSceneNotice(null);
  }, [plot.id, cancelSceneRequest]);

  const handleGeneratePlotScene = async (prompt: string) => {
    const adventure = targetAdventure;
    if (!adventure) return;
    setSceneGenerationError(null);
    setGeneratedSceneNotice(null);
    // The answer belongs to the document open now, whichever is open when it arrives.
    const docId = campaignService.getState().activeCampaignId;
    if (!docId) return;
    const outcome = await sceneRequest.run(signal => generateScene(prompt, isMockMode, campaignContext, signal));
    if (outcome.status === 'cancelled') return;
    if (outcome.status === 'error') {
      console.error('Failed to generate scene for plot:', outcome.error);
      setSceneGenerationError('Failed to generate scene. Please try again.');
      return;
    }
    const sceneData = outcome.data;
    const sceneId = campaignService.inDocument(docId, () => campaignService.createScene(adventure.id, {
      ...sceneData,
      // The GM chose this storyline. Preserve it even if the scene uses only an alias.
      mentionedEntityIds: [...(Array.isArray(sceneData.mentionedEntityIds) ? sceneData.mentionedEntityIds : []), plot.id],
    }));
    setGeneratedSceneNotice({
      sceneId,
      sceneTitle: sceneData.title || 'New scene',
      adventureTitle: adventure.title || 'Untitled adventure',
    });
  };

  const allEntities = [
      ...campaign.npcs.map(n => ({ id: n.id, name: n.name, type: 'NPC' })),
      ...campaign.locations.map(l => ({ id: l.id, name: l.name, type: 'Location' })),
      ...campaign.factions.map(f => ({ id: f.id, name: f.name, type: 'Faction' }))
  ];

  // Derive Timeline from Session Logs
  const narrativeTimeline = useMemo(() => {
      return (campaign.sessionLogs || [])
        .filter(session => session.relatedPlotIds?.includes(plot.id))
        .sort((a, b) => new Date(a.sessionDate).getTime() - new Date(b.sessionDate).getTime());
  }, [campaign.sessionLogs, plot.id]);

  return (
    <div className="p-6 md:p-8 h-full flex flex-col overflow-hidden animate-fade-in">
      {!isDraftPreview && (
      <header className="flex flex-wrap justify-between items-start mb-6 flex-shrink-0 gap-x-4 gap-y-3">
        <div className="min-w-0 space-y-2">
            <PageTitle eyebrow="Plot arc" icon="Plot" title={formData.title || 'Untitled plot'} />
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <div className="flex min-w-0 max-w-full flex-col items-start gap-1.5 sm:items-end">
            <GenerateHerePanel
              buttonLabel="Generate scene for this plot"
              defaultPrompt={sceneGenerationDefaultPrompt}
              isGenerating={sceneRequest.isLoading}
              onGenerate={handleGeneratePlotScene}
              disabled={!targetAdventure}
              disabledReason="Create an adventure first to generate scenes."
            />
            {/* Where the scene will go — pickable when there is a choice. */}
            {targetAdventure && (adventures.length > 1 ? (
              <label className="flex max-w-full items-center gap-2 text-xs text-slate-400">
                <span className="flex-shrink-0">Adds to</span>
                <select
                  value={targetAdventure.id}
                  onChange={e => setChosenAdventureId(e.target.value)}
                  disabled={sceneRequest.isLoading}
                  className={`${inputBaseClasses} min-w-0 max-w-[16rem] truncate px-2 py-1 text-xs`}
                >
                  {adventures.map(a => (
                    <option key={a.id} value={a.id}>{a.title || 'Untitled adventure'}</option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="text-xs text-slate-400">
                Adds to <span className="font-medium text-slate-300">{targetAdventure.title || 'Untitled adventure'}</span>
              </p>
            ))}
            {sceneRequest.isLoading && (
              <Button variant="ghost" size="sm" onClick={sceneRequest.cancel}>
                Cancel
              </Button>
            )}
            {sceneGenerationError && (
              <p role="alert" className="text-xs text-red-300">{sceneGenerationError}</p>
            )}
            {generatedSceneNotice && (
              <p role="status" className="max-w-full text-xs leading-relaxed text-slate-300 sm:max-w-[26rem] sm:text-right">
                <Icons.Check className="mr-1 inline h-3.5 w-3.5 -translate-y-px text-green-400" aria-hidden="true" />
                Added <span className="font-serif text-slate-100">“{generatedSceneNotice.sceneTitle}”</span> to{' '}
                <span className="font-medium text-slate-100">{generatedSceneNotice.adventureTitle}</span>.
                {onNavigate && (
                  <>
                    {' '}
                    <button
                      type="button"
                      onClick={() => onNavigate('scene', generatedSceneNotice.sceneId)}
                      className="rounded font-semibold text-amber-300 underline-offset-2 hover:text-amber-200 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                    >
                      Open scene
                    </button>
                  </>
                )}
              </p>
            )}
          </div>
          <Button variant="danger" size="sm" onClick={handleDelete}>
              <Icons.Trash className="w-3.5 h-3.5 mr-2" />
              Delete Plot
          </Button>
        </div>
      </header>
      )}

      <div className="flex-1 overflow-y-auto custom-scrollbar space-y-6">
        <div className="space-y-6 bg-slate-900/55 p-4 sm:p-6 rounded-2xl border border-white/[0.06] shadow-card">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                    <label className={`${fieldLabelClasses} mb-1.5`}>Title</label>
                    <input
                        type="text"
                        name="title"
                        value={formData.title}
                        onChange={handleChange}
                        onBlur={handleBlur}
                        className={`${inputBaseClasses} w-full px-3 py-2 text-lg font-semibold`}
                        placeholder="Plot Title..."
                    />
                </div>
                <div>
                    <label className={`${fieldLabelClasses} mb-1.5`}>Status</label>
                    <select
                        name="status"
                        value={formData.status}
                        onChange={handleChange}
                        onBlur={handleBlur}
                        className={`${inputBaseClasses} w-full px-3 py-2 capitalize`}
                    >
                        <option value="active">Active</option>
                        <option value="dormant">Dormant</option>
                        <option value="resolved">Resolved</option>
                    </select>
                </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1.5">
                <div className="flex items-center">
                  <label className={fieldLabelClasses}>Description &amp; Notes</label>
                  <RegenerateButton entityId={plot.id} fieldName="description" currentValue={formData.description} entityType="Plot" entityContext={plotEntityContext} onRegenerate={handleFieldRegenerate('description')} isMockMode={isMockMode} campaignContext={campaignContext} />
                </div>
              </div>
              <MentionInput
                value={formData.description}
                onChange={handleMentionFieldChange('description')}
                onMentionedIdsChange={handleMentionedIdsChange('description')}
                initialMentions={mentionCandidates}
                rows={8}
                placeholder="Describe the main conflict, key beats, and current state of this plot arc. (type @ to mention entities)"
              />
            </div>
            <LinkedTextWell className="-mt-3" text={formData.description} onNavigate={onNavigate} />

            {/* Pressure — what the world does when the party looks away */}
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 space-y-4">
                <div>
                    <label htmlFor="plot-if-ignored" className="block text-sm font-medium text-slate-300 mb-1">
                        What happens if the party ignores this?
                    </label>
                    <p className="text-xs text-slate-400 mb-2">
                        The plot's own next move. It shows up at the table so the world can move without you scripting it.
                    </p>
                    <textarea
                        id="plot-if-ignored"
                        name="ifIgnored"
                        value={formData.ifIgnored ?? ''}
                        onChange={(e) => handleMentionFieldChange('ifIgnored')(e.target.value)}
                        onBlur={flushPendingFields}
                        rows={3}
                        placeholder="e.g. The cult finishes the ritual and the river runs black by the next full moon."
                        className={`${inputBaseClasses} w-full resize-y px-3 py-2 text-sm`}
                    />
                </div>
                <div>
                    <label htmlFor="plot-clock-segments" className="block text-sm font-medium text-slate-300 mb-1">
                        Countdown clock
                    </label>
                    <p className="text-xs text-slate-400 mb-2">
                        Optional. Tick it when the fiction says time passed; when it runs out, the move above is due.
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                        <select
                            id="plot-clock-segments"
                            value={currentClock ? String(currentClock.segments) : ''}
                            onChange={e => handleClockSegments(e.target.value)}
                            className={`${inputBaseClasses} px-3 py-2 text-sm`}
                        >
                            <option value="">No clock</option>
                            {PLOT_CLOCK_SIZES.map(size => (
                                <option key={size} value={String(size)}>{size} segments</option>
                            ))}
                            {currentClock && !PLOT_CLOCK_SIZES.includes(currentClock.segments) && (
                                <option value={String(currentClock.segments)}>{currentClock.segments} segments</option>
                            )}
                        </select>
                        {currentClock && (
                            <>
                                <ClockPips clock={currentClock} size="md" label={formData.title} onSetFilled={handleClockFilled} />
                                <span className="text-sm font-mono tabular-nums text-slate-400">{currentClock.filled}/{currentClock.segments}</span>
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => handleClockFilled(currentClock.filled + 1)}
                                    disabled={clockExpired}
                                    title="The world moves: fill one segment"
                                >
                                    <Icons.ChevronRight className="w-3.5 h-3.5 mr-1" />
                                    Tick
                                </Button>
                                {currentClock.filled > 0 && (
                                    <Button variant="ghost" size="sm" onClick={() => handleClockFilled(0)} className="text-slate-500">
                                        Reset
                                    </Button>
                                )}
                            </>
                        )}
                    </div>
                    {clockExpired && (
                        <p role="status" className="text-xs text-yellow-300 mt-2">
                            The clock has run out — time for the world to make its move.
                        </p>
                    )}
                </div>
            </div>

            {/* Entity Tagging */}
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                <label className={`${fieldLabelClasses} mb-3`}>Related Entities</label>
                {/* EntityLink chips for selected entities */}
                {(formData.relatedEntityIds || []).length > 0 && onNavigate && (() => {
                    const TYPE_MAP: Record<string, QuickCardEntityType> = {
                        NPC: 'npc', Location: 'location', Faction: 'faction',
                    };
                    const chips: React.ReactNode[] = [];
                    for (const id of formData.relatedEntityIds || []) {
                        const entity = allEntities.find(e => e.id === id);
                        if (!entity) continue;
                        const entityType = TYPE_MAP[entity.type];
                        if (!entityType) continue;
                        chips.push(
                            <EntityLink key={id} entityType={entityType} entityId={id} label={entity.name} onNavigate={onNavigate!} />
                        );
                    }
                    return chips.length > 0 ? (
                        <div className="flex flex-wrap gap-2 mb-3 pb-3 border-b border-white/[0.06]">
                            {chips}
                        </div>
                    ) : null;
                })()}
                <div className="max-h-48 overflow-y-auto custom-scrollbar grid grid-cols-1 md:grid-cols-3 gap-1">
                    {allEntities.map(entity => (
                        <label key={entity.id} className="flex min-h-10 items-center gap-2 rounded-lg px-1.5 py-1 cursor-pointer transition-colors hover:bg-white/[0.04]">
                            <input
                                type="checkbox"
                                checked={(formData.relatedEntityIds || []).includes(entity.id)}
                                onChange={() => handleEntityToggle(entity.id)}
                                className="h-4 w-4 flex-shrink-0"
                            />
                            <div className="flex flex-col min-w-0">
                                <span className="text-sm text-slate-300 truncate">{entity.name}</span>
                                <span className="text-[10px] text-slate-500 uppercase tracking-wide">{entity.type}</span>
                            </div>
                        </label>
                    ))}
                </div>
                {allEntities.length === 0 && <p className="text-sm text-slate-400 italic">Create NPCs, locations or factions and tie them to this arc here.</p>}
            </div>
        </div>

        {/* Narrative Timeline */}
        <div className="bg-slate-900/55 p-4 sm:p-6 rounded-2xl border border-white/[0.06] shadow-card">
            <h2 className="font-serif text-lg font-semibold text-slate-100 mb-4">Narrative Timeline</h2>
            <ol className="space-y-6 pl-4 border-l border-white/[0.08] ml-2">
                {narrativeTimeline.map((session) => (
                    <li key={session.id} className="relative pl-6 group">
                        {/* Timeline Node — centred on the 1px rail */}
                        <span aria-hidden="true" className="absolute -left-[22.5px] top-1 h-3 w-3 rounded-full border-2 border-slate-600 bg-slate-900 transition-colors group-hover:border-amber-400"></span>

                        <div className="flex flex-col">
                            <span className="text-xs text-slate-500 font-mono tabular-nums mb-1">{new Date(session.sessionDate).toLocaleDateString()}</span>
                            <h3 className="font-serif text-[15px] font-semibold text-slate-100 mb-2">{session.title}</h3>
                            <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3 text-sm text-slate-300 italic">
                                {session.notableEvents || session.recap ? (
                                    <>
                                        {session.notableEvents && <div className="mb-2"><strong className="not-italic text-slate-400 text-[11px] font-semibold uppercase tracking-[0.12em] block mb-1">Notable Events</strong>{session.notableEvents}</div>}
                                        {session.recap && !session.notableEvents && <div className="line-clamp-3">{session.recap}</div>}
                                    </>
                                ) : (
                                    <span className="text-slate-400">No details recorded for this session.</span>
                                )}
                            </div>
                        </div>
                    </li>
                ))}
                {narrativeTimeline.length === 0 && (
                    <li className="pl-6 text-slate-400 italic text-sm">
                        No sessions linked to this plot yet. Tag this plot in a Session Log to see it here.
                    </li>
                )}
            </ol>
        </div>

        {/* Backlinks Panel */}
        <BacklinksPanel entityId={plot.id} entityType="plot" onNavigate={onNavigate} />

      </div>
    </div>
  );
};
