import { useCallback, useEffect, useRef, useState } from 'react';
import type { Campaign, EditorView } from '@/types/index';
import type { CampaignState } from '@/services/campaignService';
import { campaignService } from '@/services/campaignService';
import type { DocRouteTarget } from './useEntitySelection';
import { formatAppUrl, isEntityView, parseAppUrl, type AppRoute, type DocUrlView } from '@/utils/appRoutes';

export interface WorkspaceSelectedIds {
  adventureId: string | null;
  sceneId: string | null;
  npcId: string | null;
  locationId: string | null;
  factionId: string | null;
  itemId: string | null;
  articleId: string | null;
  sessionLogId: string | null;
  playerCharacterId: string | null;
  plotId: string | null;
  noteId: string | null;
}

interface WorkspacePlace {
  appStatus: CampaignState['appStatus'];
  activeCampaignId: string | null;
  activeView: EditorView;
  bestiaryOnly: boolean;
  selectedIds: WorkspaceSelectedIds;
}

export interface UseUrlNavigationParams extends WorkspacePlace {
  campaigns: Campaign[];
  /** The title page is up: the address stays the root until the person goes somewhere. */
  held: boolean;
  applyRouteSelection: (route: DocRouteTarget, fallbackView?: EditorView) => void;
}

const VIEW_TO_ID_KEY: Partial<Record<DocUrlView, keyof WorkspaceSelectedIds>> = {
  npcs: 'npcId',
  locations: 'locationId',
  factions: 'factionId',
  items: 'itemId',
  lorebook: 'articleId',
  'session-logs': 'sessionLogId',
  'player-characters': 'playerCharacterId',
  plots: 'plotId',
  notes: 'noteId',
};

function campaignRoute(docId: string, { activeView: view, bestiaryOnly, selectedIds }: WorkspacePlace): AppRoute {
  if (view === 'adventures') {
    const { adventureId, sceneId } = selectedIds;
    return { kind: 'doc', docId, view, adventureId, entityId: adventureId, sceneId };
  }
  const key = VIEW_TO_ID_KEY[view];
  const entityId = key && isEntityView(view) ? selectedIds[key] : null;
  return { kind: 'doc', docId, view, entityId, bestiaryOnly: view === 'npcs' && bestiaryOnly && !entityId };
}

/** The address of where the workspace stands, or null while it is still starting. */
export function routeForWorkspace(place: WorkspacePlace): AppRoute | null {
  switch (place.appStatus) {
    case 'welcome':
      return { kind: 'root' };
    case 'selecting':
      return { kind: 'library' };
    case 'creating':
      return { kind: 'new' };
    case 'editing':
      return place.activeCampaignId ? campaignRoute(place.activeCampaignId, place) : null;
    case 'loading':
      return null;
  }
}

function writeHistory(mode: 'push' | 'replace', url: string): void {
  try {
    if (mode === 'push') window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
  } catch {
    // A sandboxed frame may refuse the History API. The app works without it.
  }
}

/**
 * Keeps the browser's address in step with the workspace, so Back and Forward move between pages and an address can
 * be bookmarked. An address that names a campaign this browser does not hold leaves the workspace where it is.
 */
export function useUrlNavigation({ campaigns, held, applyRouteSelection, ...place }: UseUrlNavigationParams): void {
  const { appStatus, activeCampaignId } = place;
  const target = routeForWorkspace(place);
  const nextUrl = target ? formatAppUrl(target) : null;
  const [opened, setOpened] = useState(false);
  // The first write corrects the address the page loaded at. Later ones are places of their own.
  const replaceNext = useRef(true);

  const goTo = useCallback((route: AppRoute | null) => {
    if (route?.kind === 'library' && appStatus !== 'selecting') campaignService.switchToCampaignSelector();
    if (route?.kind === 'new' && appStatus !== 'creating') campaignService.prepareNewCampaign();
    if (route?.kind === 'root' && campaigns.length > 0) campaignService.switchToCampaignSelector();
    if (route?.kind === 'root' && campaigns.length === 0) campaignService.showWelcome();
    if (route?.kind !== 'doc' || !campaigns.some((campaign) => campaign.id === route.docId)) return;
    if (activeCampaignId !== route.docId) campaignService.selectCampaign(route.docId);
    applyRouteSelection(route, 'tonight');
  }, [appStatus, activeCampaignId, campaigns, applyRouteSelection]);

  // The address the page loaded at, once the store has finished starting.
  useEffect(() => {
    if (opened || appStatus === 'loading') return;
    const route = parseAppUrl(window.location.pathname);
    if (route?.kind !== 'root') goTo(route);
    setOpened(true);
  }, [opened, appStatus, goTo]);

  useEffect(() => {
    const onPopState = () => {
      if (appStatus === 'loading') return;
      // Whatever the workspace settles on is written over the entry the browser moved to, never after it.
      replaceNext.current = true;
      goTo(parseAppUrl(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [appStatus, goTo]);

  useEffect(() => {
    if (!opened || held || !nextUrl) return;
    if (nextUrl !== window.location.pathname) writeHistory(replaceNext.current ? 'replace' : 'push', nextUrl);
    replaceNext.current = false;
  }, [nextUrl, opened, held]);
}
