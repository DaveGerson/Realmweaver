import { useEffect, useState } from 'react';
import { checkContinuity, issueKey, type ContinuityIssue } from '@/services/continuityChecker';
import type { Campaign } from '@/types/index';
import { forgetSolvedIssues, hiddenIssues } from '@/utils/continuityHidden';

/**
 * How many errors and warnings the header shows for a campaign: those the GM has not hidden. The check waits until the
 * campaign has been still for a while, and what the GM hid is read again as soon as the checker closes. A hidden problem
 * that this check no longer finds is forgotten here, because the GM can solve it without ever opening the checker.
 */
export function useContinuityCount(campaign: Campaign | undefined, isCheckerOpen: boolean): number {
  const [issues, setIssues] = useState<ContinuityIssue[]>([]);
  useEffect(() => {
    if (!campaign) { setIssues([]); return; }
    const timer = setTimeout(() => {
      const found = checkContinuity(campaign);
      forgetSolvedIssues(campaign.id, new Set(found.map(issueKey)));
      setIssues(found);
    }, 5000);
    return () => clearTimeout(timer);
  }, [campaign]);

  const [count, setCount] = useState(0);
  const campaignId = campaign?.id ?? '';
  useEffect(() => {
    const hidden = hiddenIssues(campaignId);
    setCount(issues.filter(issue => issue.severity !== 'info' && !hidden.has(issueKey(issue))).length);
  }, [issues, campaignId, isCheckerOpen]);
  return count;
}
