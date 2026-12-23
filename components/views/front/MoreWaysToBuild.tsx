import { useLayoutFocus } from '@/hooks/useLayoutFocus';
import React, { useId, useRef, useState } from 'react';
import { TitleLink } from './TitleDoor';
import { Icons } from '../../common/Icons';
import { TemplateCover } from '../../common/TemplateCover';
import { getAllTemplateMeta, type TemplateMeta } from '../../../data/templates/index';

export interface MoreWaysToBuildProps {
  onStart: () => void;
  onImportCampaign?: (file: File) => void;
  onStartFromTemplate?: (templateId: string) => void;
  onStartLazy?: () => void;
  illustrated?: boolean;
  /** The Build action that sits beside the disclosure on wide cards. */
  children?: React.ReactNode;
}

/** The list grows in the card's own flow, so a narrow screen can still reach every choice. */
export function MoreWaysToBuild({
  onStart, onImportCampaign, onStartFromTemplate, onStartLazy, children, illustrated,
}: MoreWaysToBuildProps): React.JSX.Element | null {
  const templates = getAllTemplateMeta();
  const moreId = useId();
  const moreRef = useRef<HTMLButtonElement>(null);
  const focusMore = useLayoutFocus(moreRef);
  const importRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  if (!templates.length && !onImportCampaign && !onStartLazy) return <>{children}</>;

  const target = 'h-auto min-h-[44px] max-w-full gap-1.5 whitespace-normal px-1 py-2 text-left text-sm';
  return (
    <div onKeyDown={event => {
      if (event.key !== 'Escape' || !open || event.defaultPrevented) return;
      event.preventDefault();
      setOpen(false);
      moreRef.current?.focus();
    }}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {children}
        <TitleLink illustrated={illustrated} ref={focusMore} className={target} aria-expanded={open} aria-controls={moreId}
          onClick={() => setOpen(was => !was)}>
          More ways to build
          {!illustrated && <Icons.ChevronDown aria-hidden="true" className={`h-4 w-4 ${open ? 'rotate-180' : ''}`} />}
        </TitleLink>
      </div>
      <div id={moreId} hidden={!open} className="mt-3 border-t border-current/15 pt-2">
        {templates.length > 0 && (
          <ul aria-label="Start from a template" className="grid gap-2">
            {templates.map(meta => (
              <li key={meta.id} className="min-w-0">
                <TemplateChoice
                  meta={meta}
                  illustrated={illustrated}
                  onPick={() => onStartFromTemplate ? onStartFromTemplate(meta.id) : onStart()}
                />
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 flex flex-wrap gap-x-4">
          {onImportCampaign && (
            <>
              <input ref={importRef} type="file" accept=".json" hidden onChange={event => {
                const file = event.target.files?.[0];
                if (file) onImportCampaign(file);
                event.target.value = '';
              }} />
              <TitleLink illustrated={illustrated} className={target} onClick={() => importRef.current?.click()}>Import campaign</TitleLink>
            </>
          )}
          {onStartLazy && <TitleLink illustrated={illustrated} className={target} onClick={onStartLazy}>Quick prep and play</TitleLink>}
        </div>
      </div>
    </div>
  );
}

/** The playstyle is said once, in wrapping text. The thumbnail carries no chip. */
function TemplateChoice({ meta, onPick, illustrated }: { meta: TemplateMeta; onPick: () => void; illustrated?: boolean }) {
  const id = useId();
  const about = [meta.subtitle && `${id}-subtitle`, meta.playstyle && `${id}-playstyle`].filter(Boolean).join(' ');
  const surface = illustrated
    ? 'border-rw-rule hover:border-rw-rubric hover:bg-rw-paper'
    : 'border-white/10 hover:border-amber-300/25 hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-amber-400/70';
  return (
    <button
      type="button"
      onClick={onPick}
      aria-label={`Start from template: ${meta.title}`}
      aria-describedby={about || undefined}
      className={`flex min-h-[44px] w-full items-center gap-3 rounded-lg border p-2 text-left ${surface}`}
    >
      <span className="w-16 shrink-0 overflow-hidden rounded-md">
        <TemplateCover id={meta.id} title={meta.title} thumbnail />
      </span>
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span className="block font-serif text-base font-semibold">{meta.title}</span>
        {meta.subtitle && (
          <span id={`${id}-subtitle`} className={`mt-0.5 block text-xs ${illustrated ? 'text-rw-soft' : 'text-slate-400'}`}>
            {meta.subtitle}
            {meta.playstyle && <span className="sr-only">. </span>}
          </span>
        )}
        {meta.playstyle && (
          <span id={`${id}-playstyle`} className={`mt-0.5 block text-xs font-medium ${illustrated ? 'rw-accent' : 'text-amber-200'}`}>
            {meta.playstyle}
          </span>
        )}
      </span>
    </button>
  );
}
