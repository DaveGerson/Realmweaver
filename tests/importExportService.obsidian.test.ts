// @vitest-environment jsdom
/**
 * Regression test for `exportCampaignAsObsidian` in services/importExportService.ts.
 *
 * Campaigns come from Immer state with frozen arrays; sorting `campaign.sessionLogs`
 * in place threw a TypeError whenever a campaign had two or more session logs.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportCampaignAsObsidian } from '../services/importExportService';
import type { Campaign, SessionLog } from '../types/index';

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
});
