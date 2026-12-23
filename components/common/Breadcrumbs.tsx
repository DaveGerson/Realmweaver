
import React from 'react';
import { Icons } from './Icons';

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
  if (segments.length <= 1 && !canGoBack) return null;

  return (
    <nav
      data-workspace-breadcrumbs=""
      className="flex items-center gap-1.5 text-sm text-slate-400 px-6 md:px-8 pt-4 pb-2"
      aria-label="Breadcrumb"
    >
      {canGoBack && (
        <button
          onClick={onGoBack}
          aria-label="Go back"
          title="Go back"
          className="flex items-center justify-center w-10 h-10 -my-2 -ml-2 md:m-0 md:w-6 md:h-6 rounded-md hover:bg-white/[0.07] text-slate-400 hover:text-slate-200 transition-colors flex-shrink-0 mr-1 md:mr-1"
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
                    className="w-3.5 h-3.5 text-slate-500 flex-shrink-0"
                    aria-hidden="true"
                  />
                )}
                {isLast ? (
                  <span
                    className="text-slate-300 font-medium truncate max-w-[200px]"
                    title={segment.label}
                  >
                    {segment.label}
                  </span>
                ) : (
                  <button
                    onClick={segment.onClick}
                    className="-my-2.5 py-2.5 md:my-0 md:py-0 hover:text-slate-300 transition-colors truncate max-w-[150px]"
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
