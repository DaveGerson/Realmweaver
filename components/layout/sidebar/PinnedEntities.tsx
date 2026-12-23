
import React from 'react';
import { Icons } from '@/components/common/Icons';
import type { Campaign } from '@/types/index';
import type { CommandPaletteEntityType } from '@/components/common/CommandPalette';
import { RECENT_TYPE_ICON, RECENT_TYPE_COLOR, resolvePinnedEntityName } from './sidebarUtils';

interface PinnedEntitiesProps {
  campaign: Campaign;
  pinnedEntities: Array<{ type: string; id: string }>;
  onSelectPinned: (type: string, id: string) => void;
  onUnpin: (type: string, id: string) => void;
}

export const PinnedEntities: React.FC<PinnedEntitiesProps> = React.memo(({
  campaign,
  pinnedEntities,
  onSelectPinned,
  onUnpin,
}) => {
  if (pinnedEntities.length === 0) return null;

  return (
    <div className="mt-4">
      <div className="flex items-center gap-1.5 px-2.5 pb-1.5">
        <Icons.Star className="w-3 h-3 text-amber-400" />
        <h3 className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-[0.18em]">Pinned</h3>
      </div>
      <div className="space-y-0.5">
        {pinnedEntities.slice(0, 15).map(pinned => {
          const iconKey = RECENT_TYPE_ICON[pinned.type as CommandPaletteEntityType];
          const Icon = iconKey ? Icons[iconKey] : Icons.Star;
          const colorClass = RECENT_TYPE_COLOR[pinned.type as CommandPaletteEntityType] ?? 'text-slate-400';
          const name = resolvePinnedEntityName(campaign, pinned.type, pinned.id);
          if (!name) return null;
          return (
            <div key={`${pinned.type}-${pinned.id}`} className="flex items-center group">
              <button
                onClick={() => onSelectPinned(pinned.type, pinned.id)}
                className="flex-1 flex items-center gap-2.5 px-2.5 py-1.5 min-h-[40px] md:min-h-0 text-[13px] rounded-lg text-slate-400 hover:bg-white/[0.05] hover:text-slate-100 transition-colors min-w-0"
                title={name}
              >
                <Icon className={`w-3.5 h-3.5 flex-shrink-0 ${colorClass}`} />
                <span className="truncate">{name}</span>
              </button>
              <button
                onClick={() => onUnpin(pinned.type, pinned.id)}
                className="mr-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md text-slate-500 transition-all hover:bg-white/[0.07] hover:text-slate-200 md:h-6 md:w-6 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 md:group-focus-within:opacity-100"
                title="Unpin"
                aria-label={`Unpin ${name}`}
              >
                <Icons.X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
});
