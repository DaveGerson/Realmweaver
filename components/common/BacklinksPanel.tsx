
/**
 * BacklinksPanel — shows all entities that reference the current entity.
 *
 * Reads the active campaign from the store (reactive via useSyncExternalStore),
 * calls everythingNaming, and renders grouped results with EntityLink entries.
 * Each group is capped at 5 entries and has a "Show all" expander.
 */

import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { campaignService } from '@/services/campaignService';
import { everythingNaming } from '@/components/common/textMentions';
import { leadsNaming, type LeadTie } from '@/utils/leadTies';
import { Button } from '@/components/common/Button';
import { EntityLink } from '@/components/common/EntityLink';
import { Icons } from '@/components/common/Icons';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import type { BacklinkEntry, GroupedBacklinks } from '@/utils/backlinkUtils';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface BacklinksPanelProps {
  entityId: string;
  entityType: string;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

// ─── Group header config ──────────────────────────────────────────────────────

interface GroupConfig {
  icon: React.ComponentType<{ className?: string }>;
  colorClass: string;
  label: string;
}

const GROUP_CONFIG: Record<string, GroupConfig> = {
  npc: {
    icon: Icons.NPCs,
    colorClass: 'text-amber-400',
    label: 'NPCs',
  },
  location: {
    icon: Icons.Locations,
    colorClass: 'text-emerald-400',
    label: 'Locations',
  },
  faction: {
    icon: Icons.Factions,
    colorClass: 'text-violet-400',
    label: 'Factions',
  },
  item: {
    icon: Icons.Items,
    colorClass: 'text-sky-400',
    label: 'Items',
  },
  adventure: {
    icon: Icons.Adventures,
    colorClass: 'text-orange-400',
    label: 'Adventures',
  },
  article: {
    icon: Icons.FileText,
    colorClass: 'text-cyan-400',
    label: 'Articles',
  },
  plot: {
    icon: Icons.Plot,
    colorClass: 'text-yellow-400',
    label: 'Plots',
  },
  scene: {
    icon: Icons.Scenes,
    colorClass: 'text-blue-400',
    label: 'Scenes',
  },
  'session-log': {
    icon: Icons.SessionLog,
    colorClass: 'text-rose-400',
    label: 'Session Logs',
  },
  note: {
    icon: Icons.Notes,
    colorClass: 'text-slate-300',
    label: 'Notes',
  },
};

const DEFAULT_GROUP_CONFIG: GroupConfig = {
  icon: Icons.FileText,
  colorClass: 'text-slate-400',
  label: 'Other',
};

const ENTRIES_CAP = 5;

// ─── Sub-component: one group ─────────────────────────────────────────────────

interface BacklinkGroupProps {
  entityType: string;
  entries: BacklinkEntry[];
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

const BacklinkGroup: React.FC<BacklinkGroupProps> = ({ entityType, entries, onNavigate }) => {
  const [expanded, setExpanded] = useState(false);

  const config = GROUP_CONFIG[entityType] ?? DEFAULT_GROUP_CONFIG;
  const GroupIcon = config.icon;
  const visible = expanded ? entries : entries.slice(0, ENTRIES_CAP);
  const hasMore = entries.length > ENTRIES_CAP;

  return (
    <div className="space-y-1.5">
      {/* Group header */}
      <div className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${config.colorClass}`}>
        <GroupIcon className="w-3.5 h-3.5 flex-shrink-0" />
        <span>{config.label}</span>
        <span className="ml-auto text-slate-500 font-normal normal-case tracking-normal">
          {entries.length}
        </span>
      </div>

      {/* Entries */}
      <ul className="space-y-1 pl-5">
        {visible.map((entry) => (
          // everythingNaming emits one entry per relationship kind, so the same
          // source entity can legitimately appear twice in a group — the label is
          // part of the identity, or the keys collide.
          <li key={`${entry.entityType}-${entry.id}-${entry.relationshipLabel}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
            {onNavigate ? (
              <EntityLink
                entityType={entry.entityType as QuickCardEntityType}
                entityId={entry.id}
                label={entry.name}
                onNavigate={onNavigate}
              />
            ) : (
              <span className="text-slate-300">{entry.name}</span>
            )}
            <span className="text-slate-500 text-xs">({entry.relationshipLabel})</span>
          </li>
        ))}
      </ul>

      {/* Expander */}
      {hasMore && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="ml-5 rounded-md px-1 text-xs text-slate-400 hover:text-slate-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
        >
          {expanded
            ? 'Show fewer'
            : `Show all (${entries.length})`}
        </button>
      )}
    </div>
  );
};

interface LeadsGroupProps<T extends LeadTie> {
  leads: T[];
  onNavigate?: BacklinksPanelProps['onNavigate'];
  /** Under a heading of its owner's: the rows alone. */
  bare?: boolean;
  /** What else to say of a lead, after whether the party knows it. Covered with its title. */
  beside?: (lead: T) => React.ReactNode;
}

/**
 * The leads linked to a record. One the party has not learned keeps its title covered until the GM asks, as on the
 * illustrated page. Key it by the record, so the next record starts covered.
 */
export const LeadsGroup = <T extends LeadTie>({ leads, onNavigate, bare = false, beside }: LeadsGroupProps<T>) => {
  const [open, setOpen] = useState(false);
  const covered = leads.filter((lead) => !lead.learned).length;
  const shown = open ? leads : leads.filter((lead) => lead.learned);

  return (
    <div className="space-y-1.5">
      {!bare && (
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-fuchsia-300">
          <Icons.Lock className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
          <span>Leads</span>
          <span className="ml-auto text-slate-500 font-normal normal-case tracking-normal">{leads.length}</span>
        </div>
      )}
      {shown.length > 0 && (
        <ul className={bare ? 'space-y-1' : 'space-y-1 pl-5'}>
          {shown.map((lead) => (
            <li key={lead.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
              {onNavigate
                ? <EntityLink entityType="secret" entityId={lead.id} label={lead.title} onNavigate={onNavigate} />
                : <span className="text-slate-300">{lead.title}</span>}
              <span className="text-slate-500 text-xs">{lead.learned ? '(the party knows)' : '(not learned yet)'}</span>
              {beside?.(lead)}
            </li>
          ))}
        </ul>
      )}
      {covered > 0 && (
        <Button variant="ghost" size="sm" className={bare ? undefined : 'ml-3'} aria-expanded={open} onClick={() => setOpen((was) => !was)}>
          {open ? 'Cover them again' : `Show ${covered} the party has not learned`}
        </Button>
      )}
    </div>
  );
};

// ─── Main component ───────────────────────────────────────────────────────────

export const BacklinksPanel: React.FC<BacklinksPanelProps> = ({
  entityId,
  entityType,
  onNavigate,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);

  // Reactive subscription so the panel updates when campaign state changes
  const state = useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  const campaign = useMemo(() => {
    return state.campaigns.find((c) => c.id === state.activeCampaignId) ?? null;
  }, [state.campaigns, state.activeCampaignId]);

  // Explicitly typed: the ambient `react` module ships no type declarations
  // in this project, so `useMemo`'s return resolves to `any` and downstream
  // generic inference (Object.entries below) collapses to `unknown`.
  // Annotating the binding restores proper typing for `backlinks`.
  const backlinks: GroupedBacklinks = useMemo((): GroupedBacklinks => {
    if (!campaign) return {};
    return everythingNaming(campaign, entityId, entityType);
  }, [entityId, entityType, campaign]);

  const leads = useMemo(() => leadsNaming(campaign ?? undefined, entityId, entityType), [campaign, entityId, entityType]);

  const groupEntries = Object.entries(backlinks);
  const totalCount = groupEntries.reduce((sum, [, entries]) => sum + entries.length, leads.length);

  return (
    // A hairline card (not a solid slab), and no overflow clipping: the header's
    // focus ring is drawn inset, so nothing cuts it off at the rounded corners.
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.025]">
      {/* Panel header — always visible, acts as collapse toggle */}
      <button
        type="button"
        onClick={() => setIsCollapsed((prev) => !prev)}
        className={`w-full flex items-center gap-2 px-4 py-3 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70 ${isCollapsed ? 'rounded-xl' : 'rounded-t-xl'}`}
        aria-expanded={!isCollapsed}
      >
        <Icons.Link className="w-4 h-4 text-slate-400 flex-shrink-0" aria-hidden="true" />
        <span className="text-sm font-semibold text-slate-100 flex-1">
          Referenced By{isCollapsed && totalCount > 0 ? ` (${totalCount})` : ''}
        </span>
        {!isCollapsed && totalCount > 0 && (
          <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-xs tabular-nums text-slate-300">
            {totalCount}
          </span>
        )}
        {isCollapsed ? (
          <Icons.ChevronDown className="w-4 h-4 text-slate-400" />
        ) : (
          <Icons.ChevronUp className="w-4 h-4 text-slate-400" />
        )}
      </button>

      {/* Panel body */}
      {!isCollapsed && (
        <div className="px-4 pb-4 pt-1 border-t border-white/[0.06]">
          {totalCount === 0 ? (
            <p className="text-sm text-slate-400 italic py-2">
              No other entities reference this one.
            </p>
          ) : (
            <div className="space-y-4 mt-3">
              {groupEntries.map(([type, entries]) => (
                <BacklinkGroup
                  key={type}
                  entityType={type}
                  entries={entries}
                  onNavigate={onNavigate}
                />
              ))}
              {leads.length > 0 && <LeadsGroup key={`${entityType}-${entityId}`} leads={leads} onNavigate={onNavigate} />}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
