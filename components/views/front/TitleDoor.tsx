import React from 'react';
import { Button } from '../../common/Button';
import { Icons } from '../../common/Icons';
import { TextButton } from '../../common/page';
import { StoryCover } from '../../common/StoryCover';

/** Shared dimensions for the main action, including a 44px minimum target. */
export const titleAction = 'h-auto min-h-[44px] max-w-full gap-2 whitespace-normal px-4 py-3 text-center text-[0.9375rem] max-sm:w-full';

interface TitleDoorProps {
  /** Leaves out the line on what the app is for: a returning person's title has more doors to fit. */
  brief?: boolean;
  illustrated?: boolean;
  children: React.ReactNode;
}

/** A secondary title action, with an arrow on desktop links to another screen. */
export function TitleLink({
  illustrated, forward, children, ...props
}: React.ComponentPropsWithRef<'button'> & { illustrated?: boolean; forward?: boolean }) {
  const Action = illustrated ? TextButton : Button;
  const quiet = illustrated ? {} : { variant: 'ghost' as const };
  return (
    <Action {...quiet} size="sm" className={illustrated ? 'min-h-11' : 'px-1.5 text-slate-200 max-sm:min-h-10'} {...props}>
      {children}
      {forward && !illustrated && <Icons.ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />}
    </Action>
  );
}

/** The way in: a painting, what the studio is for, and its actions. */
export function TitleDoor({ brief, illustrated, children }: TitleDoorProps) {
  const surface = illustrated ? 'border-rw-rule bg-rw-plate/45 shadow-xs' : 'surface-card bg-slate-900';
  return (
    <div className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border ${surface}`}>
      <StoryCover className={brief
        ? 'h-[clamp(4rem,12svh,7rem)] object-[55%_45%] sm:h-[clamp(7rem,18svh,13rem)]'
        : 'h-[clamp(6rem,18svh,11rem)] object-[55%_45%] sm:h-[clamp(7rem,26svh,14.5rem)]'} />
      <div className="flex flex-1 flex-col gap-3 px-4 py-4 sm:gap-5 sm:p-6">
        <div>
          <h2 className="font-display text-[1.875rem] font-semibold leading-tight sm:text-[2.375rem]">Campaign studio</h2>
          {!brief && (
            <p className={`mt-1 max-w-lg text-sm leading-relaxed sm:mt-2 sm:text-[0.9375rem] ${illustrated ? 'text-rw-soft' : 'text-slate-300'}`}>
              Build a world, prepare tonight&rsquo;s session and run it at your table, with an AI that knows your campaign.
            </p>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
