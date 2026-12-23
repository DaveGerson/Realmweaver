import { useState, useSyncExternalStore } from 'react';
import { picturesKept, watchPicturesKept } from '@/utils/picturesKept';
import { safePortraitUrl } from '@/utils/portraitUrl';

/**
 * A record's picture for an `<img>` that says when it is missing: its file is not on this computer, as when the
 * campaign came from another one. Any upload makes it try again, because a file is named by what it shows, so the
 * missing picture uploaded again has the same link here and wherever else it is shown.
 */
export function useRecordPicture(raw?: string) {
  const url = safePortraitUrl(raw) ?? undefined;
  const kept = useSyncExternalStore(watchPicturesKept, picturesKept);
  const [unreadable, setUnreadable] = useState<{ url?: string; kept: number }>();
  const failed = url !== undefined && unreadable?.url === url && unreadable.kept === kept;
  return { url: failed ? undefined : url, missing: failed, onError: () => setUnreadable({ url, kept }) };
}
