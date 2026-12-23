
import React, { useState, useCallback } from 'react';
import type { Campaign } from '../../types/index';
// AI facade rule (CLAUDE.md): components import ONLY from aiService.ts, never
// from services/ai/* directly — the type included, so a grep for that rule
// stays clean.
import { generateWorldEvents, isValidSuggestedUpdate, type WorldEvent } from '../../services/aiService';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { campaignService } from '../../services/campaignService';
import { useAiRequest } from '../../hooks/useAiRequest';
import { keepAsNote } from './keepAsNote';
import { requestErrorText } from './requestErrorText';
import { twMerge } from 'tailwind-merge';
import { DialogShell } from '../common/DialogShell';
import { DialogPanel, DialogHeader, DialogBody, DialogFooter } from '../common/DialogFrame';
import { ENTITY_TYPE_CONFIG, type EntityTypeKey } from '../../utils/entityUtils';

interface WorldSimulationWizardProps {
  campaign: Campaign;
  isMockMode: boolean;
  onClose: () => void;
  onApplyEvents: (events: WorldEvent[]) => void;
}

type WizardStep = 'setup' | 'loading' | 'review' | 'applied';

const DAYS_LABELS: Array<{ days: number; label: string }> = [
  { days: 1, label: '1 day' },
  { days: 3, label: 'A few days' },
  { days: 7, label: 'A week' },
  { days: 14, label: 'Two weeks' },
  { days: 30, label: 'A month' },
  { days: 60, label: 'Two months' },
  { days: 90, label: 'Three months' },
  { days: 180, label: 'Six months' },
];

const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70';

// Severity is a mood, not an entity: neutral → gold → calm red.
const SEVERITY_CONFIG = {
  minor: { label: 'Minor', classes: 'bg-white/[0.06] text-slate-300 ring-1 ring-inset ring-white/10' },
  major: { label: 'Major', classes: 'bg-amber-400/10 text-amber-200 ring-1 ring-inset ring-amber-400/25' },
  critical: { label: 'Critical', classes: 'bg-red-500/10 text-red-200 ring-1 ring-inset ring-red-400/30' },
};

/**
 * Accent chip per ENTITY_TYPE_CONFIG colour name. A static map of literal
 * class strings (the build-time scanner can't see `bg-${color}-…`), looked up
 * by the colour ENTITY_TYPE_CONFIG assigns — so the category chips always
 * agree with the rest of the app (npc amber, location emerald, plot yellow…).
 */
const ACCENT_CHIP_CLASSES: Record<string, string> = {
  amber: 'bg-amber-400/10 text-amber-200 ring-1 ring-inset ring-amber-400/25',
  emerald: 'bg-emerald-400/10 text-emerald-200 ring-1 ring-inset ring-emerald-400/25',
  violet: 'bg-violet-400/10 text-violet-200 ring-1 ring-inset ring-violet-400/25',
  sky: 'bg-sky-400/10 text-sky-200 ring-1 ring-inset ring-sky-400/25',
  orange: 'bg-orange-400/10 text-orange-200 ring-1 ring-inset ring-orange-400/25',
  cyan: 'bg-cyan-400/10 text-cyan-200 ring-1 ring-inset ring-cyan-400/25',
  rose: 'bg-rose-400/10 text-rose-200 ring-1 ring-inset ring-rose-400/25',
  teal: 'bg-teal-400/10 text-teal-200 ring-1 ring-inset ring-teal-400/25',
  yellow: 'bg-yellow-400/10 text-yellow-200 ring-1 ring-inset ring-yellow-400/25',
  blue: 'bg-blue-400/10 text-blue-200 ring-1 ring-inset ring-blue-400/25',
  fuchsia: 'bg-fuchsia-400/10 text-fuchsia-200 ring-1 ring-inset ring-fuchsia-400/25',
  slate: 'bg-white/[0.06] text-slate-300 ring-1 ring-inset ring-white/10',
};

const accentChipFor = (type: EntityTypeKey): string =>
  ACCENT_CHIP_CLASSES[ENTITY_TYPE_CONFIG[type].color] ?? ACCENT_CHIP_CLASSES.slate;

const CATEGORY_CONFIG: Record<string, { label: string; classes: string }> = {
  faction: { label: 'Faction', classes: accentChipFor('faction') },
  npc: { label: 'NPC', classes: accentChipFor('npc') },
  location: { label: 'Location', classes: accentChipFor('location') },
  plot: { label: 'Plot', classes: accentChipFor('plot') },
  world: { label: 'World', classes: ACCENT_CHIP_CLASSES.slate },
};

// Resolve entity name from campaign data by ID and type
function resolveEntityName(campaign: Campaign, entityId: string, entityType: string): string {
  switch (entityType) {
    case 'npc':
      return campaign.npcs.find(e => e.id === entityId)?.name ?? entityId;
    case 'faction':
      return campaign.factions.find(e => e.id === entityId)?.name ?? entityId;
    case 'location':
      return campaign.locations.find(e => e.id === entityId)?.name ?? entityId;
    case 'plot':
      return campaign.plots?.find(e => e.id === entityId)?.title ?? entityId;
    case 'adventure':
      return campaign.adventures.find(e => e.id === entityId)?.title ?? entityId;
    default:
      return entityId;
  }
}

const SIMULATED_LISTS = new Map<string, 'npcs' | 'factions' | 'locations' | 'plots' | 'adventures'>([
  ['npc', 'npcs'], ['faction', 'factions'], ['location', 'locations'], ['plot', 'plots'], ['adventure', 'adventures'],
]);

function findEntity(source: Campaign, entityType: string, entityId: string): Record<string, unknown> | undefined {
  const list = SIMULATED_LISTS.get(entityType);
  const records: { id: string }[] = list ? source[list] : [];
  return records.find((entity) => entity.id === entityId) as Record<string, unknown> | undefined;
}

/** What Apply would replace: the campaign's own words, never the model's account of them. */
function storedText(campaign: Campaign, update: { entityType: string; entityId: string; field: string }): string {
  const value = findEntity(campaign, update.entityType, update.entityId)?.[update.field];
  return typeof value === 'string' ? value : '';
}

/** Over the words a change would replace. It says so when they were changed after the AI wrote the change from them. */
function BeforeHeading({ campaign, update }: { campaign: Campaign; update: WorldEvent['suggestedUpdates'][number] }) {
  return (
    <>
      <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Before</p>
      {storedText(campaign, update) !== update.currentValue && (
        <p role="status" className="mb-1 text-amber-200">
          This was changed after the AI read it. Applying replaces these newer words.
        </p>
      )}
    </>
  );
}

// Apply approved proposals as text edits to the campaign via campaignService.
// Defense in depth: even though generateWorldEvents already filters
// suggestedUpdates against the writable-field allowlist, re-validate here
// at the write site so a model-chosen structural field (id, relationships,
// factionId, ...) can never be written via Object.assign-based updaters.
// Count only values that changed in the active campaign store: a proposal
// without an edit changes no text.
function applyWorldEventsToCampaign(campaign: Campaign, events: WorldEvent[]): { fields: number; entities: number } {
  const attemptedFields = new Map<string, { entityType: string; entityId: string; field: string; originalValue: unknown }>();

  for (const event of events) {
    for (const update of event.suggestedUpdates) {
      const activeCampaign = campaignService.getActiveCampaign();
      if (!activeCampaign || activeCampaign.id !== campaign.id || !isValidSuggestedUpdate(activeCampaign, update)) {
        console.warn(`[WorldSim] Skipping invalid suggested update: ${update.entityType}.${update.field}`);
        continue;
      }
      const before = findEntity(activeCampaign, update.entityType, update.entityId);
      if (!before || before[update.field] === update.proposedValue) continue;

      try {
        switch (update.entityType) {
          case 'npc':
            campaignService.updateNpc(update.entityId, { [update.field]: update.proposedValue });
            break;
          case 'faction':
            campaignService.updateFaction(update.entityId, { [update.field]: update.proposedValue });
            break;
          case 'location':
            campaignService.updateLocation(update.entityId, { [update.field]: update.proposedValue });
            break;
          case 'plot':
            campaignService.updatePlot(update.entityId, { [update.field]: update.proposedValue });
            break;
          case 'adventure':
            campaignService.updateAdventure(update.entityId, { [update.field]: update.proposedValue });
            break;
          default:
            console.warn(`[WorldSim] Unknown entityType for update: ${update.entityType}`);
            continue;
        }
      } catch (error) {
        console.warn(`[WorldSim] Could not save suggested update: ${update.entityType}.${update.field}`, error);
        continue;
      }

      const afterCampaign = campaignService.getActiveCampaign();
      const after = afterCampaign?.id === campaign.id ? findEntity(afterCampaign, update.entityType, update.entityId) : undefined;
      if (after?.[update.field] === update.proposedValue) {
        const key = JSON.stringify([update.entityType, update.entityId, update.field]);
        if (!attemptedFields.has(key)) {
          attemptedFields.set(key, {
            entityType: update.entityType,
            entityId: update.entityId,
            field: update.field,
            originalValue: before[update.field],
          });
        }
      }
    }
  }

  const finalCampaign = campaignService.getActiveCampaign();
  const changedEntities = new Set<string>();
  let fields = 0;
  if (!finalCampaign || finalCampaign.id !== campaign.id) return { fields, entities: 0 };
  for (const change of attemptedFields.values()) {
    const finalEntity = findEntity(finalCampaign, change.entityType, change.entityId);
    if (!finalEntity || finalEntity[change.field] === change.originalValue) continue;
    fields++;
    changedEntities.add(JSON.stringify([change.entityType, change.entityId]));
  }
  return { fields, entities: changedEntities.size };
}

/** What happened while the party was away, as the text of one Campaign Note. */
const awayNote = (events: WorldEvent[]): string =>
  events.map(({ title, description }) => `${title}\n${description}`).join('\n\n');

/** What applying saved: the text changes, and the title of the note that holds what happened (null if there is none). */
interface SavedChanges {
  fields: number;
  entities: number;
  noteTitle: string | null;
}

/** Writes the approved events into the campaign they were made for: their text changes, and one Campaign Note. */
function saveApproved(campaign: Campaign, approved: WorldEvent[], timePassed: string): SavedChanges {
  const { fields, entities } = applyWorldEventsToCampaign(campaign, approved);
  const title = `While the party was away: ${timePassed.toLowerCase()}`;
  return { fields, entities, noteTitle: keepAsNote(campaign.id, title, awayNote(approved)) ? title : null };
}

/** The request for what happens in `days`; its signal lets Cancel stop the model call. */
function askForEvents(campaign: Campaign, days: number, isMockMode: boolean) {
  return (signal: AbortSignal) => generateWorldEvents(campaign, days, isMockMode, undefined, signal);
}

export const WorldSimulationWizard: React.FC<WorldSimulationWizardProps> = ({
  campaign,
  isMockMode,
  onClose,
  onApplyEvents,
}) => {
  const [step, setStep] = useState<WizardStep>('setup');
  const [daysPassed, setDaysPassed] = useState(7);
  const [events, setEvents] = useState<WorldEvent[]>([]);
  const [approvedIds, setApprovedIds] = useState<Set<string>>(new Set());
  const simRequest = useAiRequest<WorldEvent[]>();
  const error = requestErrorText(simRequest.error, 'An unknown error occurred.');
  // Count the actual field values changed in the store, not approved narrative
  // proposals whose updates may be invalid, missing or already current.
  const [saved, setSaved] = useState<SavedChanges>({ fields: 0, entities: 0, noteTitle: null });
  // The approved proposals are handed to the parent once the
  // DM acknowledges the 'applied' confirmation via the Done button.
  const [approvedEvents, setApprovedEvents] = useState<WorldEvent[]>([]);
  // Tracks which (eventId, updateIndex) pairs have been expanded beyond 3 lines
  const [expandedUpdates, setExpandedUpdates] = useState<Set<string>>(new Set());
  // Guards onApplyEvents so it fires at most once per apply, regardless of
  // whether the DM acknowledges via "Done" or dismisses the 'applied' step
  // through the header close button, Escape, or a backdrop click (#24a) —
  // the parent must always learn that the campaign was mutated.
  const acknowledgedRef = React.useRef(false);

  const selectedLabel =
    DAYS_LABELS.reduce((best, opt) => {
      if (Math.abs(opt.days - daysPassed) < Math.abs(best.days - daysPassed)) return opt;
      return best;
    }, DAYS_LABELS[0]).label;

  const runSimulation = simRequest.run;
  const cancelSimulation = simRequest.cancel;

  const handleSimulate = useCallback(async () => {
    setStep('loading');
    const outcome = await runSimulation(askForEvents(campaign, daysPassed, isMockMode));
    if (outcome.status === 'cancelled') return;
    if (outcome.status === 'error') {
      setStep('setup');
      return;
    }
    setEvents(outcome.data);
    // Default: all events approved
    setApprovedIds(new Set(outcome.data.map(e => e.id)));
    setStep('review');
  }, [campaign, daysPassed, isMockMode, runSimulation]);

  const handleCancelGeneration = useCallback(() => {
    cancelSimulation();
    setStep('setup');
  }, [cancelSimulation]);

  const toggleApproval = (id: string) => {
    setApprovedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleUpdateExpanded = (key: string) => {
    setExpandedUpdates(prev => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const handleApply = () => {
    const approved = events.filter(e => approvedIds.has(e.id));
    setSaved(saveApproved(campaign, approved, selectedLabel));
    setApprovedEvents(approved);
    acknowledgedRef.current = false;
    // Show the 'applied' confirmation first — onApplyEvents (which the
    // parent uses to close the wizard) is deferred until the DM
    // acknowledges via the Done button, so a destructive apply always
    // gives visible feedback instead of the modal vanishing silently.
    setStep('applied');
  };

  // Notifies the parent that the campaign was mutated. Called from the Done
  // button in the normal flow, and also from handleClose below if the DM
  // dismisses the 'applied' confirmation some other way (header X, Escape,
  // backdrop click) — guarded so the parent is never told twice.
  const acknowledgeApplied = useCallback(() => {
    if (acknowledgedRef.current) return;
    acknowledgedRef.current = true;
    onApplyEvents(approvedEvents);
  }, [approvedEvents, onApplyEvents]);

  const handleDone = () => {
    acknowledgeApplied();
  };

  // Wraps onClose so that dismissing the 'applied' step by any means still
  // notifies the parent the campaign was mutated (#24a) before delegating to
  // the real close handler.
  const handleClose = useCallback(() => {
    cancelSimulation();
    if (step === 'applied') {
      acknowledgeApplied();
    }
    onClose();
  }, [cancelSimulation, step, acknowledgeApplied, onClose]);

  const approvedCount = events.filter(e => approvedIds.has(e.id)).length;

  const statusLine =
    step === 'loading'
      ? 'Generating...'
      : step === 'review'
        ? `${events.length} proposal${events.length !== 1 ? 's' : ''}`
        : step === 'applied'
          ? 'Review complete'
          : undefined;

  return (
    <DialogShell isOpen={true} onClose={handleClose} ariaLabel="World Simulation Wizard">
      <DialogPanel size="lg">
        <DialogHeader
          icon="WorldSim"
          eyebrow="Between sessions"
          title="World Simulation"
          description={statusLine}
          onClose={handleClose}
          closeLabel="Close"
        />

        <DialogBody>
          {/* Step: Setup */}
          {step === 'setup' && (
            <div className="space-y-6">
              <div>
                <p className="text-sm leading-relaxed text-slate-300">
                  Explore how the world might change while the players are away. The AI proposes edits to campaign text based on your factions, NPCs, and unresolved plots.
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  The changes you approve are saved, and what happened is kept as one Campaign Note. The campaign’s date does not move.
                </p>
                {campaign.factions.length === 0 && campaign.npcs.length === 0 && (
                  <p className="mt-3 rounded-xl border border-amber-300/25 bg-amber-400/[0.06] px-3.5 py-2.5 text-xs leading-relaxed text-amber-100/90">
                    Your campaign has no factions or NPCs yet. Proposals will be more general. Add people or groups first for richer ideas.
                  </p>
                )}
              </div>

              <div>
                <p id="world-sim-span-label" className="mb-3 text-sm font-semibold text-slate-100">
                  Time elapsed since last session
                </p>

                {/* Preset quick-pick buttons — replaces the misleading linear slider */}
                <div role="group" aria-labelledby="world-sim-span-label" className="flex flex-wrap justify-center gap-2">
                  {DAYS_LABELS.map(opt => {
                    const selected = daysPassed === opt.days;
                    return (
                      <button
                        type="button"
                        key={opt.days}
                        onClick={() => setDaysPassed(opt.days)}
                        aria-pressed={selected}
                        className={twMerge(
                          'min-h-10 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors md:min-h-9',
                          FOCUS_RING,
                          selected
                            ? 'border-amber-300/40 bg-amber-400/[0.08] text-amber-100'
                            : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/[0.18] hover:text-slate-100'
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <p className="mt-4 text-center text-sm text-slate-400">
                  <span className="font-serif text-lg text-amber-200">{selectedLabel}</span>{' '}
                  <span className="tabular-nums">({daysPassed} {daysPassed === 1 ? 'day' : 'days'})</span>
                </p>
              </div>

              {error && (
                <div className="rounded-xl border border-red-400/30 bg-red-500/10 p-3.5 text-sm text-red-200">
                  <strong className="font-semibold text-red-100">Error:</strong> {error}
                </div>
              )}
            </div>
          )}

          {/* Step: Loading */}
          {step === 'loading' && (
            <div className="flex flex-col items-center justify-center space-y-4 py-14 text-center" role="status">
              <Icons.WorldSim className="h-10 w-10 animate-ember text-amber-300" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-200">Considering what might happen while the players are away...</p>
              <p className="max-w-xs text-xs leading-relaxed text-slate-400">
                Weaving faction goals, NPC motivations, and unresolved threads into proposals to review.
              </p>
            </div>
          )}

          {/* Step: Review */}
          {step === 'review' && (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-slate-400">
                Read each event and the changes it suggests. Only what you approve is saved.
              </p>

              {events.length === 0 && (
                <p className="py-8 text-center text-sm italic text-slate-400">
                  The AI returned no proposals. Add goals for factions or NPCs, then generate proposals again.
                </p>
              )}

              <ApproveAll events={events} approved={approvedCount} onChange={setApprovedIds} />

              <div className="space-y-3">
                {events.map(event => {
                  const isApproved = approvedIds.has(event.id);
                  const severityCfg = SEVERITY_CONFIG[event.severity] ?? SEVERITY_CONFIG.minor;
                  const categoryCfg = CATEGORY_CONFIG[event.category] ?? CATEGORY_CONFIG.world;

                  return (
                    <article
                      key={event.id}
                      className={twMerge(
                        'rounded-xl border p-4 transition-[opacity,border-color,background-color]',
                        isApproved
                          ? 'border-white/[0.08] bg-white/[0.03]'
                          : 'border-white/[0.05] bg-transparent opacity-60'
                      )}
                    >
                      {/* Event header */}
                      <div className="mb-2 flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                            <span className={twMerge('rounded-full px-2 py-0.5 text-[11px] font-semibold', severityCfg.classes)}>
                              {severityCfg.label}
                            </span>
                            <span className={twMerge('rounded-full px-2 py-0.5 text-[11px] font-medium', categoryCfg.classes)}>
                              {categoryCfg.label}
                            </span>
                          </div>
                          <h3 className="font-serif text-base font-semibold leading-snug text-slate-50">{event.title}</h3>
                        </div>

                        {/* Approve / Reject toggle */}
                        <button
                          type="button"
                          onClick={() => toggleApproval(event.id)}
                          className={twMerge(
                            'inline-flex min-h-10 flex-shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors md:min-h-8',
                            FOCUS_RING,
                            isApproved
                              ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200 hover:bg-emerald-400/15'
                              : 'border-red-400/30 bg-red-500/10 text-red-200 hover:bg-red-500/15'
                          )}
                          aria-pressed={isApproved}
                        >
                          {isApproved
                            ? <Icons.Check className="h-3.5 w-3.5" aria-hidden="true" />
                            : <Icons.X className="h-3.5 w-3.5" aria-hidden="true" />}
                          {isApproved ? 'Approved' : 'Rejected'}
                        </button>
                      </div>

                      {/* Description */}
                      <p className="mb-3 text-sm leading-relaxed text-slate-300">{event.description}</p>

                      {/* Affected entities */}
                      {event.affectedEntityIds.length > 0 && (
                        <p className="mb-3 text-xs text-slate-300">
                          <span className="font-semibold uppercase tracking-wider text-slate-500">Involves: </span>
                          {event.affectedEntityIds.map((id, idx) => (
                            <span key={id}>
                              {resolveEntityName(campaign, id, event.affectedEntityTypes[idx] ?? '')}
                              {idx < event.affectedEntityIds.length - 1 ? ', ' : ''}
                            </span>
                          ))}
                        </p>
                      )}

                      {/* Proposed changes */}
                      {event.suggestedUpdates.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Suggested text edits</p>
                          {event.suggestedUpdates.map((upd, idx) => {
                            const entityName = resolveEntityName(campaign, upd.entityId, upd.entityType);
                            const updateKey = `${event.id}-${idx}`;
                            const isExpanded = expandedUpdates.has(updateKey);
                            return (
                              // A hairline-separated group, not a third box: the card and the
                              // before/after cells are the only surfaces.
                              <div key={idx} className="space-y-2 border-t border-white/[0.06] pt-2.5 text-xs">
                                <div className="flex flex-wrap items-center gap-1.5 text-slate-400">
                                  <span className="font-semibold text-slate-200">{entityName}</span>
                                  <span aria-hidden="true">—</span>
                                  <span className="italic capitalize">{upd.field}</span>
                                </div>
                                <div className="flex flex-col gap-2 sm:flex-row">
                                  <div className="min-w-0 flex-1 rounded-md border border-white/[0.06] bg-white/[0.02] p-2">
                                    <BeforeHeading campaign={campaign} update={upd} />
                                    <p className={twMerge('leading-relaxed text-slate-400', !isExpanded && 'line-clamp-3')}>
                                      {storedText(campaign, upd) || '(empty)'}
                                    </p>
                                  </div>
                                  <div className="flex flex-shrink-0 items-center justify-center text-slate-500" aria-hidden="true">
                                    <Icons.ChevronRight className="h-3.5 w-3.5 rotate-90 sm:rotate-0" />
                                  </div>
                                  <div className="min-w-0 flex-1 rounded-md border border-emerald-400/20 bg-emerald-400/[0.05] p-2">
                                    <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">After</p>
                                    <p className={twMerge('leading-relaxed text-slate-200', !isExpanded && 'line-clamp-3')}>
                                      {String(upd.proposedValue)}
                                    </p>
                                  </div>
                                </div>
                                {/* Show more / Show less toggle */}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => toggleUpdateExpanded(updateKey)}
                                  aria-expanded={isExpanded}
                                  className="-ml-1.5 min-h-8 px-1.5 py-1 text-xs font-medium text-slate-400 hover:text-amber-200"
                                >
                                  {isExpanded ? 'Show less' : 'Show more'}
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step: Applied */}
          {step === 'applied' && <AppliedSummary {...saved} />}
        </DialogBody>

        {/* Footer */}
        <DialogFooter className="justify-between">
          {step === 'setup' && (
            <>
              <Button variant="ghost" onClick={handleClose}>Cancel</Button>
              <Button variant="primary" onClick={handleSimulate} disabled={false}>
                <Icons.WorldSim className="mr-1.5 h-4 w-4" />
                Simulate World
              </Button>
            </>
          )}

          {step === 'loading' && (
            <>
              <p className="flex-1 text-sm text-slate-400">Please wait...</p>
              <Button variant="ghost" onClick={handleCancelGeneration}>
                Cancel
              </Button>
            </>
          )}

          {step === 'review' && (
            <>
              <Button variant="ghost" onClick={() => setStep('setup')}>
                <Icons.ChevronLeft className="mr-1 h-4 w-4" />
                Back
              </Button>
              <div className="flex items-center gap-3">
                <span className="text-xs tabular-nums text-slate-400">
                  {approvedCount} of {events.length} approved
                </span>
                <Button
                  variant="primary"
                  onClick={handleApply}
                  disabled={approvedCount === 0}
                >
                  <Icons.Check className="mr-1.5 h-4 w-4" />
                  Apply approved changes
                </Button>
              </div>
            </>
          )}

          {step === 'applied' && (
            <div className="flex flex-1 justify-end">
              <Button variant="primary" onClick={handleDone}>Done</Button>
            </div>
          )}
        </DialogFooter>
      </DialogPanel>
    </DialogShell>
  );
};

/** One press to start from none, or to take everything after all. Each proposal keeps its own Approve and Reject. */
function ApproveAll({ events, approved, onChange }: {
  events: WorldEvent[];
  approved: number;
  onChange: (approvedIds: Set<string>) => void;
}) {
  if (events.length < 2) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <p className="min-w-0 flex-1 basis-64 text-sm leading-relaxed text-slate-300">
        All {events.length} are approved to start with. Reject what you don’t want, or start from none.
      </p>
      <Button variant="ghost" size="sm" onClick={() => onChange(new Set(approved > 0 ? [] : events.map(event => event.id)))}>
        {approved > 0 ? 'Reject all' : 'Approve all'}
      </Button>
    </div>
  );
}

function AppliedSummary({ fields, entities, noteTitle }: SavedChanges) {
  return (
    <div className="flex flex-col items-center justify-center space-y-4 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-400/10 ring-1 ring-inset ring-emerald-400/30" aria-hidden="true">
        <Icons.CheckCircle className="h-6 w-6 text-emerald-300" />
      </span>
      <div>
        <p className="font-serif text-lg font-semibold text-slate-50">
          {fields === 0 ? 'No text changes applied' : 'Campaign text updated'}
        </p>
        <p className="mt-1 text-sm text-slate-300">
          {fields === 0
            ? 'No campaign text changed.'
            : `${fields} text change${fields === 1 ? '' : 's'} saved across ${entities} campaign entr${entities === 1 ? 'y' : 'ies'}.`}
        </p>
      </div>
      {noteTitle && (
        <p className="max-w-xs text-sm leading-relaxed text-slate-300">
          What happened is kept in Campaign Notes as “{noteTitle}”.
        </p>
      )}
    </div>
  );
}
