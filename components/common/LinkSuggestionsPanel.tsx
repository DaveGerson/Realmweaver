
import React, { useId, useMemo, useState } from 'react';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { findLinkSuggestions, type LinkSuggestion } from '@/components/common/linkSuggestions';
import type { EntityCandidate } from '@/services/linking/matchingEngine';
import { getEntityTypeConfig } from '@/utils/entityUtils';
import type { QuickCardEntityType } from './EntityQuickCard';

// ─── Types ────────────────────────────────────────────────────────────────────

/** Props for {@link LinkSuggestionsPanel}. */
export interface LinkSuggestionsPanelProps {
  textFields: string[];
  linkedNpcIds?: string[];
  linkedLocationId?: string | null;
  linkedFactionId?: string | null;
  mentionedEntityIds?: string[];
  allCandidates: EntityCandidate[];
  onAccept: (entityId: string, action: string) => void;
  onDismiss?: (entityId: string) => void;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
  dismissedIds?: Set<string>;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Module-level stable identity so the `dismissedIds` default doesn't defeat
// the suggestions useMemo below: a fresh `new Set()` created inline as a
// default parameter gets a NEW identity on every render, which never equals
// the previous render's default by reference, so the memo (which lists
// `dismissedIds` as a dep) recomputed — and re-ran the O(candidates ×
// matches × textLength) matching engine — on every render (finding #50).
const EMPTY_SET: Set<string> = new Set();

function getEntityTypeColor(entityType: string): string {
  const config = getEntityTypeConfig(entityType);
  return config ? config.color : 'slate';
}

function SuggestionRow({ suggestion, onAccept, onDismiss }: {
  suggestion: LinkSuggestion;
  onAccept: LinkSuggestionsPanelProps['onAccept'];
  onDismiss: LinkSuggestionsPanelProps['onDismiss'];
}) {
  const color = getEntityTypeColor(suggestion.entityType);
  const isAmbiguous = suggestion.sharedNameCount > 1;
  const ambiguityDetail = isAmbiguous
    ? ` (${suggestion.sharedNameCount} entities share this name)`
    : '';
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs ${
        isAmbiguous ? 'rounded-lg border border-amber-400/25 bg-amber-400/[0.05] px-2.5 py-2' : ''
      }`}
    >
      <span className={`min-w-0 flex-1 basis-32 font-medium text-${color}-300 [overflow-wrap:anywhere]`}>
        {suggestion.displayName}
        <span className="ml-1.5 text-slate-400 font-normal">
          ({suggestion.actionLabel})
        </span>
        {isAmbiguous && (
          <span
            className="ml-1.5 text-amber-300 font-normal"
            title={`${suggestion.sharedNameCount} entities share this name — check you're linking the right one`}
          >
            · ambiguous ({suggestion.sharedNameCount} share this name)
          </span>
        )}
      </span>
      {/* Quiet actions: the gold fill stays with the page's one primary action. */}
      <span className="flex items-center gap-1.5 flex-shrink-0">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onAccept(suggestion.entityId, suggestion.actionLabel)}
          aria-label={`${suggestion.actionLabel}: ${suggestion.displayName}${ambiguityDetail}`}
        >
          <Icons.Plus className="w-3 h-3 mr-1" aria-hidden="true" />
          Add
        </Button>
        {onDismiss && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onDismiss(suggestion.entityId)}
            aria-label={`Dismiss suggestion: ${suggestion.displayName}${ambiguityDetail}`}
            className="font-medium text-slate-400"
          >
            Dismiss
          </Button>
        )}
      </span>
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

/** Collapsible review panel listing unlinked entity mentions with individual accept/dismiss actions. */
export const LinkSuggestionsPanel: React.FC<LinkSuggestionsPanelProps> = ({
  textFields,
  linkedNpcIds = [],
  linkedLocationId = null,
  linkedFactionId = null,
  mentionedEntityIds = [],
  allCandidates,
  onAccept,
  onDismiss,
  onNavigate: _onNavigate,
  dismissedIds = EMPTY_SET,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const bodyId = useId();
  const combinedText = textFields.filter(Boolean).join(' ');
  const linkedNpcKey = linkedNpcIds.join('\x00');
  const mentionedKey = mentionedEntityIds.join('\x00');

  const suggestions = useMemo(
    () => findLinkSuggestions(combinedText, allCandidates, {
      npcIds: linkedNpcKey ? linkedNpcKey.split('\x00') : [],
      locationId: linkedLocationId,
      factionId: linkedFactionId,
      mentionedIds: mentionedKey ? mentionedKey.split('\x00') : [],
    }, dismissedIds),
    [combinedText, allCandidates, linkedNpcKey, linkedLocationId, linkedFactionId, mentionedKey, dismissedIds],
  );

  if (suggestions.length === 0) return null;

  const hasAmbiguous = suggestions.some(s => s.sharedNameCount > 1);

  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.025]">
      {/* ── Collapsible Header ──────────────────────────────────────────────── */}
      <button
        type="button"
        onClick={() => setIsExpanded(prev => !prev)}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 pointer-coarse:min-h-11 hover:bg-white/[0.03] transition-colors text-left focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70 ${isExpanded ? 'rounded-t-xl' : 'rounded-xl'}`}
        aria-expanded={isExpanded}
        aria-controls={isExpanded ? bodyId : undefined}
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-slate-300">
          <Icons.Sparkles className="w-3.5 h-3.5 shrink-0 text-amber-300" aria-hidden="true" />
          <span>Link Suggestions</span>
          {hasAmbiguous && (
            <span className="font-normal text-amber-300">· Check shared names</span>
          )}
        </span>
        <span className="flex items-center gap-2 shrink-0">
          <span className="bg-amber-400 text-slate-950 text-xs font-semibold px-1.5 py-0.5 rounded-full leading-none">
            {suggestions.length}
          </span>
          <Icons.ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </span>
      </button>

      {/* ── Body ────────────────────────────────────────────────────────────── */}
      {isExpanded && (
        <div id={bodyId} className="border-t border-white/[0.06] p-3 space-y-2">
          {suggestions.map(suggestion => (
            <SuggestionRow
              key={suggestion.entityId}
              suggestion={suggestion}
              onAccept={onAccept}
              onDismiss={onDismiss}
            />
          ))}
        </div>
      )}
    </div>
  );
};
