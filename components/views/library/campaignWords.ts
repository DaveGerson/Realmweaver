import type { Campaign } from '../../../types/index';
import { isPlayableSession } from '@/utils/partyKnowledge';
import { relativeTime } from '@/utils/relativeTime';

/** A date without a time belongs to the viewer's own day, not to midnight UTC. */
function sessionTime(value: string): number {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])).getTime();
  return Date.parse(value);
}

function sessionDay(at: number): string {
  const sameYear = new Date(at).getFullYear() === new Date().getFullYear();
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** What a library line says beside the title. */
export interface CampaignWords {
  setting: string;
  sessions: number;
  /** "12 Nov": the last completed session. */
  lastSession: string | null;
  /** "opened yesterday": this device's own record. */
  opened: string | null;
  /** When this group meets, for a table run of a module. */
  schedule: string | null;
  offPath: boolean;
}

export function campaignWords(campaign: Campaign, openedAt?: number): CampaignWords {
  const sessions = (campaign.sessionLogs ?? []).filter(isPlayableSession);
  const last = sessions
    .filter((log) => log.status === 'completed' && log.sessionDate)
    .map((log) => sessionTime(log.sessionDate))
    .filter(Number.isFinite)
    .sort((a, b) => b - a)[0];
  return {
    setting: (campaign.settingType === 'official' && campaign.officialSetting) || campaign.setting || '',
    sessions: sessions.length,
    lastSession: last === undefined ? null : sessionDay(last),
    opened: openedAt ? `opened ${relativeTime(openedAt)}` : null,
    schedule: campaign.tableRun?.scheduleLabel ?? null,
    offPath: campaign.tableRun?.divergedFromModule === true,
  };
}
