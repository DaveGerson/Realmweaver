import type { EditorView } from '@/types/navigation';

/**
 * The page's address map: `parseAppUrl` turns `/library`, `/new` or `/doc/:id/:view/:entityId` into an `AppRoute`,
 * and `formatAppUrl` turns it back.
 */

/** Views inside a campaign that have URL segments (`/doc/:id/:view`). */
export type DocUrlView = EditorView;

/** Views that accept a trailing `/:entityId` path segment. */
export type EntityUrlView =
  | 'npcs'
  | 'locations'
  | 'factions'
  | 'items'
  | 'adventures'
  | 'lorebook'
  | 'session-logs'
  | 'player-characters'
  | 'plots'
  | 'notes';

export type AppRoute =
  | { kind: 'root' }
  | { kind: 'library' }
  | { kind: 'new' }
  | {
      kind: 'doc';
      docId: string;
      view?: DocUrlView;
      entityId?: string | null;
      adventureId?: string | null;
      sceneId?: string | null;
      bestiaryOnly?: boolean;
    };

const VALID_DOC_VIEWS: Record<DocUrlView, true> = {
  tonight: true,
  setting: true,
  npcs: true,
  locations: true,
  factions: true,
  items: true,
  adventures: true,
  lorebook: true,
  'session-logs': true,
  'player-characters': true,
  plots: true,
  notes: true,
  combat: true,
  relationships: true,
  'session-runner': true,
  secrets: true,
};

const ENTITY_VIEWS: ReadonlySet<DocUrlView> = new Set<EntityUrlView>([
  'npcs',
  'locations',
  'factions',
  'items',
  'adventures',
  'lorebook',
  'session-logs',
  'player-characters',
  'plots',
  'notes',
]);

export function isDocUrlView(value: string): value is DocUrlView {
  return Object.prototype.hasOwnProperty.call(VALID_DOC_VIEWS, value);
}

export function isEntityView(view: DocUrlView): view is EntityUrlView {
  return ENTITY_VIEWS.has(view);
}

function decodeSegment(segment: string): string | null {
  try {
    const decoded = decodeURIComponent(segment);
    return decoded.length > 0 ? decoded : null;
  } catch {
    return null;
  }
}

function splitPath(pathname: string): string[] | null {
  const trimmed = pathname.replace(/\/+$/, '') || '/';
  if (trimmed === '/') return [];
  const raw = trimmed.slice(1).split('/');
  const out: string[] = [];
  for (const part of raw) {
    if (!part) return null;
    const decoded = decodeSegment(part);
    if (decoded === null) return null;
    out.push(decoded);
  }
  return out;
}

function parseDocSceneRoute(docId: string, segments: string[]): AppRoute | null {
  if (segments.length !== 6 || segments[2] !== 'adventures' || segments[4] !== 'scenes') {
    return null;
  }
  return {
    kind: 'doc',
    docId,
    view: 'adventures',
    adventureId: segments[3],
    entityId: segments[3],
    sceneId: segments[5],
  };
}

function parseDocRoute(segments: string[]): AppRoute | null {
  if (segments.length < 2) return null;
  const docId = segments[1];
  if (segments.length === 2) return { kind: 'doc', docId };

  const viewSeg = segments[2];
  if (viewSeg === 'bestiary') {
    return segments.length === 3
      ? { kind: 'doc', docId, view: 'npcs', bestiaryOnly: true }
      : null;
  }
  if (!isDocUrlView(viewSeg)) return null;

  if (segments.length === 3) return { kind: 'doc', docId, view: viewSeg };
  if (segments.length === 4 && isEntityView(viewSeg)) {
    const entityId = segments[3];
    return viewSeg === 'adventures'
      ? { kind: 'doc', docId, view: 'adventures', adventureId: entityId, entityId }
      : { kind: 'doc', docId, view: viewSeg, entityId };
  }
  return parseDocSceneRoute(docId, segments);
}

/** Parse a browser pathname into a typed AppRoute, or null if unrecognized. */
export function parseAppUrl(pathname: string): AppRoute | null {
  const segments = splitPath(pathname);
  if (segments === null) return null;
  if (segments.length === 0) return { kind: 'root' };
  const head = segments[0];
  if (head === 'library' && segments.length === 1) return { kind: 'library' };
  if (head === 'new' && segments.length === 1) return { kind: 'new' };
  if (head === 'doc') return parseDocRoute(segments);
  return null;
}

function formatAdventureUrl(base: string, route: Extract<AppRoute, { kind: 'doc' }>): string {
  if (route.adventureId && route.sceneId) {
    return `${base}/adventures/${encodeURIComponent(route.adventureId)}/scenes/${encodeURIComponent(route.sceneId)}`;
  }
  const advId = route.adventureId ?? route.entityId;
  return advId ? `${base}/adventures/${encodeURIComponent(advId)}` : `${base}/adventures`;
}

function formatDocUrl(route: Extract<AppRoute, { kind: 'doc' }>): string {
  const base = `/doc/${encodeURIComponent(route.docId)}`;
  if (!route.view) return base;
  if (route.view === 'npcs' && route.bestiaryOnly && !route.entityId) return `${base}/bestiary`;
  if (route.view === 'adventures') return formatAdventureUrl(base, route);
  if (route.entityId && isEntityView(route.view)) {
    return `${base}/${route.view}/${encodeURIComponent(route.entityId)}`;
  }
  return `${base}/${route.view}`;
}

/** Format an AppRoute into a canonical URL path. */
export function formatAppUrl(route: AppRoute): string {
  switch (route.kind) {
    case 'root':
      return '/';
    case 'library':
      return '/library';
    case 'new':
      return '/new';
    case 'doc':
      return formatDocUrl(route);
  }
}
