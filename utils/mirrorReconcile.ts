/**
 * Repairs the links a campaign stores on both ends, for data written outside this app's store:
 *   - `npc.factionId` and `faction.memberIds`
 *   - `location.parentLocationId` and `subLocationIds`; `article.parentArticleId` and `subArticleIds`
 *
 * The pointer on the child (`factionId`, `parent*Id`) wins. A list entry fills in a missing pointer,
 * and is dropped when it disagrees, repeats or names nothing. A parent cycle is broken at the record
 * with the greatest id. Edits in the app keep these in step through the CRUD specs in `campaignService`.
 */
import type { Campaign } from '../types/index';

interface MirrorSpec<Child extends { id: string }, Parent extends { id: string }> {
  children: Child[];
  parents: Parent[];
  getPointer: (child: Child) => string | undefined;
  setPointer: (child: Child, id: string | undefined) => void;
  getList: (parent: Parent) => string[];
  setList: (parent: Parent, ids: string[]) => void;
  /** Whether a list entry may set the pointer of a child that has none. */
  mayAdopt?: (childId: string, parentId: string) => boolean;
}

function reconcile<C extends { id: string }, P extends { id: string }>(spec: MirrorSpec<C, P>): void {
  const { children, parents, getPointer, setPointer, getList, setList, mayAdopt = () => true } = spec;
  const childById = new Map(children.map(c => [c.id, c]));

  for (const parent of parents) {
    for (const id of getList(parent)) {
      const child = childById.get(id);
      if (child && !getPointer(child) && mayAdopt(id, parent.id)) setPointer(child, parent.id);
    }
  }
  for (const parent of parents) {
    const own = new Set(children.filter(c => getPointer(c) === parent.id).map(c => c.id));
    // The stored order stays; children the list missed follow it.
    const current = getList(parent);
    const next = [...new Set([...current.filter(id => own.has(id)), ...own])];
    if (next.length !== current.length || next.some((id, i) => id !== current[i])) setList(parent, next);
  }
}

function dropUnknownPointers<C>(children: C[], known: Set<string>, get: (c: C) => string | undefined, clear: (c: C) => void) {
  for (const child of children) {
    const id = get(child);
    if (id !== undefined && !known.has(id)) clear(child);
  }
}

function reconcileTree<T extends { id: string }>(
  items: T[],
  tree: Pick<MirrorSpec<T, T>, 'getPointer' | 'setPointer' | 'getList' | 'setList'>,
): void {
  const { getPointer, setPointer } = tree;
  const byId = new Map(items.map(i => [i.id, i]));
  dropUnknownPointers(items, new Set(byId.keys()), getPointer, i => setPointer(i, undefined));

  /** The ids from `start` up to its root, stopping if one repeats. */
  const chain = (start: string): string[] => {
    const path: string[] = [];
    for (let id: string | undefined = start; id && !path.includes(id); id = getPointer(byId.get(id)!)) path.push(id);
    return path;
  };
  for (const item of items) {
    const path = chain(item.id);
    const isCycle = getPointer(byId.get(path[path.length - 1])!) === item.id;
    if (isCycle) setPointer(byId.get([...path].sort().pop()!)!, undefined);
  }

  reconcile({ ...tree, children: items, parents: items, mayAdopt: (childId, parentId) => !chain(parentId).includes(childId) });
}

/** Mutates `campaign` (a plain object or an Immer draft), writing only what needs repair. */
export function reconcileCampaignMirrors(campaign: Pick<Campaign, 'npcs' | 'factions' | 'locations' | 'articles'>): void {
  const { npcs, factions, locations, articles } = campaign;

  dropUnknownPointers(npcs, new Set(factions.map(f => f.id)), n => n.factionId, n => { n.factionId = undefined; });
  reconcile({
    children: npcs,
    parents: factions,
    getPointer: n => n.factionId,
    setPointer: (n, id) => { n.factionId = id; },
    getList: f => f.memberIds,
    setList: (f, ids) => { f.memberIds = ids; },
  });

  reconcileTree(locations, {
    getPointer: l => l.parentLocationId,
    setPointer: (l, id) => { l.parentLocationId = id; },
    getList: l => l.subLocationIds ?? [],
    setList: (l, ids) => { l.subLocationIds = ids; },
  });
  reconcileTree(articles, {
    getPointer: a => a.parentArticleId,
    setPointer: (a, id) => { a.parentArticleId = id; },
    getList: a => a.subArticleIds ?? [],
    setList: (a, ids) => { a.subArticleIds = ids; },
  });
}
