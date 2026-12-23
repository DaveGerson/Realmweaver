
import React from 'react';
import { Icons } from './Icons';
import { useUiStyle } from '../../utils/uiStyle';

export interface BreadcrumbSegment {
  label: string;
  onClick?: () => void;
}

interface BreadcrumbsProps {
  segments: BreadcrumbSegment[];
  canGoBack?: boolean;
  onGoBack?: () => void;
}

export const Breadcrumbs: React.FC<BreadcrumbsProps> = ({ segments, canGoBack = false, onGoBack }) => {
  const isIllustrated = useUiStyle() === 'illustrated';
  if (segments.length <= 1 && !canGoBack) return null;

  return (
    <nav
      data-workspace-breadcrumbs=""
      className={
        isIllustrated
          ? 'flex items-center gap-1 border-b border-[color:var(--folio-rule)] px-2 py-0 text-xs font-medium sm:px-6 sm:pt-3.5 sm:pb-2.5 md:px-8 text-[color:var(--folio-soft)]'
          : 'flex items-center gap-1.5 text-sm text-slate-400 px-6 md:px-8 pt-4 pb-2'
      }
      aria-label="Breadcrumb"
    >
      {canGoBack && (
        <button
          onClick={onGoBack}
          aria-label="Go back"
          title="Go back"
          className={
            isIllustrated
              ? 'flex items-center justify-center h-11 w-11 shrink-0 -ml-1 md:m-0 md:w-7 md:h-7 pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] rounded-md border border-transparent hover:border-[color:var(--folio-rule)] hover:bg-[color:var(--folio-card)] text-[color:var(--folio-soft)] hover:text-[color:var(--folio-ink)] focus:outline-hidden focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400/90 transition-colors flex-shrink-0 mr-1'
              : 'flex items-center justify-center w-10 h-10 -my-2 -ml-2 md:m-0 md:w-6 md:h-6 rounded-md hover:bg-white/[0.07] text-slate-400 hover:text-slate-200 transition-colors flex-shrink-0 mr-1 md:mr-1'
          }
        >
          <Icons.ArrowLeft className="w-3.5 h-3.5" />
        </button>
      )}
      {/* Start a narrow trail at the current page. Earlier links remain in order
        for Tab and can scroll independently of the back button. The padding leaves room
        for a link's focus ring, which the scroll box would otherwise clip. */}
      <div className="-m-1 flex min-w-0 flex-row-reverse overflow-x-auto p-1">
        <div className="flex w-max min-w-full shrink-0 items-center gap-1.5">
          {segments.map((segment, index) => {
            const isLast = index === segments.length - 1;
            return (
              <React.Fragment key={index}>
                {index > 0 && (
                  <Icons.ChevronRight
                    className={
                      isIllustrated
                        ? 'w-3.5 h-3.5 text-[color:var(--folio-soft)] flex-shrink-0'
                        : 'w-3.5 h-3.5 text-slate-500 flex-shrink-0'
                    }
                    aria-hidden="true"
                  />
                )}
                {isLast ? (
                  <span
                    className={
                      isIllustrated
                        ? 'text-[color:var(--folio-rubric)] font-semibold truncate max-w-[45vw] sm:max-w-[220px]'
                        : 'text-slate-300 font-medium truncate max-w-[200px]'
                    }
                    title={segment.label}
                  >
                    {segment.label}
                  </span>
                ) : (
                  <button
                    onClick={segment.onClick}
                    className={
                      isIllustrated
                        ? 'py-1.5 sm:py-0.5 pointer-coarse:min-h-[44px] text-[color:var(--folio-soft)] hover:text-[color:var(--folio-ink)] focus:outline-hidden focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400/90 rounded-sm transition-colors truncate max-w-[35vw] sm:max-w-[160px]'
                        : '-my-2.5 py-2.5 md:my-0 md:py-0 hover:text-slate-300 transition-colors truncate max-w-[150px]'
                    }
                    title={segment.label}
                  >
                    {segment.label}
                  </button>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </nav>
  );
};
