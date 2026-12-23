import React, { useId, useRef } from 'react';
import { twMerge } from 'tailwind-merge';

export interface TabDefinition {
  id: string;
  label: string;
  icon?: React.ElementType;
}

interface TabLayoutProps {
  tabs: TabDefinition[];
  activeTab: string;
  onTabChange: (tabId: string) => void;
  children: React.ReactNode;
  /** Accessible name for this editor's tab list. */
  label?: string;
  /**
   * Below `sm`, lay the tabs out three across (two pairs for four tabs) so every one is
   * on the screen at once, instead of a bar that scrolls sideways with some tabs out of sight.
   * From `sm` up the bar is the same either way.
   */
  phoneGrid?: boolean;
  /** Holds the open tab (a save is under way): no click or key changes it. The tabs keep focus. */
  disabled?: boolean;
}

/** Where an arrow, Home or End moves from tab `current` of `count`; null for any other key. */
function tabIndexAfterKey(key: string, current: number, count: number): number | null {
  if (key === 'ArrowRight') return (current + 1) % count;
  if (key === 'ArrowLeft') return (current - 1 + count) % count;
  if (key === 'Home') return 0;
  return key === 'End' ? count - 1 : null;
}

function tabClasses(isActive: boolean, phoneGrid: boolean, disabled: boolean): string {
  return twMerge(
    'relative flex items-center whitespace-nowrap rounded-t-lg border-b-2 px-4 py-3 text-sm font-medium transition-colors',
    'focus:outline-none focus-visible:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70',
    isActive
      ? 'border-amber-400 text-amber-100 shadow-[0_8px_16px_-12px_var(--color-amber-400)]'
      : 'border-transparent text-slate-400 hover:border-white/20 hover:text-slate-200',
    disabled && 'cursor-not-allowed opacity-60',
    // The phone grid: each tab a cell with its own edge, the open one a lifted surface with a gold edge.
    phoneGrid && 'max-sm:min-h-11 max-sm:justify-center max-sm:whitespace-normal max-sm:rounded-lg max-sm:border max-sm:px-2 max-sm:py-2 max-sm:text-center max-sm:leading-tight',
    phoneGrid && (isActive ? 'max-sm:border-amber-300/40 max-sm:bg-amber-400/[0.08] max-sm:shadow-none' : 'max-sm:border-white/10')
  );
}

export const TabLayout: React.FC<TabLayoutProps> = ({
  tabs,
  activeTab,
  onTabChange,
  children,
  label = 'Editor sections',
  phoneGrid = false,
  disabled = false,
}) => {
  const instanceId = useId();
  const paired = phoneGrid && tabs.length === 4;
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const selectedIndex = Math.max(0, tabs.findIndex(tab => tab.id === activeTab));
  const selectedTab = tabs[selectedIndex];
  const tabDomId = (tabId: string) => `tab-${instanceId}-${tabId}`;
  const panelDomId = (tabId: string) => `panel-${instanceId}-${tabId}`;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, tabId: string) => {
    if (disabled || tabs.length < 2) return;
    const currentIndex = tabs.findIndex(tab => tab.id === tabId);
    const nextIndex = tabIndexAfterKey(event.key, currentIndex, tabs.length);
    if (nextIndex === null) return;

    event.preventDefault();
    const nextTab = tabs[nextIndex];
    onTabChange(nextTab.id);
    tabRefs.current[nextTab.id]?.focus();
  };

  return (
    <div className="flex flex-col">
      <div className={twMerge('border-b border-white/[0.07] overflow-x-auto', phoneGrid && 'max-sm:border-b-0')}>
        <nav
          className={phoneGrid
            ? twMerge('grid gap-1.5 sm:-mb-px sm:flex sm:min-w-max sm:gap-0 sm:space-x-1', paired ? 'grid-cols-2' : 'grid-cols-3')
            : '-mb-px flex min-w-max space-x-1'}
          role="tablist"
          aria-label={label}
          aria-orientation="horizontal"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = selectedTab?.id === tab.id;
            return (
              <button
                key={tab.id}
                ref={element => { tabRefs.current[tab.id] = element; }}
                id={tabDomId(tab.id)}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={panelDomId(tab.id)}
                tabIndex={isActive ? 0 : -1}
                aria-disabled={disabled || undefined}
                onClick={disabled ? undefined : () => onTabChange(tab.id)}
                onKeyDown={event => handleKeyDown(event, tab.id)}
                className={twMerge(tabClasses(isActive, phoneGrid, disabled), paired && 'max-sm:px-1 max-sm:text-xs')}
              >
                {Icon && <Icon className={twMerge('mr-2 h-4 w-4 flex-shrink-0', paired && 'max-sm:hidden', isActive ? 'text-amber-300' : '')} aria-hidden="true" />}
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {tabs.map(tab => {
        const isActive = selectedTab?.id === tab.id;
        return (
          <div
            key={tab.id}
            role="tabpanel"
            id={panelDomId(tab.id)}
            aria-labelledby={tabDomId(tab.id)}
            tabIndex={isActive ? 0 : -1}
            hidden={!isActive}
            className={isActive ? 'mt-6 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/60' : undefined}
          >
            {isActive ? children : null}
          </div>
        );
      })}
    </div>
  );
};
