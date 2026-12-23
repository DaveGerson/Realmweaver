// @vitest-environment jsdom
/**
 * Regression test for `exportCampaignAsObsidian` in services/importExportService.ts.
 *
 * Campaigns come from Immer state with frozen arrays; sorting `campaign.sessionLogs`
 * in place threw a TypeError whenever a campaign had two or more session logs.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportCampaignAsObsidian } from '../services/importExportService';
import { DOCUMENT_SEARCH_FIELDS, type DocumentSearchKind } from '../utils/documentSearch';
import { sessionDateWords } from '../utils/sessionDates';
import { adventure, article, campaign as emptyCampaign, faction, location, npc, scene, session } from './helpers/records';
import type { Campaign, Item, Note, PlayerCharacter, Plot, Secret, SessionLog } from '../types/index';

const makeSessionLog = (id: string, title: string, sessionDate: string): SessionLog =>
  ({
    id,
    title,
    status: 'completed',
    sessionDate,
    plannedSceneIds: [],
    prepNotes: '',
    plannedNpcIds: [],
    plannedLocationIds: [],
    relatedPlotIds: [],
    runningNotes: '',
    structuredNotes: [],
    encounterLog: [],
    beats: [],
    recap: `Recap for ${title}.`,
    notableEvents: '',
    looseEnds: '',
  }) as unknown as SessionLog;

const blobText = async (blob: Blob): Promise<string> => {
  if (typeof blob.text === 'function') return blob.text();
  return new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });
};

describe('exportCampaignAsObsidian', () => {
  let downloads: Array<{ filename: string; blob: Blob }> = [];
  let blobsByUrl: Map<string, Blob>;
  let clickSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    downloads = [];
    blobsByUrl = new Map();
    let counter = 0;

    (URL as unknown as Record<string, unknown>)['createObjectURL'] = vi.fn((blob: Blob) => {
      const url = `blob:mock/${counter++}`;
      blobsByUrl.set(url, blob);
      return url;
    });
    (URL as unknown as Record<string, unknown>)['revokeObjectURL'] = vi.fn();

    clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloads.push({ filename: this.download, blob: blobsByUrl.get(this.href) as Blob });
      });
  });

  afterEach(() => {
    clickSpy.mockRestore();
    vi.restoreAllMocks();
  });

  it('exports chronologically sorted session logs without mutating an Immer-frozen array', async () => {
    const newer = makeSessionLog('sl-2', 'Session 2: The Harbor', '2026-05-10T18:00:00.000Z');
    const older = makeSessionLog('sl-1', 'Session 1: The Tavern', '2026-05-01T18:00:00.000Z');
    const frozenLogs = Object.freeze([newer, older]) as SessionLog[];

    const campaign = {
      id: 'camp-obsidian',
      title: 'Frozen Hives',
      settingType: 'custom',
      setting: 'A quiet coast.',
      npcs: Object.freeze([]),
      locations: Object.freeze([]),
      factions: Object.freeze([]),
      items: Object.freeze([]),
      adventures: Object.freeze([]),
      articles: Object.freeze([]),
      sessionLogs: frozenLogs,
      playerCharacters: Object.freeze([]),
      plots: Object.freeze([]),
      notes: Object.freeze([]),
      secrets: Object.freeze([]),
    } as unknown as Campaign;

    expect(() => exportCampaignAsObsidian(campaign)).not.toThrow();
    expect(frozenLogs.map((l) => l.id)).toEqual(['sl-2', 'sl-1']);
    expect(downloads).toHaveLength(1);
    expect(downloads[0].filename).toBe('Frozen_Hives.md');
    expect(downloads[0].blob.type).toBe('text/markdown');

    const markdown = await blobText(downloads[0].blob);
    const firstIndex = markdown.indexOf('### Session 1: The Tavern');
    const secondIndex = markdown.indexOf('### Session 2: The Harbor');
    expect(firstIndex).toBeGreaterThan(-1);
    expect(secondIndex).toBeGreaterThan(firstIndex);
  });

  it('defers URL.revokeObjectURL asynchronously so browsers can finish reading the Blob download', () => {
    vi.useFakeTimers();
    try {
      const revokeSpy = URL.revokeObjectURL as unknown as ReturnType<typeof vi.fn>;
      const campaign = {
        id: 'camp-defer',
        title: 'Deferred Blob',
        settingType: 'custom',
        setting: 'A quiet coast.',
        npcs: [],
        locations: [],
        factions: [],
        items: [],
        adventures: [],
        articles: [],
        sessionLogs: [],
        playerCharacters: [],
        plots: [],
        notes: [],
        secrets: [],
      } as unknown as Campaign;

      exportCampaignAsObsidian(campaign);
      expect(downloads).toHaveLength(1);
      // Must NOT revoke synchronously right after a.click()!
      expect(revokeSpy).not.toHaveBeenCalled();

      vi.advanceTimersByTime(60_000);
      expect(revokeSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  /** The Markdown of `campaign`, as the GM downloads it. */
  async function markdownOf(campaign: Campaign): Promise<string> {
    exportCampaignAsObsidian(campaign);
    return blobText(downloads[downloads.length - 1].blob);
  }

  it('holds every text the GM wrote on each kind of record', async () => {
    const markers: string[] = [];
    /** Puts a word of its own in each field the app searches for this kind, making the lists it needs. */
    const written = <T extends object>(kind: DocumentSearchKind, record: T, except: readonly string[] = []): T => {
      for (const path of DOCUMENT_SEARCH_FIELDS[kind].filter((one) => !except.includes(one))) {
        const parts = path.split('.');
        let holder = record as Record<string, unknown>;
        parts.forEach((part, index) => {
          const key = part === '*' ? '0' : part;
          if (index < parts.length - 1) {
            holder[key] ??= parts[index + 1] === '*' ? [] : {};
            holder = holder[key] as Record<string, unknown>;
          } else {
            const marker = `mark-${kind}-${path.replace(/\W+/g, '-')}`;
            markers.push(marker);
            holder[key] = marker;
          }
        });
      }
      return record;
    };
    const markdown = await markdownOf(emptyCampaign('camp', {
      npcs: [written('npc', npc('n'))],
      locations: [written('location', location('l'))],
      factions: [written('faction', faction('f'))],
      items: [written('item', { id: 'i' } as Item)],
      articles: [written('article', article('a'))],
      plots: [written('plot', { id: 'p', relatedEntityIds: [] } as unknown as Plot)],
      notes: [written('note', { id: 'o', createdAt: '', lastModified: '' } as unknown as Note)],
      adventures: [written('adventure', adventure('d', [written('scene', scene('s'), ['status'])]))],
    }));
    const said = markdown.toLowerCase();
    expect(markers.filter((marker) => !said.includes(marker.toLowerCase()))).toEqual([]);
  });

  it('holds the leads, who learned them, the full session record and the party', async () => {
    const markdown = await markdownOf(emptyCampaign('camp', {
      npcs: [npc('n-odile', { name: 'Odile', lifeStatus: 'missing', factionId: 'f-reeds',
        relationships: [{ id: 'r', targetId: 'n-tam', relationType: 'Family', description: 'raised him' }],
        history: [{ id: 'h', summary: 'Hid the party.', referenceType: 'session', referenceId: 's-1' }] }),
      npc('n-tam', { name: 'Tam' })],
      factions: [faction('f-reeds', { name: 'The Reeds', leaderId: 'n-odile', memberIds: ['n-odile'], headquartersLocationId: 'l-loft' })],
      locations: [location('l-loft', { name: 'The Loft', connections: [{ id: 'c', targetLocationId: 'l-quay', description: 'a rope ladder' }] }),
        location('l-quay', { name: 'The Quay' })],
      items: [{ id: 'i', name: 'Black Oar', description: '', rarity: 'rare', properties: '', holderId: 'n-tam', holderKind: 'npc', hidden: 'It is a key.' }],
      secrets: [
        { id: 'k-bell', title: 'The drowned bell', content: 'It rings for the king.', category: 'clue', createdAt: '', notes: 'Say it slowly.', linkedEntityIds: ['n-odile'] },
        { id: 'k-heir', title: 'The heir lives', content: 'In the mill.', category: 'secret', createdAt: '' },
      ] as Secret[],
      plots: [{ id: 'p', title: 'The flood', description: '', status: 'active', relatedEntityIds: ['n-tam'], clock: { segments: 6, filled: 2 } }],
      playerCharacters: [{
        id: 'pc', playerName: 'Robin',
        characterSocial: { characterName: 'Wren', background: 'Ferryman', species: 'Elf', personality: 'Patient', appearance: '', backstory: 'Lost a boat.', ideals: 'Fair tolls', bonds: 'The marsh', flaws: 'Proud' },
        characterStatistics: { classes: { charClass: 'Ranger', level: 3 } },
      } as unknown as PlayerCharacter],
      sessionLogs: [
        session('s-1', { title: 'The drowned ferry', status: 'completed', sessionDate: '2026-05-01T18:00:00.000Z',
          prepNotes: 'Bring the map.', runningNotes: 'Robin rolled well.', playerRecap: 'You crossed at night.',
          beats: [{ id: 'b1', title: 'The toll', isCompleted: true }, { id: 'b2', title: 'The bell', isCompleted: false, notes: 'Only if asked' }],
          structuredNotes: [
            { id: 'e1', timestamp: '2026-05-01T19:00:00.000Z', content: 'Odile lied about the ferry', taggedEntityIds: [] },
            { id: 'e2', timestamp: '', content: 'Party learned: The drowned bell', type: 'discovery', taggedEntityIds: ['k-bell'] },
          ] }),
        session('s-2', { title: 'Someday', sessionDate: 'soon' }),
      ],
    }));
    const lines = markdown.split('\n');
    expect(lines.slice(1).find((line) => line.trim())).toMatch(/^> .*secrets/i);
    /** The text under one record's heading, up to the next heading. */
    const under = (title: string) => {
      const from = lines.findIndex((line) => line.startsWith('#') && line.includes(title));
      expect(from, title).toBeGreaterThan(-1);
      const length = lines.slice(from + 1).findIndex((line) => line.startsWith('#'));
      return lines.slice(from + 1, length < 0 ? undefined : from + 1 + length).join('\n');
    };
    for (const word of ['Tam', 'Family', 'raised him', 'Hid the party.', 'The drowned ferry', 'issing', 'The Reeds']) expect(under('Odile')).toContain(word);
    for (const word of ['The Quay', 'a rope ladder']) expect(under('The Loft')).toContain(word);
    for (const word of ['Odile', 'The Loft']) expect(under('The Reeds')).toContain(word);
    for (const word of ['Tam', 'It is a key.']) expect(under('Black Oar')).toContain(word);
    for (const word of ['It rings for the king.', 'Say it slowly.', 'Odile', 'earned in The drowned ferry']) expect(under('The drowned bell')).toContain(word);
    expect(under('The heir lives')).toContain('Not learned yet');
    for (const word of ['2 of 6', 'Tam']) expect(under('The flood')).toContain(word);
    for (const word of ['Robin', 'Ranger 3', 'Ferryman', 'Patient', 'Fair tolls', 'The marsh', 'Proud', 'Lost a boat.']) expect(under('Wren')).toContain(word);
    for (const word of ['Bring the map.', 'Robin rolled well.', 'You crossed at night.', '[x] The toll', '[ ] The bell', 'Only if asked', 'Odile lied about the ferry']) {
      expect(under('The drowned ferry')).toContain(word);
    }
    expect(markdown).not.toContain('Invalid Date');
    expect(markdown).not.toContain('undefined');
  });

  it('holds the zones of a place and what is pinned on its pictures, in words', async () => {
    const markdown = await markdownOf(emptyCampaign('camp', {
      npcs: [npc('n-odile', { name: 'Odile' })],
      locations: [location('l-mill', {
        name: 'The Mill',
        zones: [
          { id: 'loft', label: 'The loft', tags: ['perch'], adjacent: ['floor'], seen: false, ground: 'up 15 ft', ways: [{ to: 'floor', words: 'a rope ladder' }] },
          { id: 'floor', label: 'The floor', tags: [], adjacent: [], seen: false },
        ],
        pictures: [{ id: 'm', kind: 'zone-map', url: '/pictures/mill.png', pins: [
          { id: 'a', label: '', x: 10, y: 10, target: { type: 'zone', id: 'loft' }, playersMaySee: false },
          { id: 'b', label: '', x: 20, y: 20, target: { type: 'npc', id: 'n-odile' }, playerLabel: 'A hooded woman', playersMaySee: true },
        ] }],
      })],
    }));
    for (const line of ['**The loft**: perch; up 15 ft', '- leads to The floor: a rope ladder', 'A zone map', '- The loft', '- Odile (players read “A hooded woman”)']) {
      expect(markdown.split('\n').map((one) => one.trim().replace(/^- (?=\*\*|A )/, ''))).toContain(line);
    }
    expect(markdown).not.toContain('mill.png');
  });

  it('names the character an item is attuned to, and keeps a written rule as it is', async () => {
    const markdown = await markdownOf(emptyCampaign('camp', {
      items: [
        { id: 'i-oar', name: 'Black Oar', description: '', rarity: 'rare', properties: '', attunement: true, attunementBy: 'pc-wren' },
        { id: 'i-lamp', name: 'Marsh Lamp', description: '', rarity: 'rare', properties: '', attunement: true, attunementBy: 'by a spellcaster' },
      ],
      playerCharacters: [{ id: 'pc-wren', characterSocial: { characterName: 'Wren' } } as unknown as PlayerCharacter],
    }));
    const attuned = markdown.split('\n').filter((line) => line.includes('Attunement'));
    expect(attuned[0]).toContain('Wren');
    expect(attuned[1]).toContain('by a spellcaster');
    expect(markdown).not.toContain('pc-wren');
  });

  it('holds an item’s rules, the promises let go and the official setting', async () => {
    const markdown = await markdownOf(emptyCampaign('camp', {
      settingType: 'official',
      officialSetting: 'Eberron',
      items: [{
        id: 'i', name: 'Undertow', description: 'A hooked blade.', rarity: 'rare', properties: '',
        mechanics: {
          format: 'rw.item-5e/1', summary: 'Calls the tide.', attackBonus: 1, saveBonus: -2, damageDice: '1d6', damageType: 'cold',
          setsAbility: { str: 19 }, chargesMax: 3, recharge: 'long_rest', rechargeAmount: '1d3', spellDc: 15, spellAttack: 7,
          grantedSpells: ['Gust of Wind'], actionType: 'bonus_action', abilities: [{ name: 'Surge', text: 'Pulls a creature 10 feet.' }],
        },
      }],
      plots: [{ id: 'p', title: 'The flood', description: '', status: 'active', relatedEntityIds: [] }],
      sessionLogs: [session('s', { looseEnds: 'Find the bell', looseEndsLetGo: ['Pay Sal for the sail'], plotProgressions: { p: 'advanced' } })],
    }));
    for (const word of [
      'Eberron',
      'Calls the tide.', '+1', '-2', '1d6 cold', 'STR 19', '1d3', 'long rest', '15', '+7', 'Gust of Wind', 'bonus action', 'Surge', 'Pulls a creature 10 feet.',
      'Find the bell', 'Pay Sal for the sail', 'The flood: advanced',
    ]) expect(markdown).toContain(word);
    expect(markdown).toMatch(/Charges\W+3\b/);
  });

  it('holds the tags on records and log lines, and what a lair does to the land', async () => {
    const markdown = await markdownOf(emptyCampaign('camp', {
      npcs: [npc('n', { tags: ['tag-npc'] })],
      locations: [location('l', { tags: ['tag-place'], lair: { regionalEffects: 'Fog for a mile around.' } })],
      factions: [faction('f', { tags: ['tag-faction'] })],
      items: [{ id: 'i', name: 'Oar', description: '', rarity: 'common', properties: '', tags: ['tag-item'] }],
      adventures: [adventure('a', [scene('s', { tags: ['tag-scene'] })])],
      sessionLogs: [session('g', { structuredNotes: [{ id: 'e', timestamp: '', content: 'They took the toll', taggedEntityIds: [], tags: ['tag-log'] }] })],
    }));
    const missing = ['tag-npc', 'tag-place', 'Fog for a mile around.', 'tag-faction', 'tag-item', 'tag-scene', 'tag-log'].filter((word) => !markdown.includes(word));
    expect(missing).toEqual([]);
  });

  it('tells two records of one name apart in their headings and wherever they are linked', async () => {
    const markdown = await markdownOf(emptyCampaign('camp', {
      npcs: [
        npc('n-honest', { name: 'Guard', description: 'Honest.' }),
        npc('n-bribed', { name: 'Guard', description: 'Bribed.' }),
        npc('n-tam', { name: 'Tam' }),
      ],
      secrets: [{ id: 'k', title: 'The bribe', content: 'Paid in salt.', category: 'clue', createdAt: '', linkedEntityIds: ['n-bribed', 'n-tam'] }] as Secret[],
      plots: [{ id: 'p', title: 'The toll', description: '', status: 'active', relatedEntityIds: ['n-honest', 'n-bribed'] }],
    }));
    const headingOf = (words: string) => {
      const before = markdown.slice(0, markdown.indexOf(words)).split('\n');
      return before.reverse().find((line) => line.startsWith('### '))!.slice(4);
    };
    const [honest, bribed] = [headingOf('Honest.'), headingOf('Bribed.')];
    expect(honest).not.toBe(bribed);
    const linked = markdown.split('\n').filter((line) => line.includes('Linked to'));
    expect(linked[0]).toContain(`${bribed}, Tam`);
    expect(linked[0]).not.toContain(honest);
    expect(linked[1]).toContain(`${honest}, ${bribed}`);
  });

  it('heads a session with the day the GM picked, west of Greenwich too', async () => {
    vi.stubEnv('TZ', 'America/New_York');
    try {
      const markdown = await markdownOf(emptyCampaign('camp', {
        sessionLogs: [session('s', { title: 'Friday the 9th', sessionDate: '2026-10-09' })],
      }));
      expect(markdown).toContain(`Friday the 9th (${sessionDateWords('2026-10-09')})`);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('leaves out headings and fields with nothing under them', async () => {
    const markdown = await markdownOf(emptyCampaign('camp', { npcs: [npc('n', { name: 'Odile' })] }));
    expect(markdown).not.toMatch(/^#+ (Leads|Plots|Notes|Player characters|Locations|Storylines)/m);
    expect(markdown).not.toMatch(/\*\*[^*]+:\*\*\s*$/m);
  });

  it('keeps an article whose parent is gone', async () => {
    const markdown = await markdownOf(emptyCampaign('camp', {
      articles: [article('child', { title: 'The old tolls', parentArticleId: 'gone' })],
    }));
    expect(markdown).toContain('The old tolls');
  });
});
