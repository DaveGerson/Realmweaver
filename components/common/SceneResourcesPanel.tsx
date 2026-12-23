
/**
 * SceneResourcesPanel — collapsible inline reference panel for SceneEditor.
 *
 * Resolves NPC IDs and a location ID from campaign data and renders
 * compact detail rows so the GM has zero-click mid-session access to
 * the entities linked to the current scene.
 *
 * It sits inside the editor's own panel, so it is not a box itself: a
 * hairline-topped section whose entries are hairline `rounded-xl` rows —
 * never a third nested slab.
 */

import React, { useId, useState } from 'react';
import { Icons } from '@/components/common/Icons';
import { EntityLink } from '@/components/common/EntityLink';
import type { Campaign, NPC, Location } from '@/types/index';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';

// ─── Props ────────────────────────────────────────────────────────────────────

export interface SceneResourcesPanelProps {
  npcIds: string[];
  locationId?: string;
  campaign: Campaign;
  onNavigate?: (entityType: string, entityId: string) => void;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Extract the first N sentences from a block of text. */
function firstSentences(text: string, count: number): string {
  if (!text) return '';
  // Split on sentence-ending punctuation followed by whitespace or end-of-string.
  const sentences = text.match(/[^.!?]*[.!?]+(?:\s|$)|[^.!?]+$/g) ?? [];
  return sentences.slice(0, count).join(' ').trim();
}

/** A hairline row — the one surface every entry in this panel uses. */
const ROW_CLASSES = 'rounded-xl border border-white/[0.07] bg-white/[0.025] p-3';

// ─── NPC Card ─────────────────────────────────────────────────────────────────

interface NpcCardProps {
  npc: NPC;
  factionName?: string;
  factionId?: string;
  onNavigate?: (entityType: string, entityId: string) => void;
}

const NpcCard: React.FC<NpcCardProps> = ({ npc, factionName, factionId, onNavigate }) => {
  const nav = onNavigate as ((t: QuickCardEntityType, id: string) => void) | undefined;

  return (
    <div className={`${ROW_CLASSES} min-w-0 space-y-1.5`}>
      {/* Name */}
      <div className="font-serif text-[15px] font-semibold leading-tight text-slate-100">
        {nav ? (
          <EntityLink
            entityType="npc"
            entityId={npc.id}
            label={npc.name}
            onNavigate={nav}
          />
        ) : (
          <span className="text-amber-200">{npc.name}</span>
        )}
      </div>

      {/* Faction badge */}
      {factionId && factionName && nav && (
        <div className="text-xs">
          <EntityLink
            entityType="faction"
            entityId={factionId}
            label={factionName}
            onNavigate={nav}
            className="rounded-full border border-violet-400/25 bg-violet-400/10 px-2 py-0.5 text-xs text-violet-200 no-underline hover:text-violet-100"
          />
        </div>
      )}
      {factionId && factionName && !nav && (
        <span className="inline-block rounded-full border border-violet-400/25 bg-violet-400/10 px-2 py-0.5 text-xs text-violet-200">
          {factionName}
        </span>
      )}

      {/* Traits */}
      {npc.traits && (
        <p className="text-xs text-slate-300 leading-snug line-clamp-1" title={npc.traits}>
          {npc.traits}
        </p>
      )}

      {/* Motivation */}
      {npc.motivations && (
        <p className="text-xs text-slate-400 italic leading-snug line-clamp-1" title={npc.motivations}>
          {npc.motivations}
        </p>
      )}

      {/* Example quote */}
      {npc.exampleQuote && (
        <p
          className="font-serif text-xs text-amber-200/85 italic leading-snug line-clamp-1 border-l-2 border-amber-400/40 pl-2"
          title={npc.exampleQuote}
        >
          &ldquo;{npc.exampleQuote}&rdquo;
        </p>
      )}

      {/* Stats reference */}
      {npc.stats && (
        <p
          className="text-xs text-slate-400 font-mono leading-snug line-clamp-1"
          title={npc.stats}
        >
          {npc.stats}
        </p>
      )}
    </div>
  );
};

// ─── Location Card ────────────────────────────────────────────────────────────

interface LocationCardProps {
  location: Location;
  onNavigate?: (entityType: string, entityId: string) => void;
}

const LocationCard: React.FC<LocationCardProps> = ({ location, onNavigate }) => {
  const [secretsExpanded, setSecretsExpanded] = useState(false);
  const secretsId = useId();
  const nav = onNavigate as ((t: QuickCardEntityType, id: string) => void) | undefined;

  const readAloudSnippet = firstSentences(location.description, 2);

  return (
    <div className={`${ROW_CLASSES} space-y-2`}>
      {/* Name */}
      <div className="font-serif text-[15px] font-semibold leading-tight text-slate-100">
        {nav ? (
          <EntityLink
            entityType="location"
            entityId={location.id}
            label={location.name}
            onNavigate={nav}
          />
        ) : (
          <span className="text-emerald-200">{location.name}</span>
        )}
      </div>

      {/* Read-aloud blockquote (first 2 sentences) */}
      {readAloudSnippet && (
        <blockquote className="font-serif text-[13px] text-amber-100/80 italic leading-relaxed border-l-2 border-amber-400/40 pl-2.5">
          {readAloudSnippet}
        </blockquote>
      )}

      {/* Secrets — collapsible, GM-only */}
      {location.secrets && (
        <div>
          <button
            type="button"
            onClick={() => setSecretsExpanded(prev => !prev)}
            aria-expanded={secretsExpanded}
            aria-controls={secretsId}
            className="-mx-1 flex min-h-8 items-center gap-1 rounded-md px-1 text-xs font-medium text-fuchsia-300 transition-colors hover:text-fuchsia-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
          >
            {secretsExpanded ? (
              <Icons.ChevronUp className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Icons.ChevronDown className="w-3 h-3" aria-hidden="true" />
            )}
            GM Secrets
          </button>
          {secretsExpanded && (
            <p id={secretsId} className="mt-1 border-l-2 border-fuchsia-400/40 pl-2.5 text-xs leading-relaxed text-slate-300">
              {location.secrets}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

// ─── Main Panel ───────────────────────────────────────────────────────────────

export const SceneResourcesPanel: React.FC<SceneResourcesPanelProps> = ({
  npcIds,
  locationId,
  campaign,
  onNavigate,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const bodyId = useId();

  // Resolve entities from campaign
  const npcs = npcIds
    .map(id => campaign.npcs.find(n => n.id === id))
    .filter((n): n is NPC => n !== undefined);

  const location = locationId
    ? campaign.locations.find(l => l.id === locationId)
    : undefined;

  const hasContent = npcs.length > 0 || location !== undefined;

  return (
    <section className="border-t border-white/[0.06] pt-4">
      {/* Panel header — always visible, toggles body */}
      <button
        type="button"
        onClick={() => setIsExpanded(prev => !prev)}
        aria-expanded={isExpanded}
        aria-controls={bodyId}
        className="group -mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
      >
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-serif text-[15px] font-semibold text-slate-100">Scene Resources</span>
          {hasContent && (
            <span className="text-xs text-slate-400">
              {[npcs.length > 0 && `${npcs.length} NPC${npcs.length !== 1 ? 's' : ''}`, location && '1 location']
                .filter(Boolean)
                .join(', ')}
            </span>
          )}
        </span>
        {isExpanded ? (
          <Icons.ChevronUp className="w-4 h-4 text-slate-400 flex-shrink-0" aria-hidden="true" />
        ) : (
          <Icons.ChevronDown className="w-4 h-4 text-slate-400 flex-shrink-0" aria-hidden="true" />
        )}
      </button>

      {/* Panel body */}
      {isExpanded && (
        <div id={bodyId} className="mt-3 space-y-4">
          {!hasContent && (
            <p className="text-sm text-slate-400 italic">
              Link NPCs or a location above and their notes gather here, ready for the table.
            </p>
          )}

          {/* NPC section */}
          {npcs.length > 0 && (
            <div>
              <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400 mb-2 flex items-center gap-1.5">
                <Icons.NPCs className="w-3.5 h-3.5" aria-hidden="true" />
                NPCs Involved
              </h4>
              {/* 2-column on md+, 1-column on mobile */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {npcs.map(npc => {
                  const faction = npc.factionId
                    ? campaign.factions.find(f => f.id === npc.factionId)
                    : undefined;
                  return (
                    <NpcCard
                      key={npc.id}
                      npc={npc}
                      factionId={faction?.id}
                      factionName={faction?.name}
                      onNavigate={onNavigate}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {/* Location section */}
          {location && (
            <div>
              <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400 mb-2 flex items-center gap-1.5">
                <Icons.Locations className="w-3.5 h-3.5" aria-hidden="true" />
                Location
              </h4>
              <LocationCard location={location} onNavigate={onNavigate} />
            </div>
          )}
        </div>
      )}
    </section>
  );
};
