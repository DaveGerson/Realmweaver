import type { Campaign } from '../../../types/index';
import { isPlayableSession } from '@/utils/partyKnowledge';
import { relativeTime } from '@/utils/relativeTime';
import { lastPlayedDay } from '@/utils/sessionDates';

/** What a library line says beside the title. */
export interface CampaignWords {
  setting: string;
  sessions: number;
  /** The day of the last completed session ("2026-11-12"), for each look to put in words. */
  lastDay: string | null;
  /** "opened yesterday": this device's own record. */
  opened: string | null;
  /** When this group meets, for a table run of a module. */
  schedule: string | null;
  offPath: boolean;
}

export function campaignWords(campaign: Campaign, openedAt?: number): CampaignWords {
  const sessions = (campaign.sessionLogs ?? []).filter(isPlayableSession);
  return {
    setting: (campaign.settingType === 'official' && campaign.officialSetting) || campaign.setting || '',
    sessions: sessions.length,
    lastDay: lastPlayedDay(sessions),
    opened: openedAt ? `opened ${relativeTime(openedAt)}` : null,
    schedule: campaign.tableRun?.scheduleLabel ?? null,
    offPath: campaign.tableRun?.divergedFromModule === true,
  };
}
