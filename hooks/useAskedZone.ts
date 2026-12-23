/**
 * A zone a GM asked for from outside its place: in the search bar, or in the world graph. The request waits for that
 * place's page, which opens at its battlefield, and the battlefield takes it once.
 */
import { useEffect, useEffectEvent, useState } from 'react';

interface AskedZone {
  placeId: string;
  zoneId: string;
}

const ASKED = 'realmweaver:zone-asked';
let waiting: AskedZone | null = null;

/** Ask for a zone, then show its place. */
export function askForZone(placeId: string, zoneId: string): void {
  waiting = { placeId, zoneId };
  window.dispatchEvent(new Event(ASKED));
}

/** Calls `answer` when a zone of this place is asked for, or was before its page was shown. */
export function useZoneAsked(placeId: string, answer: (asked: AskedZone) => void): void {
  const look = useEffectEvent(() => {
    if (waiting?.placeId === placeId) answer(waiting);
  });
  useEffect(() => {
    const listen = () => look();
    listen();
    window.addEventListener(ASKED, listen);
    return () => window.removeEventListener(ASKED, listen);
  }, [placeId]);
}

/** The zone this battlefield was opened for, taken once and new each time it is asked for. */
export function useAskedZone(placeId: string): AskedZone | null {
  const [asked, setAsked] = useState<AskedZone | null>(null);
  useZoneAsked(placeId, (found) => {
    setAsked(found);
    // The page round this battlefield may answer after it, so the request stands until they all have.
    queueMicrotask(() => {
      if (waiting === found) waiting = null;
    });
  });
  return asked;
}
