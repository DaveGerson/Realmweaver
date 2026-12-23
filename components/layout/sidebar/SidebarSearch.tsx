
import React from 'react';
import { Icons } from '@/components/common/Icons';

interface SidebarSearchProps {
  filterText: string;
  onFilterChange: (value: string) => void;
  onClear: () => void;
}

export const SidebarSearch: React.FC<SidebarSearchProps> = ({ filterText, onFilterChange, onClear }) => {
  return (
    <div className="mb-2">
      <div className="relative">
        <Icons.Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
        <input
          type="text"
          value={filterText}
          onChange={(e) => onFilterChange(e.target.value)}
          placeholder="Filter names..."
          aria-label="Filter names"
          className="w-full rounded-lg border border-white/[0.08] bg-slate-950/50 pl-8 pr-7 py-1.5 text-[13px] text-slate-200 placeholder:text-slate-400 shadow-[inset_0_1px_2px_rgb(0_0_0/0.35)] transition-colors hover:border-white/[0.14] focus:outline-none focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/10"
        />
        {filterText && (
          <button
            onClick={onClear}
            title="Clear filter"
            aria-label="Clear filter"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:text-slate-200"
          >
            <Icons.X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
