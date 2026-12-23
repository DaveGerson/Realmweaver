
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { reconcileEntityFormData } from '../../utils/formReconciliation';
import type { Article, ArticleCategory, Campaign } from '../../types/index';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { DialogShell } from '../common/DialogShell';
import { DialogPanel, DialogHeader, DialogBody, DialogFooter } from '../common/DialogFrame';
import { PageTitle } from '../common/PageHeader';
import { MentionInput, resolveMentionCandidates, findMentionedIdsInText } from '../common/MentionInput';
import { EntityHistoryManager } from '../common/EntityHistoryManager';
import { RegenerateButton } from '../common/RegenerateButton';
import { buildEntityContext } from '../../utils/entityUtils';
import { EntityLink } from '../common/EntityLink';
import { LinkedTextWell } from '../common/LinkedTextWell';
import { fieldLabelClasses } from '../common/fieldStyles';
import { campaignService } from '../../services/campaignService';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { BacklinksPanel } from '../common/BacklinksPanel';
import { inputBaseClasses } from '../common/Textarea';
import { useDebouncedFieldCommit } from '../../hooks/useDebouncedFieldCommit';
import { EntityAliasesField } from './EntityAliasesField';
import {
  extractCitedLoreCandidates,
  verifyCandidateSourceBinding,
  computeSourceFingerprint,
  type CitedLoreCandidate,
  type CitedLoreDerivationKind,
} from '../../utils/citedLoreExtractor';

interface AcceptedCiteReceipt {
  receiptId: string;
  candidateIds: string[];
  statements: string[];
  previousRelatedEntityIds: string[];
  sourceFingerprint: string;
}

const PROVENANCE_LABELS: Record<CitedLoreDerivationKind, string> = {
  extracted: 'Extracted',
  reported: 'Reported / Disputed',
  inferred: 'Inferred',
};

const PROVENANCE_BADGE_CLASSES: Record<CitedLoreDerivationKind, string> = {
  extracted: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
  reported: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
  inferred: 'bg-sky-500/10 text-sky-300 border-sky-500/25',
};

interface ArticleEditorProps {
  /**
   * Rendered as the live preview of an unsaved draft (chat generator, generator
   * preview dialogs, RealmChat): no page header and no Delete. The synthetic
   * `id: 'preview'` those previews use counts too.
   */
  isPreview?: boolean;
  article: Article;
  allArticles: Article[];
  // Optional props
  allNpcs?: any[];
  allLocations?: any[];
  allFactions?: any[];
  campaign?: Campaign;
  onUpdate: (id: string, updatedData: Partial<Article>) => void;
  onDelete: (id: string) => void;
  isMockMode: boolean;
  campaignContext?: string;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

const categoryOptions: ArticleCategory[] = ['lore', 'history', 'cosmology'];

export const ArticleEditor: React.FC<ArticleEditorProps> = ({ article, allArticles, allNpcs: propAllNpcs, allLocations: propAllLocations, allFactions: propAllFactions, campaign, onUpdate, onDelete, isMockMode, campaignContext, onNavigate, isPreview = false }) => {
  const isDraftPreview = isPreview || article.id === 'preview';
  const [formData, setFormData] = useState(article);
  const { confirm } = useConfirmDialog();

  const allNpcs = propAllNpcs ?? campaign?.npcs ?? [];
  const allLocations = propAllLocations ?? campaign?.locations ?? [];
  const allFactions = propAllFactions ?? campaign?.factions ?? [];

  // Tracks the last `article` prop we've reconciled against, so incoming prop
  // updates can be merged field-by-field instead of overwriting formData wholesale.
  const prevArticleRef = useRef(article);

  useEffect(() => {
    const prevArticle = prevArticleRef.current;
    if (prevArticle !== article) {
      setFormData(prev => reconcileEntityFormData(prev, prevArticle, article));
    }
    prevArticleRef.current = article;
  }, [article]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (formData[e.target.name as keyof Article] !== article[e.target.name as keyof Article]) {
      onUpdate(article.id, { [e.target.name]: e.target.value });
    }
  };

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const { name, value } = e.target;
    const finalValue = value === "none" ? undefined : value;
    setFormData(prev => ({ ...prev, [name]: finalValue }));
    onUpdate(article.id, { [name]: finalValue });
  };
  
  const handleRelatedEntityToggle = (entityId: string) => {
      const currentRelated = formData.relatedEntityIds || [];
      const newRelated = currentRelated.includes(entityId)
        ? currentRelated.filter(id => id !== entityId)
        : [...currentRelated, entityId];
        
      setFormData(prev => ({ ...prev, relatedEntityIds: newRelated }));
      onUpdate(article.id, { relatedEntityIds: newRelated });
  }

  const handleDelete = async () => {
    const confirmed = await confirm('Delete Article', `Are you sure you want to delete the article "${article.title}"? This cannot be undone.`, { variant: 'danger' });
    if (confirmed) {
      onDelete(article.id);
    }
  }

  // Store writes are debounced per field and keyed to the entity id by
  // useDebouncedFieldCommit, which flushes pending edits when the edited
  // entity changes under this same mounted editor or on unmount, so text
  // typed inside the debounce window is committed to the entity it was
  // typed against (finding #70).
  const { commit: commitMentionField } = useDebouncedFieldCommit<Article>(article.id, onUpdate);
  const handleMentionFieldChange = (field: keyof Article) => (value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    commitMentionField(field, value);
  };

  // --- @-mention tracking across all MentionInput fields ---
  // Candidates already known to be mentioned (from a prior session), used both to
  // hydrate MentionInput's internal map and to seed each field's initial ID set.
  const mentionCandidates = useMemo(
    () => resolveMentionCandidates(campaign, article.mentionedEntityIds),
    [campaign, article.mentionedEntityIds],
  );
  // Per-field mention ID sets. Kept in a ref, not state — nothing renders off
  // of this value directly, it exists purely so handleMentionedIdsChange can
  // compute the merged set without writing to the store from inside a
  // setState updater (React invokes functional updaters during the render
  // phase, and StrictMode intentionally double-invokes them — doing the
  // store write there fired it twice).
  const mentionedIdsByFieldRef = useRef<Record<string, string[]>>({
    content: findMentionedIdsInText(article.content, mentionCandidates),
  });
  // Last merged id set actually written to the store. MentionInput reports
  // its field's id set on every keystroke even when that set hasn't changed,
  // so without this the store (and every useSyncExternalStore subscriber)
  // would still churn once per character (finding #70).
  const lastMergedIdsKeyRef = useRef<string>(
    Array.from(new Set(Object.values(mentionedIdsByFieldRef.current).flat())).sort().join('\u0000'),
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
      content: findMentionedIdsInText(article.content, mentionCandidates),
    };
    lastMergedIdsKeyRef.current =
      Array.from(new Set(Object.values(mentionedIdsByFieldRef.current).flat())).sort().join(String.fromCharCode(0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article.id]);
  // Reports the merged set of mentioned IDs (across every mention field) whenever any field changes.
  const handleMentionedIdsChange = (field: string) => (ids: string[]) => {
    const next = { ...mentionedIdsByFieldRef.current, [field]: ids };
    mentionedIdsByFieldRef.current = next;
    const merged = Array.from(new Set(Object.values(next).flat()));
    const mergedKey = merged.slice().sort().join('\u0000');
    if (mergedKey === lastMergedIdsKeyRef.current) return;
    lastMergedIdsKeyRef.current = mergedKey;
    setFormData(fd => ({ ...fd, mentionedEntityIds: merged }));
    onUpdate(article.id, { mentionedEntityIds: merged });
  };

  const handleFieldRegenerate = (field: 'content') => (newValue: string) => {
    setFormData(prev => ({ ...prev, [field]: newValue }));
    onUpdate(article.id, { [field]: newValue });
  };

  const articleEntityContext = buildEntityContext('article', formData);

  const effectiveCampaign = useMemo<Campaign>(
    () => ({
      id: campaign?.id ?? 'local-campaign',
      title: campaign?.title ?? 'Campaign',
      settingType: campaign?.settingType ?? 'custom',
      setting: campaign?.setting ?? '',
      articles: allArticles ?? campaign?.articles ?? [],
      adventures: campaign?.adventures ?? [],
      npcs: allNpcs,
      locations: allLocations,
      factions: allFactions,
      items: campaign?.items ?? [],
      sessionLogs: campaign?.sessionLogs ?? [],
      playerCharacters: campaign?.playerCharacters ?? [],
      plots: campaign?.plots ?? [],
      notes: campaign?.notes ?? [],
      secrets: campaign?.secrets ?? [],
    }),
    [campaign, allArticles, allNpcs, allLocations, allFactions],
  );

  const [isCitedFactsOpen, setIsCitedFactsOpen] = useState(false);
  const [provenanceFilter, setProvenanceFilter] = useState<'all' | CitedLoreDerivationKind>('all');
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>([]);
  const [acceptedCandidateIds, setAcceptedCandidateIds] = useState<string[]>([]);
  const [lastReceipt, setLastReceipt] = useState<AcceptedCiteReceipt | null>(null);
  const [pinnedCandidates, setPinnedCandidates] = useState<CitedLoreCandidate[]>(() =>
    extractCitedLoreCandidates(article, effectiveCampaign),
  );

  // Reset per-article review state when navigating between articles
  useEffect(() => {
    setIsCitedFactsOpen(false);
    setProvenanceFilter('all');
    setSelectedCandidateIds([]);
    setAcceptedCandidateIds([]);
    setLastReceipt(null);
    setPinnedCandidates(extractCitedLoreCandidates(article, effectiveCampaign));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article.id]);

  // Combine pinned source-bound candidates (so source edits surface drift) with any newly written candidates
  const citedCandidates = useMemo(() => {
    const fresh = extractCitedLoreCandidates(formData, effectiveCampaign);
    if (pinnedCandidates.length === 0) return fresh;
    const merged: CitedLoreCandidate[] = [...pinnedCandidates];
    const seenSemanticKeys = new Set(
      pinnedCandidates.map(c => `${c.subjectId}|${c.predicate}|${c.objectId ?? c.objectName}|${c.derivationKind}`),
    );
    for (const candidate of fresh) {
      const semanticKey = `${candidate.subjectId}|${candidate.predicate}|${candidate.objectId ?? candidate.objectName}|${candidate.derivationKind}`;
      if (!seenSemanticKeys.has(semanticKey)) {
        seenSemanticKeys.add(semanticKey);
        merged.push(candidate);
      }
    }
    return merged;
  }, [formData, effectiveCampaign, pinnedCandidates]);

  const filteredCandidates = useMemo(
    () =>
      provenanceFilter === 'all'
        ? citedCandidates
        : citedCandidates.filter(c => c.derivationKind === provenanceFilter),
    [citedCandidates, provenanceFilter],
  );

  const handleOpenCitedFacts = () => {
    setPinnedCandidates(prev => (prev.length > 0 ? prev : extractCitedLoreCandidates(formData, effectiveCampaign)));
    setIsCitedFactsOpen(true);
  };

  const handleRefreshCitedBindings = () => {
    setPinnedCandidates(extractCitedLoreCandidates(formData, effectiveCampaign));
    setSelectedCandidateIds([]);
  };

  const handleToggleCandidateSelection = (candidateId: string) => {
    setSelectedCandidateIds(prev =>
      prev.includes(candidateId) ? prev.filter(id => id !== candidateId) : [...prev, candidateId],
    );
  };

  const acceptCandidateList = (targets: CitedLoreCandidate[]) => {
    if (targets.length === 0) return;
    const previousRelatedEntityIds = [...(formData.relatedEntityIds || [])];
    const entityIdsToLink: string[] = [];
    for (const candidate of targets) {
      if (candidate.subjectId) entityIdsToLink.push(candidate.subjectId);
      if (candidate.objectId) entityIdsToLink.push(candidate.objectId);
    }
    const nextRelatedEntityIds = Array.from(new Set([...previousRelatedEntityIds, ...entityIdsToLink]));
    const sourceFingerprint = computeSourceFingerprint(formData.content);
    const receiptId = `rcpt-${article.id}-${targets.length}-${sourceFingerprint.slice(-6)}`;

    setFormData(prev => ({ ...prev, relatedEntityIds: nextRelatedEntityIds }));
    onUpdate(article.id, { relatedEntityIds: nextRelatedEntityIds });
    (campaignService as { updateArticle?: (id: string, data: Partial<Article>) => void }).updateArticle?.(article.id, {
      relatedEntityIds: nextRelatedEntityIds,
    });

    setAcceptedCandidateIds(prev => Array.from(new Set([...prev, ...targets.map(t => t.id)])));
    setSelectedCandidateIds([]);
    setLastReceipt({
      receiptId,
      candidateIds: targets.map(t => t.id),
      statements: targets.map(t => t.statement),
      previousRelatedEntityIds,
      sourceFingerprint,
    });
  };

  const handleAcceptIntoConnections = () => {
    const targets =
      selectedCandidateIds.length > 0
        ? citedCandidates.filter(c => selectedCandidateIds.includes(c.id))
        : filteredCandidates;
    acceptCandidateList(targets);
  };

  const handleUndoReceipt = () => {
    if (!lastReceipt) return;
    const restored = lastReceipt.previousRelatedEntityIds;
    setFormData(prev => ({ ...prev, relatedEntityIds: restored }));
    onUpdate(article.id, { relatedEntityIds: restored });
    (campaignService as { updateArticle?: (id: string, data: Partial<Article>) => void }).updateArticle?.(article.id, {
      relatedEntityIds: restored,
    });
    const undoneSet = new Set(lastReceipt.candidateIds);
    setAcceptedCandidateIds(prev => prev.filter(id => !undoneSet.has(id)));
    setLastReceipt(null);
  };

  // The ancestor walk tracks visited ids: imported or batch-generated data can carry a
  // parent cycle (validation never checks referential cycles), and an unguarded walk
  // would spin forever on the main thread during render.
  const possibleParents = allArticles.filter(a => {
    if (a.id === article.id) return false;
    const visited = new Set<string>([a.id]);
    let current = a;
    while (current.parentArticleId) {
      if (current.parentArticleId === article.id) return false;
      if (visited.has(current.parentArticleId)) break;
      visited.add(current.parentArticleId);
      const parent = allArticles.find(p => p.id === current.parentArticleId);
      if (!parent) break;
      current = parent;
    }
    return true;
  });

  const subArticles = allArticles.filter(a => (article.subArticleIds || []).includes(a.id));

  return (
    <div className={isDraftPreview ? 'h-full overflow-y-auto custom-scrollbar px-4 py-4 sm:px-5' : 'p-4 sm:p-6 md:p-8 h-full overflow-y-auto custom-scrollbar space-y-8 animate-fade-in'}>
      {!isDraftPreview && (
        <header className="flex flex-wrap justify-between items-start gap-x-4 gap-y-3">
          <div className="min-w-0 space-y-2">
              <PageTitle eyebrow="Lorebook" icon="FileCode" title={formData.title || 'Untitled article'} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleOpenCitedFacts}>
              <Icons.Quote className="w-3.5 h-3.5 mr-2" />
              Cited Facts
            </Button>
            <Button variant="danger" size="sm" onClick={handleDelete}>
              <Icons.Trash className="w-3.5 h-3.5 mr-2" />
              Delete Article
            </Button>
          </div>
        </header>
      )}

      {/* In a draft preview the host (chat generator, preview dialog) is the frame. */}
      <div className={isDraftPreview ? 'space-y-6' : 'space-y-6 bg-slate-900/55 p-4 sm:p-6 rounded-2xl border border-white/[0.06] shadow-card'}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className={`${fieldLabelClasses} mb-1.5`}>Article Title</label>
              <input
                type="text"
                name="title"
                value={formData.title}
                onChange={handleChange}
                onBlur={handleBlur}
                className={`${inputBaseClasses} w-full px-3 py-2`}
              />
            </div>
            <div>
                <label className={`${fieldLabelClasses} mb-1.5`}>Category</label>
                <select
                    name="category"
                    value={formData.category}
                    onChange={handleSelectChange}
                    className={`${inputBaseClasses} w-full px-3 py-2 capitalize`}
                >
                    {categoryOptions.map(c => (
                        <option key={c} value={c} className="capitalize">{c}</option>
                    ))}
                </select>
            </div>
        </div>

        <EntityAliasesField
          entityId={article.id}
          primaryName={formData.title}
          aliases={formData.aliases}
          onChange={(next) => {
            setFormData((prev) => ({ ...prev, aliases: next }));
            onUpdate(article.id, { aliases: next });
          }}
        />

        <div>
          <div className="flex justify-between items-center mb-1.5">
            <div className="flex items-center">
              <label className={fieldLabelClasses}>Content</label>
              <RegenerateButton entityId={article.id} fieldName="content" currentValue={formData.content} entityType="Article" entityContext={articleEntityContext} onRegenerate={handleFieldRegenerate('content')} isMockMode={isMockMode} campaignContext={campaignContext} />
            </div>
          </div>
          <MentionInput
            value={formData.content}
            onChange={handleMentionFieldChange('content')}
            onMentionedIdsChange={handleMentionedIdsChange('content')}
            initialMentions={mentionCandidates}
            rows={15}
            placeholder="Write the article content here... (type @ to mention entities)"
          />
        </div>
        <LinkedTextWell className="-mt-3" text={formData.content} onNavigate={onNavigate} />
        
        {/* Related Entities Section */}
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
            <label className={`${fieldLabelClasses} mb-3`}>Related Entities</label>
            {/* EntityLink chips for currently-selected entities */}
            {(formData.relatedEntityIds || []).length > 0 && onNavigate && (() => {
                const selectedLinks: React.ReactNode[] = [];
                for (const id of formData.relatedEntityIds || []) {
                    const npc = allNpcs.find((n: any) => n.id === id);
                    if (npc) { selectedLinks.push(<EntityLink key={id} entityType="npc" entityId={id} label={npc.name} onNavigate={onNavigate!} />); continue; }
                    const loc = allLocations.find((l: any) => l.id === id);
                    if (loc) { selectedLinks.push(<EntityLink key={id} entityType="location" entityId={id} label={loc.name} onNavigate={onNavigate!} />); continue; }
                    const fac = allFactions.find((f: any) => f.id === id);
                    if (fac) { selectedLinks.push(<EntityLink key={id} entityType="faction" entityId={id} label={fac.name} onNavigate={onNavigate!} />); }
                }
                return selectedLinks.length > 0 ? (
                    <div className="flex flex-wrap gap-2 mb-3 pb-3 border-b border-white/[0.06]">
                        {selectedLinks}
                    </div>
                ) : null;
            })()}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-h-60 overflow-y-auto custom-scrollbar">
                <EntityList title="NPCs" entities={allNpcs} selectedIds={formData.relatedEntityIds || []} onToggle={handleRelatedEntityToggle} />
                <EntityList title="Locations" entities={allLocations} selectedIds={formData.relatedEntityIds || []} onToggle={handleRelatedEntityToggle} />
                <EntityList title="Factions" entities={allFactions} selectedIds={formData.relatedEntityIds || []} onToggle={handleRelatedEntityToggle} />
            </div>
             {(allNpcs.length === 0 && allLocations.length === 0 && allFactions.length === 0) && (
                <p className="text-sm text-slate-400 italic py-1">Create NPCs, Locations, or Factions to link them here.</p>
            )}
        </div>

        {campaign && (
          <EntityHistoryManager
              subjectId={article.id}
              subjectType="article"
              campaign={campaign}
              onUpdateEntity={(type, id, changes) => {
                  if (type === 'npc') campaignService.updateNpc(id, changes);
                  if (type === 'location') campaignService.updateLocation(id, changes);
              }}
          />
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
                <label className={`${fieldLabelClasses} mb-1.5`}>Parent Article</label>
                <select
                    name="parentArticleId"
                    value={formData.parentArticleId || "none"}
                    onChange={handleSelectChange}
                    className={`${inputBaseClasses} w-full px-3 py-2`}
                >
                    <option value="none">-- None (Top Level) --</option>
                    {possibleParents.map(a => (
                        <option key={a.id} value={a.id}>{a.title}</option>
                    ))}
                </select>
                {formData.parentArticleId && onNavigate && (
                    <div className="mt-1.5">
                        <EntityLink
                            entityType="article"
                            entityId={formData.parentArticleId}
                            label={allArticles.find(a => a.id === formData.parentArticleId)?.title}
                            onNavigate={onNavigate}
                        />
                    </div>
                )}
            </div>

            <div>
                 <label className={`${fieldLabelClasses} mb-1.5`}>Sub-Articles</label>
                 {subArticles.length > 0 ? (
                    <ul className="space-y-1 mt-2">
                        {subArticles.map(a => (
                            <li key={a.id} className="flex items-center gap-1.5 text-sm text-slate-300">
                                <Icons.FileText className="w-3 h-3 text-slate-500 flex-shrink-0" />
                                {onNavigate ? (
                                    <EntityLink
                                        entityType="article"
                                        entityId={a.id}
                                        label={a.title}
                                        onNavigate={onNavigate}
                                    />
                                ) : a.title}
                            </li>
                        ))}
                    </ul>
                 ) : (
                    <p className="text-sm text-slate-400 italic mt-2">No sub-articles yet — set this article as another's parent to nest it here.</p>
                 )}
            </div>
        </div>

        {/* Backlinks Panel */}
        {!isDraftPreview && <BacklinksPanel entityId={article.id} entityType="article" onNavigate={onNavigate} />}

      </div>

      <DialogShell
        isOpen={isCitedFactsOpen}
        onClose={() => setIsCitedFactsOpen(false)}
        ariaLabel="Cited Facts"
      >
        <DialogPanel size="lg">
          <DialogHeader
            icon="Quote"
            eyebrow="Prose-First Citation Review"
            title="Cited Facts"
            description="Review semantic claims extracted from this passage alongside their bound source excerpts."
            onClose={() => setIsCitedFactsOpen(false)}
            closeLabel="Close Cited Facts"
            actions={
              <Button variant="ghost" size="sm" onClick={handleRefreshCitedBindings}>
                <Icons.RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                Refresh from passage
              </Button>
            }
          />
          <DialogBody className="space-y-4">
            {/* Provenance Filter Chips */}
            <div
              className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] pb-3"
              role="group"
              aria-label="Filter cited candidates by provenance"
            >
              {(
                [
                  { key: 'all', label: `All (${citedCandidates.length})` },
                  {
                    key: 'extracted',
                    label: `Extracted (${citedCandidates.filter(c => c.derivationKind === 'extracted').length})`,
                  },
                  {
                    key: 'reported',
                    label: `Reported / Disputed (${citedCandidates.filter(c => c.derivationKind === 'reported').length})`,
                  },
                  {
                    key: 'inferred',
                    label: `Inferred (${citedCandidates.filter(c => c.derivationKind === 'inferred').length})`,
                  },
                ] as const
              ).map(chip => {
                const isActive = provenanceFilter === chip.key;
                return (
                  <button
                    key={chip.key}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setProvenanceFilter(chip.key)}
                    className={
                      isActive
                        ? 'rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-xs font-medium text-amber-200 transition-colors'
                        : 'rounded-full border border-white/10 bg-slate-800/70 px-3 py-1 text-xs font-medium text-slate-300 hover:border-white/20 hover:text-slate-100 transition-colors'
                    }
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            {/* Acceptance Receipt / Undo Banner */}
            {lastReceipt && (
              <div
                role="status"
                data-testid="cited-lore-receipt"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-medium text-amber-200">
                    Accepted {lastReceipt.candidateIds.length} cited{' '}
                    {lastReceipt.candidateIds.length === 1 ? 'claim' : 'claims'} into article connections · Receipt{' '}
                    <span className="font-mono text-xs text-amber-300">{lastReceipt.receiptId}</span>
                  </p>
                  <p className="text-xs text-slate-300 truncate">{lastReceipt.statements.join(' · ')}</p>
                </div>
                <Button variant="ghost" size="sm" onClick={handleUndoReceipt}>
                  <Icons.History className="w-3.5 h-3.5 mr-1.5" />
                  Undo acceptance
                </Button>
              </div>
            )}

            {/* Candidate Cards */}
            {filteredCandidates.length === 0 ? (
              <div className="rounded-xl border border-white/[0.06] bg-slate-950/40 p-6 text-center text-sm text-slate-400">
                No cited lore candidates match this view. Mention campaign NPCs, Locations, Factions, or Items in the
                article prose to extract source-bound claims.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredCandidates.map(candidate => {
                  const bindingStatus = verifyCandidateSourceBinding(candidate, formData.content);
                  const isExact = bindingStatus.status === 'exact';
                  const isSelected = selectedCandidateIds.includes(candidate.id);
                  const isAccepted = acceptedCandidateIds.includes(candidate.id);

                  return (
                    <div
                      key={candidate.id}
                      data-testid={`cited-candidate-${candidate.id}`}
                      className="rounded-xl border border-white/[0.08] bg-slate-800/60 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <label className="flex items-start gap-2.5 cursor-pointer min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleCandidateSelection(candidate.id)}
                            aria-label={`Select ${candidate.statement}`}
                            className="mt-1 h-4 w-4 flex-shrink-0"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-sm font-semibold text-slate-100">{candidate.statement}</p>
                            <p className="text-xs text-slate-400">
                              <span className="text-slate-200 font-medium">{candidate.subjectName}</span>
                              {' · '}
                              <span className="font-mono text-[11px] text-amber-300/90">{candidate.predicate}</span>
                              {' · '}
                              <span className="text-slate-200 font-medium">{candidate.objectName}</span>
                            </p>
                          </div>
                        </label>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${PROVENANCE_BADGE_CLASSES[candidate.derivationKind]}`}
                          >
                            {PROVENANCE_LABELS[candidate.derivationKind]}
                          </span>
                          <span
                            className={
                              isExact
                                ? 'inline-flex items-center rounded-full border border-white/10 bg-slate-900/80 px-2.5 py-0.5 text-[11px] font-medium text-slate-300'
                                : 'inline-flex items-center rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-medium text-rose-300'
                            }
                          >
                            {isExact ? 'Bound to passage' : 'Passage edited — review source'}
                          </span>
                          {isAccepted && (
                            <span className="inline-flex items-center rounded-full border border-amber-400/30 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
                              Accepted
                            </span>
                          )}
                        </div>
                      </div>

                      <blockquote className="rounded-lg border-l-2 border-amber-400/40 bg-slate-950/50 px-3.5 py-2 font-serif text-xs italic leading-relaxed text-slate-300">
                        “{candidate.sourceBinding.excerpt}”
                        <span className="ml-2 not-italic font-mono text-[10px] text-slate-500">
                          [{candidate.sourceBinding.startOffset}–{candidate.sourceBinding.endOffset}
                          {bindingStatus.status === 'relocated'
                            ? ` → relocated @${bindingStatus.currentOffset}`
                            : bindingStatus.status === 'stale'
                              ? ' · stale'
                              : ''}
                          ]
                        </span>
                      </blockquote>

                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => acceptCandidateList([candidate])}
                          aria-label={`Accept ${candidate.statement}`}
                        >
                          <Icons.Check className="w-3.5 h-3.5 mr-1.5" />
                          {isAccepted ? 'Accepted into connections' : 'Accept claim'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" size="sm" onClick={() => setIsCitedFactsOpen(false)}>
              Close
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleAcceptIntoConnections}
              disabled={filteredCandidates.length === 0}
            >
              <Icons.Link className="w-3.5 h-3.5 mr-1.5" />
              Accept into article connections
            </Button>
          </DialogFooter>
        </DialogPanel>
      </DialogShell>
    </div>
  );
};

const EntityList = ({ title, entities, selectedIds, onToggle }: { title: string, entities: {id: string, name: string}[], selectedIds: string[], onToggle: (id: string) => void }) => {
    if (entities.length === 0) return null;
    return (
        <div className="min-w-0">
            <h4 className="text-[11px] font-semibold text-slate-400 uppercase tracking-[0.14em] mb-1.5">{title}</h4>
            <div className="space-y-0.5">
                {entities.map(entity => (
                    <label key={entity.id} className="flex min-h-10 items-center gap-2 rounded-lg px-1.5 py-1 cursor-pointer transition-colors hover:bg-white/[0.04] md:min-h-0">
                        <input
                            type="checkbox"
                            checked={selectedIds.includes(entity.id)}
                            onChange={() => onToggle(entity.id)}
                            className="h-4 w-4 flex-shrink-0"
                        />
                        <span className="text-sm text-slate-300 truncate">{entity.name}</span>
                    </label>
                ))}
            </div>
        </div>
    )
}
