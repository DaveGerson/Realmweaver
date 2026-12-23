
/**
 * EntityLink — renders an entity name as a styled inline link.
 *
 * The card's open/close rules are `useHoverCard`'s, shared with the story's
 * name cards: with a mouse, hovering (after a 200ms delay) shows an
 * EntityQuickCard popover, and moving away closes it again. A click — or a
 * tap, or Enter on the focused link — toggles the card, and a card opened that
 * way stays open until it is dismissed (Escape, a press outside it, its close
 * button, or another click on the link). Clicking a card that hover opened
 * pins it. Touch and pen pointers never drive the hover logic.
 *
 * On a phone the card renders as a bottom sheet (see EntityQuickCard), which
 * hover never opens or closes: its backdrop covers the link, so a mouse resting
 * on the link left it as the sheet opened and entered it again as the sheet
 * closed, and the sheet came back after every close.
 * Navigation to the entity is the caller's job, via `onNavigate`.
 *
 * Usage:
 *   <EntityLink
 *     entityType="npc"
 *     entityId={npc.id}
 *     label={npc.name}
 *     onNavigate={(type, id) => { setView(type + 's'); setSelectedId(id); }}
 *   />
 */

import React, { useCallback } from 'react';
import { twMerge } from 'tailwind-merge';
import { EntityQuickCard, quickCardIsSheet } from '@/components/common/EntityQuickCard';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { useHoverCard } from '@/components/common/useHoverCard';
import { leaveHeld } from '@/utils/leaveGuard';

// ─── Accent color per entity type ────────────────────────────────────────────

const ENTITY_TEXT_CLASS: Record<QuickCardEntityType, string> = {
  npc: 'text-amber-400 hover:text-amber-300',
  location: 'text-emerald-400 hover:text-emerald-300',
  faction: 'text-violet-400 hover:text-violet-300',
  item: 'text-sky-400 hover:text-sky-300',
  adventure: 'text-orange-400 hover:text-orange-300',
  article: 'text-cyan-400 hover:text-cyan-300',
  plot: 'text-yellow-400 hover:text-yellow-300',
  'session-log': 'text-rose-400 hover:text-rose-300',
  'player-character': 'text-teal-400 hover:text-teal-300',
  scene: 'text-blue-400 hover:text-blue-300',
  note: 'text-slate-200 hover:text-slate-100',
  secret: 'text-fuchsia-400 hover:text-fuchsia-300',
};

// ─── Props ────────────────────────────────────────────────────────────────────

export interface EntityLinkProps {
  entityType: QuickCardEntityType;
  entityId: string;
  /** Display text or element; defaults to entityId if omitted */
  label?: React.ReactNode;
  /**
   * Called when the user clicks "View" / "Edit" in the popover, or clicks the
   * link text directly. The parent is responsible for navigating to the editor.
   */
  onNavigate: (entityType: QuickCardEntityType, entityId: string) => void;
  /** Additional className to merge onto the trigger element */
  className?: string;
}

// ─── Component ────────────────────────────────────────────────────────────────

export const EntityLink: React.FC<EntityLinkProps> = ({
  entityType,
  entityId,
  label,
  onNavigate,
  className = '',
}) => {
  const card = useHoverCard<HTMLButtonElement>(undefined, quickCardIsSheet);
  const { close } = card;

  const colorClass = ENTITY_TEXT_CLASS[entityType] ?? 'text-slate-300 hover:text-slate-100';

  const closeCard = useCallback(() => close(), [close]);

  // ── Navigate callback passed to card ────────────────────────────────────

  const handleNavigate = useCallback((type: QuickCardEntityType, id: string) => {
    if (!leaveHeld(() => onNavigate(type, id))) onNavigate(type, id);
    close();
  }, [onNavigate, close]);

  const displayContent = label ?? entityId;
  // aria-label must be a plain string; use entityId as fallback when label is a React element
  const ariaLabel = typeof label === 'string' ? `Show quick info for ${label}` : `Show quick info`;

  return (
    <>
      <button
        ref={card.triggerRef}
        type="button"
        {...card.triggerProps}
        className={twMerge(
          'inline underline decoration-dotted underline-offset-2 cursor-pointer',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-sm',
          'transition-colors',
          colorClass,
          className,
        )}
        aria-haspopup="dialog"
        aria-expanded={card.isOpen}
        aria-label={ariaLabel}
      >
        {displayContent}
      </button>

      {card.isOpen && card.triggerRect && (
        <EntityQuickCard
          entityType={entityType}
          entityId={entityId}
          triggerRect={card.triggerRect}
          anchorRef={card.triggerRef}
          pressed={card.openedBy === 'click'}
          onNavigate={handleNavigate}
          onClose={closeCard}
          onPointerEnter={card.cardProps.onPointerEnter}
          onPointerLeave={card.cardProps.onPointerLeave}
        />
      )}
    </>
  );
};
