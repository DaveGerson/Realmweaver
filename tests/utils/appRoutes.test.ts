import { describe, expect, it } from 'vitest';
import { formatAppUrl, isDocUrlView, isEntityView, parseAppUrl, type AppRoute } from '@/utils/appRoutes';

describe('appRoutes URL parser and formatter', () => {
  const roundTrips: Array<[string, AppRoute]> = [
    ['/', { kind: 'root' }],
    ['/library', { kind: 'library' }],
    ['/new', { kind: 'new' }],
    ['/doc/camp-1', { kind: 'doc', docId: 'camp-1' }],
    ['/doc/camp-1/tonight', { kind: 'doc', docId: 'camp-1', view: 'tonight' }],
    ['/doc/camp-1/setting', { kind: 'doc', docId: 'camp-1', view: 'setting' }],
    ['/doc/camp-1/bestiary', { kind: 'doc', docId: 'camp-1', view: 'npcs', bestiaryOnly: true }],
    ['/doc/camp-1/npcs', { kind: 'doc', docId: 'camp-1', view: 'npcs' }],
    ['/doc/camp-1/npcs/npc-7', { kind: 'doc', docId: 'camp-1', view: 'npcs', entityId: 'npc-7' }],
    ['/doc/camp-1/locations/loc-3', { kind: 'doc', docId: 'camp-1', view: 'locations', entityId: 'loc-3' }],
    ['/doc/camp-1/items/item-2', { kind: 'doc', docId: 'camp-1', view: 'items', entityId: 'item-2' }],
    ['/doc/camp-1/lorebook/art-5', { kind: 'doc', docId: 'camp-1', view: 'lorebook', entityId: 'art-5' }],
    [
      '/doc/camp-1/adventures/adv-1',
      { kind: 'doc', docId: 'camp-1', view: 'adventures', adventureId: 'adv-1', entityId: 'adv-1' },
    ],
    [
      '/doc/camp-1/adventures/adv-1/scenes/scene-9',
      { kind: 'doc', docId: 'camp-1', view: 'adventures', adventureId: 'adv-1', entityId: 'adv-1', sceneId: 'scene-9' },
    ],
  ];

  it.each(roundTrips)('parses and formats %s cleanly', (url, expected) => {
    const parsed = parseAppUrl(url);
    expect(parsed).toEqual(expected);
    expect(formatAppUrl(parsed!)).toBe(url);
  });

  it('normalizes trailing slashes and URI-encodes ids cleanly', () => {
    const parsed = parseAppUrl('/doc/world%20A/npcs/npc%2F1/');
    expect(parsed).toEqual({ kind: 'doc', docId: 'world A', view: 'npcs', entityId: 'npc/1' });
    expect(formatAppUrl(parsed!)).toBe('/doc/world%20A/npcs/npc%2F1');
  });

  it('returns null for unrecognized, or malformed routes', () => {
    expect(parseAppUrl('/unknown/path')).toBeNull();
    expect(parseAppUrl('/doc')).toBeNull();
    expect(parseAppUrl('/doc/camp-1/not-a-view')).toBeNull();
    expect(parseAppUrl('/doc/camp-1/combat/extra')).toBeNull();
    expect(parseAppUrl('/doc/camp-1/bestiary/extra')).toBeNull();
    expect(parseAppUrl('/doc/%E0%A4%A')).toBeNull();
    expect(parseAppUrl('/library/extra')).toBeNull();
  });

  it('classifies doc views and entity views accurately', () => {
    expect(isDocUrlView('npcs')).toBe(true);
    expect(isDocUrlView('not-a-view')).toBe(false);
    expect(isEntityView('npcs')).toBe(true);
    expect(isEntityView('combat')).toBe(false);
  });
});
