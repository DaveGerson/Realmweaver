import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { CampaignState } from '@/services/campaignService';
import { releaseTitle, subscribeTitleHold, titleHeld } from '@/utils/titleFirst';

/**
 * True while the returning title stands: this page load holds it, there are campaigns to go back to, and the
 * workspace has not moved since. Any door that moves the workspace therefore ends it.
 */
export function useTitleFirst(now: Pick<CampaignState, 'appStatus' | 'activeCampaignId'>): boolean {
  const held = useSyncExternalStore(subscribeTitleHold, titleHeld, () => false);
  const stoodAt = useRef<string | null>(null);
  const place = `${now.appStatus}:${now.activeCampaignId ?? ''}`;
  // Latched during render. It depends only on this render's inputs, so a double render writes the same thing.
  if (held && stoodAt.current === null && now.appStatus !== 'loading') stoodAt.current = place;
  const moved = held && stoodAt.current !== null && stoodAt.current !== place;
  useEffect(() => {
    if (moved) releaseTitle();
  }, [moved]);
  return held && !moved && (now.appStatus === 'editing' || now.appStatus === 'selecting');
}
