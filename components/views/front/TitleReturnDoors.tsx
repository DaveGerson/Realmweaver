import React, { useRef } from 'react';
import { useLayoutFocus } from '@/hooks/useLayoutFocus';
import { TextButton } from '../../common/page';
import { Button } from '../../common/Button';
import { Icons } from '../../common/Icons';
import { TitleLink } from './TitleDoor';
import { useFocusOncePerLoad } from './focusOncePerLoad';

/** What the title shows a returning person, on the first page load of a browser session. */
export interface TitleReturning {
  /** The campaign that was open: its name and the way back into it. */
  back?: { title: string; onOpen: () => void };
  onOpenLibrary: () => void;
}

/**
 * `Back to “<title>”` for the campaign that was open, with a quiet "All Campaigns" under it, or "All Campaigns"
 * alone. The lead door takes the page load's first focus, so Enter goes where the person left off. Long titles wrap.
 */
export function TitleReturnDoors({ returning, illustrated }: { returning: TitleReturning; illustrated: boolean }) {
  const leadRef = useRef<HTMLButtonElement>(null);
  useFocusOncePerLoad(leadRef);
  const focusLead = useLayoutFocus(leadRef);
  const focusLibrary = useLayoutFocus<HTMLButtonElement>();
  const { back, onOpenLibrary } = returning;
  const title = back?.title.trim();
  const label = !back ? 'All Campaigns' : title ? `Back to “${title}”` : 'Back to where you were';
  const Icon = back ? Icons.Campaign : Icons.AllCampaigns;
  const Action = illustrated ? TextButton : Button;
  const look = illustrated
    ? { tone: 'ink' as const, className: 'min-h-[44px] w-full justify-start whitespace-normal rounded-lg border border-rw-rule bg-rw-paper px-3 text-left' }
    : { variant: 'primary' as const, className: 'w-full justify-start whitespace-normal text-left' };
  return (
    <div className="flex flex-col gap-1">
      <Action ref={focusLead} {...look} size="lg" onClick={back?.onOpen ?? onOpenLibrary}>
        {!illustrated && <Icon className="mr-3 h-4 w-4 shrink-0" aria-hidden="true" />}
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{label}</span>
        {!illustrated && <Icons.ChevronRight className="ml-3 h-4 w-4 shrink-0" aria-hidden="true" />}
      </Action>
      {back && (
        <div className="pl-1">
          <TitleLink illustrated={illustrated} forward ref={focusLibrary} onClick={onOpenLibrary}>
            All Campaigns
          </TitleLink>
        </div>
      )}
    </div>
  );
}
