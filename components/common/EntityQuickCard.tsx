
import React, { useEffect, useLayoutEffect, useRef, useCallback, useState } from 'react';
import ReactDOM from 'react-dom';
import { Icons } from '@/components/common/Icons';
import { inputBaseClasses } from '@/components/common/Textarea';
import { campaignService } from '@/services/campaignService';
import { ENTITY_TYPE_CONFIG } from '@/utils/entityUtils';
import {
  lookupEntity,
  getExpandedDetails,
} from '@/utils/entityDetailExtractors';
import type { QuickCardEntityType, EntityDetail, ExpandedDetail } from '@/utils/entityDetailExtractors';
import { saveEntityField } from '@/utils/entityFieldSave';
import { calculatePopoverPosition } from '@/utils/popoverPosition';

// Re-export so existing consumers importing QuickCardEntityType from here continue to work.
export type { QuickCardEntityType } from '@/utils/entityDetailExtractors';

// ─── Entity type configuration ──────────────────────────────────────────────

interface EntityTypeConfig {
  label: string;
  badgeClass: string;       // the small type badge
  edgeLeftClass: string;    // 2px accent leading edge (desktop popover)
  edgeTopClass: string;     // 2px accent top edge (phone bottom sheet)
  Icon: React.ElementType;
}

/**
 * Literal accent classes per ENTITY_TYPE_CONFIG colour. Static strings (not
 * `bg-${color}-…` templates) so the build-time Tailwind scanner sees them.
 * Every colour ENTITY_TYPE_CONFIG uses has an entry; an unknown one falls
 * back to slate.
 */
const ACCENT_CLASSES: Record<string, { badge: string; edgeLeft: string; edgeTop: string }> = {
  amber:   { badge: 'bg-amber-400/10 text-amber-200 ring-amber-300/25',       edgeLeft: 'border-l-amber-400/80',   edgeTop: 'border-t-amber-400/80' },
  emerald: { badge: 'bg-emerald-400/10 text-emerald-200 ring-emerald-300/25', edgeLeft: 'border-l-emerald-400/80', edgeTop: 'border-t-emerald-400/80' },
  violet:  { badge: 'bg-violet-400/10 text-violet-200 ring-violet-300/25',    edgeLeft: 'border-l-violet-400/80',  edgeTop: 'border-t-violet-400/80' },
  sky:     { badge: 'bg-sky-400/10 text-sky-200 ring-sky-300/25',             edgeLeft: 'border-l-sky-400/80',     edgeTop: 'border-t-sky-400/80' },
  orange:  { badge: 'bg-orange-400/10 text-orange-200 ring-orange-300/25',    edgeLeft: 'border-l-orange-400/80',  edgeTop: 'border-t-orange-400/80' },
  cyan:    { badge: 'bg-cyan-400/10 text-cyan-200 ring-cyan-300/25',          edgeLeft: 'border-l-cyan-400/80',    edgeTop: 'border-t-cyan-400/80' },
  rose:    { badge: 'bg-rose-400/10 text-rose-200 ring-rose-300/25',          edgeLeft: 'border-l-rose-400/80',    edgeTop: 'border-t-rose-400/80' },
  teal:    { badge: 'bg-teal-400/10 text-teal-200 ring-teal-300/25',          edgeLeft: 'border-l-teal-400/80',    edgeTop: 'border-t-teal-400/80' },
  yellow:  { badge: 'bg-yellow-400/10 text-yellow-200 ring-yellow-300/25',    edgeLeft: 'border-l-yellow-400/80',  edgeTop: 'border-t-yellow-400/80' },
  slate:   { badge: 'bg-slate-400/10 text-slate-200 ring-slate-300/25',       edgeLeft: 'border-l-slate-400/80',   edgeTop: 'border-t-slate-400/80' },
  blue:    { badge: 'bg-blue-400/10 text-blue-200 ring-blue-300/25',          edgeLeft: 'border-l-blue-400/80',    edgeTop: 'border-t-blue-400/80' },
  fuchsia: { badge: 'bg-fuchsia-400/10 text-fuchsia-200 ring-fuchsia-300/25', edgeLeft: 'border-l-fuchsia-400/80', edgeTop: 'border-t-fuchsia-400/80' },
};

// Build EntityQuickCard config from the centralized ENTITY_TYPE_CONFIG.
function makeQuickCardConfig(type: QuickCardEntityType): EntityTypeConfig {
  const base = ENTITY_TYPE_CONFIG[type];
  const accent = ACCENT_CLASSES[base.color] ?? ACCENT_CLASSES.slate;
  const singularLabel = base.label.replace(/s$/, '');
  const labelOverrides: Partial<Record<QuickCardEntityType, string>> = {
    'session-log': 'Session',
    'player-character': 'Character',
    npc: 'NPC',
  };
  return {
    label: labelOverrides[type] ?? singularLabel,
    badgeClass: accent.badge,
    edgeLeftClass: accent.edgeLeft,
    edgeTopClass: accent.edgeTop,
    Icon: Icons[base.icon as keyof typeof Icons] as React.ElementType,
  };
}

const ENTITY_CONFIG: Record<QuickCardEntityType, EntityTypeConfig> = {
  npc:              makeQuickCardConfig('npc'),
  location:         makeQuickCardConfig('location'),
  faction:          makeQuickCardConfig('faction'),
  item:             makeQuickCardConfig('item'),
  adventure:        makeQuickCardConfig('adventure'),
  article:          makeQuickCardConfig('article'),
  plot:             makeQuickCardConfig('plot'),
  'session-log':    makeQuickCardConfig('session-log'),
  'player-character': makeQuickCardConfig('player-character'),
  scene:            makeQuickCardConfig('scene'),
};

/** Gap kept between the popover and the trigger / the viewport edge. */
const POPOVER_MARGIN = 8;

/** Below this width the card is a bottom sheet instead of a popover by the link. */
const SHEET_MAX_PX = 768;

/**
 * Whether the card shows as a phone's bottom sheet (a modal whose backdrop covers the link) rather
 * than a popover. `EntityLink` passes this to `useHoverCard` as its `isSheet` rule, so hover never
 * opens or closes a sheet.
 */
export function quickCardIsSheet(): boolean {
  return typeof window !== 'undefined' && window.innerWidth < SHEET_MAX_PX;
}

// ─── EntityQuickCard (the floating card) ─────────────────────────────────────

export interface EntityQuickCardProps {
  entityType: QuickCardEntityType;
  entityId: string;
  triggerRect: DOMRect;
  /**
   * The element that opened the card. A press on it is not an "outside"
   * press, so the trigger's own click can toggle the card closed instead of
   * the card closing on pointerdown and the click re-opening it.
   */
  anchorRef?: React.RefObject<HTMLElement | null>;
  /** Called when user clicks "View" or the card's navigate action */
  onNavigate: (entityType: QuickCardEntityType, entityId: string) => void;
  /** Called when the popover should close */
  onClose: () => void;
  /** Called when the pointer enters the card (keeps it alive during hover) */
  onPointerEnter?: (e: React.PointerEvent) => void;
  /** Called when the pointer leaves the card */
  onPointerLeave?: (e: React.PointerEvent) => void;
}

export const EntityQuickCard: React.FC<EntityQuickCardProps> = React.memo(({
  entityType,
  entityId,
  triggerRect,
  anchorRef,
  onNavigate,
  onClose,
  onPointerEnter,
  onPointerLeave,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const config = ENTITY_CONFIG[entityType];

  const campaign = campaignService.getActiveCampaign();
  const entityData = lookupEntity(entityType, entityId, campaign);

  // Horizontal placement (and a first vertical estimate) from the shared
  // helper; recalculated on every render — isExpanded triggers a re-render.
  const { top, left } = calculatePopoverPosition(triggerRect, isExpanded);

  // ── Mobile bottom sheet ───────────────────────────────────────────────────
  // On screens narrower than 768px, render as a fixed bottom sheet overlay.
  const isMobile = quickCardIsSheet();

  // The helper places the card from an estimated height. Once it has rendered,
  // place it from its real height instead: below the trigger when it fits,
  // above when that fits, otherwise pinned inside the viewport — so an
  // expanded card never runs off the bottom of the screen.
  const [measuredTop, setMeasuredTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (isMobile) return;
    const el = cardRef.current;
    if (!el) return;
    const height = el.offsetHeight;
    const viewportHeight = window.innerHeight;
    const below = triggerRect.bottom + POPOVER_MARGIN;
    const above = triggerRect.top - POPOVER_MARGIN - height;
    let next: number;
    if (below + height <= viewportHeight - POPOVER_MARGIN) next = below;
    else if (above >= POPOVER_MARGIN) next = above;
    else next = Math.max(POPOVER_MARGIN, viewportHeight - POPOVER_MARGIN - height);
    setMeasuredTop(prev => (prev === next ? prev : next));
  });

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Close on outside click
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (anchorRef?.current && anchorRef.current.contains(target)) return;
      if (cardRef.current && !cardRef.current.contains(target)) {
        onClose();
      }
    };
    // Use capture so we intercept before the trigger's own pointer handler
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => document.removeEventListener('pointerdown', handlePointerDown, true);
  }, [onClose, anchorRef]);

  const handleCopyName = useCallback(() => {
    // In a non-secure context (plain http on the home network) `navigator.clipboard` is
    // undefined, so `.writeText` would throw before `.catch` runs: guard first.
    if (entityData?.name && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(entityData.name).catch(() => {
        // The browser may refuse the write (no focus, no permission); silently ignore
      });
    }
    onClose();
  }, [entityData, onClose]);

  const handleNavigate = useCallback(() => {
    onNavigate(entityType, entityId);
    onClose();
  }, [onNavigate, entityType, entityId, onClose]);

  const handleToggleExpand = useCallback(() => {
    setIsExpanded(prev => !prev);
  }, []);

  if (isMobile) {
    return ReactDOM.createPortal(
      <div
        className="fixed inset-0 z-[80] flex flex-col justify-end bg-slate-950/70 backdrop-blur-[2px]"
        onPointerDown={(e) => {
          // Close when tapping the backdrop (not the card itself)
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label={`Quick info: ${entityData?.name ?? 'Entity'}`}
      >
        <div
          ref={cardRef}
          className={`flex w-full flex-col overflow-hidden rounded-t-2xl border border-b-0 border-white/10 border-t-2 ${config.edgeTopClass} bg-slate-900 shadow-float ${isExpanded ? 'max-h-[85vh]' : 'max-h-[70vh]'}`}
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <QuickCardContent
            config={config}
            entityData={entityData}
            entityType={entityType}
            entityId={entityId}
            onNavigate={handleNavigate}
            onCopyName={handleCopyName}
            onClose={onClose}
            isExpanded={isExpanded}
            onToggleExpand={handleToggleExpand}
          />
        </div>
      </div>,
      document.body
    );
  }

  // ── Desktop popover ───────────────────────────────────────────────────────
  return ReactDOM.createPortal(
    <div
      ref={cardRef}
      role="dialog"
      aria-modal="false"
      aria-label={`Quick info: ${entityData?.name ?? 'Entity'}`}
      className={`fixed z-50 flex max-h-[min(80vh,560px)] flex-col overflow-hidden rounded-xl border border-white/10 border-l-2 ${config.edgeLeftClass} bg-slate-900 shadow-float ${isExpanded ? 'w-96' : 'w-72'}`}
      style={{ top: measuredTop ?? top, left }}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <QuickCardContent
        config={config}
        entityData={entityData}
        entityType={entityType}
        entityId={entityId}
        onNavigate={handleNavigate}
        onCopyName={handleCopyName}
        onClose={onClose}
        isExpanded={isExpanded}
        onToggleExpand={handleToggleExpand}
      />
    </div>,
    document.body
  );
});

// ─── Editable field component ─────────────────────────────────────────────────

interface EditableFieldProps {
  label: string;
  value: string;
  fieldKey: string;
  entityType: QuickCardEntityType;
  entityId: string;
  multiline?: boolean;
}

const EditableField: React.FC<EditableFieldProps> = ({
  label,
  value,
  fieldKey,
  entityType,
  entityId,
  multiline,
}) => {
  const [localValue, setLocalValue] = useState(value);
  const [savedIndicator, setSavedIndicator] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync local value if the prop changes (external update from outside)
  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  const handleBlur = useCallback(() => {
    if (localValue === value) return; // no change, skip save
    saveEntityField(entityType, entityId, fieldKey, localValue);
    setSavedIndicator(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setSavedIndicator(false), 1500);
  }, [localValue, value, entityType, entityId, fieldKey]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const fieldClass = `${inputBaseClasses} w-full px-2.5 py-1.5 text-xs leading-relaxed`;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">{label}</span>
        {savedIndicator && (
          <span className="text-xs text-emerald-300 flex items-center gap-0.5">
            <Icons.Check className="w-3 h-3" />
            saved
          </span>
        )}
      </div>
      {multiline ? (
        <textarea
          className={`${fieldClass} min-h-[60px] resize-none`}
          value={localValue}
          onChange={e => setLocalValue(e.target.value)}
          onBlur={handleBlur}
          rows={3}
          aria-label={label}
        />
      ) : (
        <input
          type="text"
          className={fieldClass}
          value={localValue}
          onChange={e => setLocalValue(e.target.value)}
          onBlur={handleBlur}
          aria-label={label}
        />
      )}
    </div>
  );
};

// ─── Inner card content (shared between mobile/desktop) ──────────────────────

interface QuickCardContentProps {
  config: EntityTypeConfig;
  entityData: { name: string; details: EntityDetail[] } | null;
  entityType: QuickCardEntityType;
  entityId: string;
  onNavigate: () => void;
  onCopyName: () => void;
  onClose: () => void;
  isExpanded: boolean;
  onToggleExpand: () => void;
}

/** The action-bar buttons: quiet text controls, 44px tall on a phone. */
const ACTION_CLASS =
  'flex items-center gap-1.5 rounded-md text-xs transition-colors min-h-[44px] sm:min-h-0 py-2 sm:py-1 px-1.5 ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70';

const QuickCardContent: React.FC<QuickCardContentProps> = ({
  config,
  entityData,
  entityType,
  entityId,
  onNavigate,
  onCopyName,
  onClose,
  isExpanded,
  onToggleExpand,
}) => {
  const [pinned, setPinned] = useState(() => campaignService.isPinned(entityType, entityId));
  if (!entityData) {
    return (
      <div className="p-3 text-slate-400 text-sm">
        Entity not found.
      </div>
    );
  }

  // Expanded details are only fetched when the panel is open
  const campaign = isExpanded ? campaignService.getActiveCampaign() : null;
  const expandedDetails: ExpandedDetail[] | null = isExpanded ? getExpandedDetails(entityType, entityId, campaign) : null;

  // Player characters: show read-only expanded data, no editable fields
  const isPlayerCharacter = entityType === 'player-character';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <div className="flex flex-shrink-0 items-start justify-between gap-2 px-3.5 pt-3 pb-2">
        <div className="flex min-w-0 items-start gap-2">
          <config.Icon className="mt-1 w-4 h-4 flex-shrink-0 text-slate-400" aria-hidden="true" />
          <span className="min-w-0 break-words font-serif text-[15px] font-semibold leading-snug text-slate-50">{entityData.name}</span>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${config.badgeClass}`}>
            {config.label}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
            aria-label="Close"
          >
            <Icons.X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Compact details row (collapsed mode only) */}
      {!isExpanded && entityData.details.length > 0 && (
        <dl className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-2.5 space-y-1">
          {entityData.details.map((detail, i) => (
            <div key={i} className="flex gap-2 text-xs">
              <dt className="text-slate-400 flex-shrink-0 w-20 truncate">{detail.label}</dt>
              <dd className="text-slate-200 min-w-0 break-words">{detail.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {/* Expanded details panel — the part that scrolls; header and actions stay put */}
      {isExpanded && (
        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-3.5 pb-3 space-y-3">
          {isPlayerCharacter && (
            <p className="text-xs text-slate-400 italic mb-1">
              Player Characters support read-only preview here. Use the full editor to make changes.
            </p>
          )}
          {expandedDetails && expandedDetails.map((detail, i) => {
            if (!isPlayerCharacter && detail.editable && detail.fieldKey) {
              return (
                <EditableField
                  key={`${detail.fieldKey}-${i}`}
                  label={detail.label}
                  value={detail.value}
                  fieldKey={detail.fieldKey}
                  entityType={entityType}
                  entityId={entityId}
                  multiline={detail.multiline}
                />
              );
            }
            // Read-only row
            return (
              <div key={i} className="space-y-0.5">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">{detail.label}</span>
                <p className="text-slate-200 text-xs leading-relaxed break-words">
                  {detail.value || <span className="text-slate-500 italic">empty</span>}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Action bar */}
      <div className="flex flex-shrink-0 flex-wrap items-center gap-1 border-t border-white/[0.06] px-2.5 py-1.5">
        <button
          type="button"
          onClick={onNavigate}
          className={`${ACTION_CLASS} text-amber-300 hover:text-amber-200`}
          aria-label={`View ${entityData.name}`}
        >
          <Icons.FolderOpen className="w-3.5 h-3.5" />
          View
        </button>
        <button
          type="button"
          onClick={onNavigate}
          className={`${ACTION_CLASS} text-slate-400 hover:text-slate-200`}
          aria-label={`Edit ${entityData.name}`}
        >
          <Icons.Edit className="w-3.5 h-3.5" />
          Edit
        </button>
        <button
          type="button"
          onClick={onToggleExpand}
          className={`${ACTION_CLASS} ${isExpanded ? 'text-amber-300 hover:text-amber-200' : 'text-slate-400 hover:text-slate-200'}`}
          aria-label={isExpanded ? 'Collapse quick card' : 'Expand quick card'}
          aria-expanded={isExpanded}
        >
          {isExpanded
            ? <Icons.Minimize className="w-3.5 h-3.5" />
            : <Icons.Maximize className="w-3.5 h-3.5" />
          }
          {isExpanded ? 'Collapse' : 'Expand'}
        </button>
        <button
          type="button"
          onClick={() => {
            if (pinned) {
              campaignService.unpinEntity(entityType, entityId);
            } else {
              campaignService.pinEntity(entityType, entityId);
            }
            setPinned(prev => !prev);
          }}
          className={`${ACTION_CLASS} ${pinned ? 'text-amber-300 hover:text-amber-200' : 'text-slate-400 hover:text-slate-200'}`}
          aria-label={pinned ? `Unpin ${entityData.name}` : `Pin ${entityData.name}`}
          title={pinned ? 'Unpin from sidebar' : 'Pin to sidebar'}
        >
          {pinned ? <Icons.Star className="w-3.5 h-3.5 fill-current" /> : <Icons.Star className="w-3.5 h-3.5" />}
          {pinned ? 'Pinned' : 'Pin'}
        </button>
        <button
          type="button"
          onClick={onCopyName}
          className={`${ACTION_CLASS} ml-auto text-slate-400 hover:text-slate-200`}
          aria-label={`Copy name: ${entityData.name}`}
        >
          <Icons.Clipboard className="w-3.5 h-3.5" />
          Copy Name
        </button>
      </div>
    </div>
  );
};
