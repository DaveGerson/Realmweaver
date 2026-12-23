import React, { useRef, useState } from 'react';
import { Icons } from '../common/Icons';
import { BrandLockup } from '../common/BrandMark';
import { CampaignCrest } from '../common/CampaignCrest';
import { SettingsModal } from '../common/SettingsModal';
import type { Campaign } from '../../types/index';
import type { SaveStatus } from '../../services/campaignService';
import { getModifierSymbol } from '../../utils/keyboardShortcuts';
import { isFeatureVisible } from '../../utils/dmStyleUtils';
import { RealmChatLauncherSlot } from '../RealmChat/launcherSlot';
import { HeaderMenu, menuItemClasses } from './HeaderMenu';
import { useMediaQuery } from './useMediaQuery';
import { useUiStyle } from '../../utils/uiStyle';

interface HeaderProps {
  activeCampaign: Campaign;
  isMockMode: boolean;
  onToggleMockMode: () => void;
  onToggleCoach: () => void;
  onToggleWizard: () => void;
  onToggleWorldSim: () => void;
  onToggleContinuityChecker: () => void;
  continuityIssueCount?: number;
  onSaveCampaign: () => void;
  onAllCampaigns: () => void;
  /** Every campaign, for the menu's one-click "Switch to" list (the open one is left out). */
  campaigns?: Array<Pick<Campaign, 'id' | 'title'>>;
  onSelectCampaign?: (id: string) => void;
  onCreateNew: () => void;
  onImportCampaign: (file: File) => void;
  onShowExportModal: () => void;
  onToggleSidebar?: () => void;
  /** Whether the navigation drawer is open (the hamburger's aria-expanded, below md). */
  isSidebarOpen?: boolean;
  /** The id of the drawer the hamburger controls. */
  sidebarId?: string;
  onShowShortcutsHelp?: () => void;
  onOpenCommandPalette?: () => void;
  saveStatus?: SaveStatus;
  lastSavedAt?: string | null;
}

const HEADER = {
  classic: 'gap-3 border-white/[0.06] surface-glass px-3',
  illustrated: 'gap-1 border-[color:var(--folio-rule)] bg-[color:var(--folio-spine)] px-1.5 sm:gap-3',
} as const;
const SEARCH = {
  classic: 'border-white/[0.08] bg-slate-950/50 text-slate-300 shadow-[inset_0_1px_2px_rgb(0_0_0/0.35)] hover:border-white/15 hover:text-slate-100',
  illustrated: 'border-[color:var(--folio-rule)] bg-[color:var(--folio-inset)] text-[color:var(--folio-ink-secondary)] hover:border-[color:var(--folio-rule-strong)] hover:text-[color:var(--folio-ink)]',
} as const;
const TOOLBELT = {
  classic: 'border-white/[0.07] bg-white/[0.025]',
  illustrated: 'border-[color:var(--folio-rule)] bg-[color:var(--folio-inset)]',
} as const;
const TITLE = {
  classic: 'max-w-[8.5rem] sm:max-w-[10rem] 2xl:max-w-[15rem] font-serif text-[14px] sm:text-[15px] text-slate-100 group-hover:text-white',
  illustrated: '@max-[9rem]/campaign:sr-only max-w-[8.5rem] sm:max-w-[11rem] 2xl:max-w-[16rem] font-display text-[18px] sm:text-[20px] leading-none tracking-tight text-[color:var(--folio-ink)] group-hover:text-[color:var(--folio-rubric)]',
} as const;

const RING = 'focus:outline-hidden focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400/90';
const ICON_BUTTON = `inline-flex flex-shrink-0 items-center justify-center rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-slate-100 pointer-coarse:min-h-10 pointer-coarse:min-w-10 ${RING}`;

/** One tool in the header: always its icon, and its words only where the whole strip fits with them on. */
const ToolButton: React.FC<{
  onClick: () => void;
  ariaLabel: string;
  title: string;
  icon: React.ReactNode;
  label: string;
  children?: React.ReactNode;
}> = ({ onClick, ariaLabel, title, icon, label, children }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={ariaLabel}
    title={title}
    className={`group relative inline-flex flex-shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 pointer-coarse:min-h-10 pointer-coarse:min-w-10 text-[13px] font-medium text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-slate-50 ${RING}`}
  >
    <span className="text-slate-400 transition-colors group-hover:text-amber-300">{icon}</span>
    <span className="hidden min-[1720px]:inline">{label}</span>
    {children}
  </button>
);

const CountBubble: React.FC<{ count: number; className?: string }> = ({ count, className = '' }) => (
  <span className={`flex h-[1.1rem] min-w-[1.1rem] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none tabular-nums text-white ${className}`}>
    {count > 99 ? '99+' : count}
  </span>
);

const MoreOptionsIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" className="h-5 w-5">
    <circle cx="5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="19" cy="12" r="1.8" />
  </svg>
);

/** Mock / Live toggle. Always the first role="switch" on the page (the browser tests rely on it). */
const MockModeSwitch: React.FC<{ isMockMode: boolean; onToggle: () => void }> = ({ isMockMode, onToggle }) => (
  <div className="flex flex-shrink-0 items-center gap-2 pl-1">
    <span className={`hidden lg:inline text-[11px] font-semibold uppercase tracking-[0.14em] ${isMockMode ? 'text-amber-300' : 'text-emerald-300'}`}>
      {isMockMode ? 'Mock Mode' : 'Live AI'}
    </span>
    <button
      type="button"
      onClick={onToggle}
      className="inline-flex w-11 shrink-0 cursor-pointer items-center rounded-full focus:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 pointer-coarse:min-h-[44px]"
      role="switch"
      aria-checked={isMockMode}
      aria-label="Mock Mode"
      title={isMockMode ? 'Mock Mode: AI results are sample content' : 'Live: AI requests go to your AI backend'}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none relative h-6 w-full rounded-full border transition-colors duration-200 ease-out ${
          isMockMode ? 'border-amber-300/40 bg-amber-400/80' : 'border-white/10 bg-slate-700'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-[1.125rem] w-[1.125rem] rounded-full shadow-[0_1px_3px_rgb(0_0_0/0.5)] transition duration-200 ease-out ${
            isMockMode ? 'translate-x-5 bg-slate-950' : 'translate-x-0 bg-slate-200'
          }`}
        />
      </span>
    </button>
  </div>
);

/** On a phone only the states worth seeing show. "Saved" stays in the text for a screen reader. */
const SaveState: React.FC<{ status: SaveStatus; lastSavedAt?: string | null; onRetry: () => void }> = ({ status, lastSavedAt, onRetry }) => {
  const lastSaved = lastSavedAt ? new Date(lastSavedAt).toLocaleTimeString() : 'Never';
  return (
    <div
      className="flex flex-shrink-0 items-center gap-2 text-xs text-slate-400 cursor-help"
      title={`Force save (${getModifierSymbol()}+S) — Last saved: ${lastSaved}`}
    >
      {status === 'saving' && (
        <>
          <span className="h-1.5 w-1.5 rounded-full bg-amber-300 animate-pulse" aria-hidden="true" />
          <span className="text-amber-200 max-sm:sr-only">Saving...</span>
        </>
      )}
      {status === 'saved' && (
        <>
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgb(52_211_153/0.7)] max-sm:hidden" aria-hidden="true" />
          <span className="max-sm:sr-only">Saved</span>
        </>
      )}
      {status === 'error' && (
        <button type="button" onClick={onRetry} className="-m-1.5 flex items-center gap-2 rounded-lg p-1.5 text-red-300 hover:text-red-200 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-red-300/70">
          <span className="h-1.5 w-1.5 rounded-full bg-red-400 max-sm:hidden" aria-hidden="true" />
          <Icons.AlertTriangle className="w-4 h-4 sm:hidden" aria-hidden="true" />
          <span className="max-sm:sr-only">Save Failed (Retry)</span>
        </button>
      )}
      {status === 'quota-warning' && (
        <span
          className="flex items-center gap-2 text-amber-300"
          title="Your browser's local storage is full — this save was written to a fallback IndexedDB store instead. Free up storage space to restore normal saving."
        >
          <Icons.AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="max-sm:sr-only">Saved (fallback storage)</span>
        </span>
      )}
    </div>
  );
};

const Separator = () => <div className="h-px bg-white/[0.07] my-1.5 mx-2" role="separator" />;
const GroupLabel: React.FC<{ children: string }> = ({ children }) => (
  <p className="px-3 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-slate-400" aria-hidden="true">{children}</p>
);

export const Header: React.FC<HeaderProps> = ({
  activeCampaign,
  isMockMode,
  onToggleMockMode,
  onToggleCoach,
  onToggleWizard,
  onToggleWorldSim,
  onToggleContinuityChecker,
  continuityIssueCount = 0,
  onSaveCampaign,
  onAllCampaigns,
  campaigns = [],
  onSelectCampaign,
  onCreateNew,
  onImportCampaign,
  onShowExportModal,
  onToggleSidebar,
  isSidebarOpen = false,
  sidebarId,
  onShowShortcutsHelp,
  onOpenCommandPalette,
  saveStatus = 'saved',
  lastSavedAt,
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const uiStyle = useUiStyle();
  // Below 40rem the tools fold into menus, so a phone never gets a cramped strip beside the title.
  const narrow = useMediaQuery('(width < 40rem)');
  const importInputRef = useRef<HTMLInputElement>(null);

  const dmStyle = activeCampaign.dmStyle ?? 'standard';
  const featureOverrides = activeCampaign.featureOverrides ?? {};
  const showContinuityChecker = isFeatureVisible('continuity-checker', dmStyle, featureOverrides);
  const showKeyboardShortcuts = isFeatureVisible('keyboard-shortcuts', dmStyle, featureOverrides);
  const mod = getModifierSymbol();
  const searchScope = activeCampaign.title.trim() || 'this campaign';
  const searchLabel = `Search in ${searchScope}`;
  const otherCampaigns = onSelectCampaign ? campaigns.filter((c) => c.id !== activeCampaign.id).slice(0, 5) : [];

  const handleFileSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) onImportCampaign(file);
    // Allows importing the same file again.
    event.target.value = '';
  };

  return (
    <>
      <header
        data-workspace-header=""
        className={`relative z-[60] flex h-14 flex-shrink-0 items-center justify-between border-b sm:px-4 ${HEADER[uiStyle]}`}
      >
        <div className="flex min-w-0 items-center gap-1 max-sm:@container/campaign max-sm:flex-1 sm:gap-2 md:gap-3">
          {onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-expanded={isSidebarOpen}
              aria-controls={sidebarId}
              className={`md:hidden -ml-1 inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg p-2 text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white ${RING}`}
              aria-label="Toggle campaign navigation"
              title="Toggle campaign navigation"
            >
              <Icons.Menu className="w-5 h-5" />
            </button>
          )}
          <span className="hidden sm:inline-flex"><BrandLockup /></span>
          <span
            className={`hidden sm:block h-6 w-px ${uiStyle === 'illustrated' ? 'bg-[color:var(--folio-rule)]' : 'bg-white/10'}`}
            aria-hidden="true"
          />
          <HeaderMenu
            layout={narrow ? 'narrow' : 'wide'}
            label="Campaign menu"
            align="start"
            className="relative min-w-0"
            trigger={{
              title: activeCampaign.title,
              className: `group flex min-w-0 max-w-full items-center gap-2 rounded-lg py-1 pl-1 pr-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 transition-colors hover:bg-white/[0.06] @max-[9rem]/campaign:gap-0 @max-[9rem]/campaign:px-0 ${RING}`,
            }}
            triggerContent={
              <>
                <CampaignCrest title={activeCampaign.title} size={26} />
                <span className={`truncate font-semibold transition-colors ${TITLE[uiStyle]}`}>{activeCampaign.title}</span>
                <Icons.ChevronsUpDown className="w-3.5 h-3.5 flex-shrink-0 text-slate-400 transition-colors group-hover:text-slate-200" />
              </>
            }
          >
            {(choose) => (
              <>
                <button type="button" role="menuitem" onClick={choose(onAllCampaigns)} className={`${menuItemClasses} font-medium text-amber-200`}>
                  <Icons.AllCampaigns className="w-4 h-4 text-amber-300" aria-hidden="true" /> All Campaigns
                </button>
                {otherCampaigns.length > 0 && (
                  <div role="group" aria-label="Switch to">
                    <GroupLabel>Switch to</GroupLabel>
                    {otherCampaigns.map((c) => (
                      <button key={c.id} type="button" role="menuitem" onClick={choose(() => onSelectCampaign?.(c.id))} className={menuItemClasses}>
                        <CampaignCrest title={c.title} size={18} />
                        <span className="truncate font-serif">{c.title}</span>
                      </button>
                    ))}
                  </div>
                )}
                <Separator />
                <button type="button" role="menuitem" onClick={choose(onCreateNew)} className={menuItemClasses}>
                  <Icons.Plus className="w-4 h-4 text-slate-400" aria-hidden="true" /> Create New Campaign
                </button>
                <Separator />
                <button type="button" role="menuitem" onClick={choose(() => importInputRef.current?.click())} className={menuItemClasses}>
                  <Icons.FileUp className="w-4 h-4 text-slate-400" aria-hidden="true" /> Import Campaign
                </button>
                <button type="button" role="menuitem" onClick={choose(onShowExportModal)} className={menuItemClasses}>
                  <Icons.FileDown className="w-4 h-4 text-slate-400" aria-hidden="true" /> Export Campaign
                </button>
                {narrow && (
                  <div role="group" aria-label="AI tools">
                    <Separator />
                    <GroupLabel>AI tools</GroupLabel>
                    <button type="button" role="menuitem" onClick={choose(onToggleWizard)} className={menuItemClasses}>
                      <Icons.Wizard className="w-4 h-4 text-slate-400" aria-hidden="true" /> Evocation Wizard
                    </button>
                    <button type="button" role="menuitem" onClick={choose(onToggleWorldSim)} className={menuItemClasses}>
                      <Icons.WorldSim className="w-4 h-4 text-slate-400" aria-hidden="true" /> World Simulation
                    </button>
                  </div>
                )}
              </>
            )}
          </HeaderMenu>
        </div>

        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          {!narrow && (
            <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] sm:gap-2 [&::-webkit-scrollbar]:hidden">
              {onOpenCommandPalette && (
                <button
                  type="button"
                  onClick={onOpenCommandPalette}
                  className={`group flex flex-shrink-0 items-center justify-center lg:justify-start gap-2 rounded-lg border px-2.5 py-1.5 pointer-coarse:min-h-10 pointer-coarse:min-w-10 text-sm transition-colors lg:w-36 2xl:w-56 ${SEARCH[uiStyle]} ${RING}`}
                  title={`${searchLabel} (${mod}+K)`}
                >
                  <Icons.Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 truncate max-lg:sr-only">
                    Search<span className="max-2xl:sr-only"> in {searchScope}</span>
                  </span>
                  <kbd aria-hidden="true" className="ml-auto hidden items-center rounded-md border border-white/10 bg-white/[0.04] px-1 py-0.5 text-[10px] text-slate-400 lg:inline-flex">
                    {mod}+K
                  </kbd>
                </button>
              )}
              <div className={`flex flex-shrink-0 items-center gap-0.5 rounded-xl border p-0.5 ${TOOLBELT[uiStyle]}`}>
                {showContinuityChecker && (
                  <ToolButton
                    onClick={onToggleContinuityChecker}
                    ariaLabel="Check campaign continuity"
                    title="Check Continuity"
                    icon={<Icons.Continuity className="w-4 h-4" />}
                    label="Continuity"
                  >
                    {continuityIssueCount > 0 && <CountBubble count={continuityIssueCount} className="absolute -top-0.5 -right-0.5" />}
                  </ToolButton>
                )}
                <ToolButton
                  onClick={onToggleWizard}
                  ariaLabel="Toggle Evocation Wizard"
                  title="Evocation Wizard"
                  icon={<Icons.Wizard className="w-4 h-4" />}
                  label="Evocation"
                />
                <ToolButton
                  onClick={onToggleWorldSim}
                  ariaLabel="World Simulation — what happened off-screen?"
                  title="World Simulation — what happened off-screen?"
                  icon={<Icons.WorldSim className="w-4 h-4" />}
                  label="World Sim"
                />
                <ToolButton
                  onClick={onToggleCoach}
                  ariaLabel="Toggle Session Weaver"
                  title="Session Weaver"
                  icon={<Icons.Coach className="w-4 h-4" />}
                  label="Session Weaver"
                />
              </div>
              {onShowShortcutsHelp && showKeyboardShortcuts && (
                <button type="button" onClick={onShowShortcutsHelp} className={`max-lg:hidden ${ICON_BUTTON}`} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">
                  <Icons.Keyboard className="w-4 h-4" />
                </button>
              )}
              <button type="button" onClick={() => setSettingsOpen(true)} className={ICON_BUTTON} aria-label="Display settings" title="Display settings">
                <Icons.Sliders className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex flex-shrink-0 items-center gap-1 sm:gap-3">
            <SaveState status={saveStatus} lastSavedAt={lastSavedAt} onRetry={onSaveCampaign} />
            <MockModeSwitch isMockMode={isMockMode} onToggle={onToggleMockMode} />
            <RealmChatLauncherSlot />
            {narrow && (
              <HeaderMenu
                label="Workspace options"
                align="end"
                trigger={{
                  'aria-label': 'More workspace options',
                  title: 'More workspace options',
                  className: `relative inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg p-2 text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white ${RING}`,
                }}
                triggerContent={
                  <>
                    <MoreOptionsIcon />
                    {showContinuityChecker && continuityIssueCount > 0 && (
                      <CountBubble count={continuityIssueCount} className="absolute -top-0.5 -right-0.5" />
                    )}
                  </>
                }
              >
                {(choose) => (
                  <>
                    {onOpenCommandPalette && (
                      <button type="button" role="menuitem" aria-label={`${searchLabel} (${mod}+K)`} onClick={choose(onOpenCommandPalette)} className={menuItemClasses}>
                        <Icons.Search className="w-4 h-4 text-slate-400" aria-hidden="true" />
                        <span>Search</span>
                      </button>
                    )}
                    {showContinuityChecker && (
                      <button type="button" role="menuitem" aria-label="Check campaign continuity" onClick={choose(onToggleContinuityChecker)} className={menuItemClasses}>
                        <Icons.Continuity className="w-4 h-4 text-slate-400" aria-hidden="true" />
                        <span>Check Continuity</span>
                        {continuityIssueCount > 0 && <CountBubble count={continuityIssueCount} className="ml-auto" />}
                      </button>
                    )}
                    <button type="button" role="menuitem" aria-label="Toggle Session Weaver" onClick={choose(onToggleCoach)} className={menuItemClasses}>
                      <Icons.Coach className="w-4 h-4 text-slate-400" aria-hidden="true" />
                      <span>Session Weaver</span>
                    </button>
                    <Separator />
                    <button type="button" role="menuitem" onClick={choose(() => setSettingsOpen(true))} className={menuItemClasses}>
                      <Icons.Sliders className="w-4 h-4 text-slate-400" aria-hidden="true" />
                      <span>Display settings</span>
                    </button>
                  </>
                )}
              </HeaderMenu>
            )}
          </div>
        </div>
      </header>
      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <input type="file" ref={importInputRef} onChange={handleFileSelected} className="hidden" accept=".json" />
    </>
  );
};
