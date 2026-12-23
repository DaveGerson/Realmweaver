/**
 * RecordLink and RecordLinkedText: a name that is a link inside a sentence of a record's page.
 *
 * How to use them:
 *
 *   <RecordLink type="faction" id={faction.id} onNavigate={onNavigate}>the Lamp Wardens</RecordLink>
 *   <RecordLinkedText text={npc.description} onNavigate={onNavigate} />
 *
 * What they are. The look is the design system's one link style and nothing else: the class
 * `rw-link` (semi-bold in the accent, a plain solid underline that thickens under the pointer
 * and the keyboard; Owner Decisions rows 133 and 135). No class is written here beside it, so
 * a correction to the link style in index.css reaches every name on a record's page.
 *
 * The behaviour is the older `EntityLink`'s and `LinkedText`'s, unchanged, through the pieces
 * they are built from: a press (or a mouse resting on the name) opens the record's quick
 * card (`useHoverCard`, `EntityQuickCard`), and the card's own action goes to the record;
 * names in a text are found by the shared matcher (`getMatchingEngine`), from the same
 * candidate list, so a page and the form beside it never disagree about what is a name.
 * Those two components are not used directly because they bring their own colours and a
 * dotted underline, which a page must not have. A name two records share links to the
 * first, with a tooltip naming the others, as before; it gets no wavy line.
 */
import React, { useCallback, useMemo, useSyncExternalStore } from 'react';
import { EntityQuickCard, quickCardIsSheet } from '@/components/common/EntityQuickCard';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { getCampaignLinkCandidates, segmentsFromMatches, type LinkedTextSegment } from '@/components/common/LinkedText';
import { useHoverCard } from '@/components/common/useHoverCard';
import { campaignService } from '@/services/campaignService';
import { getMatchingEngine } from '@/services/linking/engineRegistry';

export type Navigate = (entityType: QuickCardEntityType, entityId: string) => void;

interface RecordLinkProps {
  type: QuickCardEntityType;
  id: string;
  /** Where the quick card's own action goes. */
  onNavigate: Navigate;
  /** The name as the sentence writes it. */
  children: string;
  /** Said under the pointer (the other records a shared name could mean). */
  title?: string;
}

/** Another record's name inside a sentence: the page's link, opening that record's quick card. */
export const RecordLink: React.FC<RecordLinkProps> = ({ type, id, onNavigate, children, title }) => {
  const card = useHoverCard<HTMLButtonElement>(undefined, quickCardIsSheet);
  const { close } = card;
  const closeCard = useCallback(() => close(), [close]);
  const go = useCallback(
    (entityType: QuickCardEntityType, entityId: string) => {
      onNavigate(entityType, entityId);
      close();
    },
    [onNavigate, close],
  );

  return (
    <>
      <button
        ref={card.triggerRef}
        type="button"
        {...card.triggerProps}
        className="rw-link"
        title={title}
        aria-haspopup="dialog"
        aria-expanded={card.isOpen}
        aria-label={`Show quick info for ${children}`}
      >
        {children}
      </button>
      {card.isOpen && card.triggerRect && (
        <EntityQuickCard
          entityType={type}
          entityId={id}
          triggerRect={card.triggerRect}
          anchorRef={card.triggerRef}
          onNavigate={go}
          onClose={closeCard}
          onPointerEnter={card.cardProps.onPointerEnter}
          onPointerLeave={card.cardProps.onPointerLeave}
        />
      )}
    </>
  );
};

type LinkSegment = Extract<LinkedTextSegment, { kind: 'link' }>;

const sharedNameTitle = (segment: LinkSegment) =>
  `Ambiguous: ${segment.alternatives.length + 1} entities are named "${segment.text}". Linked to the first; also: ` +
  segment.alternatives.map((other) => `${other.entityName} (${other.entityType})`).join(', ');

interface RecordLinkedTextProps {
  /** The words to read for the names of the campaign's records. */
  text: string;
  onNavigate: Navigate;
}

/** A text of a record with every name in it as a `RecordLink`. Its words are exactly `text`. */
export const RecordLinkedText: React.FC<RecordLinkedTextProps> = ({ text, onNavigate }) => {
  // The same source the form's LinkedText reads, so the links stay current when a record is renamed.
  const state = useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  const campaign = state.campaigns.find((c) => c.id === state.activeCampaignId);
  const candidates = getCampaignLinkCandidates(campaign);
  const segments = useMemo<LinkedTextSegment[]>(() => {
    if (!text) return [];
    if (candidates.length === 0) return [{ kind: 'plain', text }];
    return segmentsFromMatches(text, getMatchingEngine().findMatches(text, candidates));
  }, [text, candidates]);

  return (
    <>
      {segments.map((segment, index) =>
        segment.kind === 'plain' ? (
          <React.Fragment key={index}>{segment.text}</React.Fragment>
        ) : (
          <RecordLink
            key={index}
            type={segment.entityType}
            id={segment.entityId}
            onNavigate={onNavigate}
            title={segment.alternatives.length > 0 ? sharedNameTitle(segment) : undefined}
          >
            {segment.text}
          </RecordLink>
        ),
      )}
    </>
  );
};
