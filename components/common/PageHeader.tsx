import React from 'react';
import { twMerge } from 'tailwind-merge';
import { Icons } from './Icons';
import { useUiStyle } from '../../utils/uiStyle';

interface PageTitleProps {
  /** Small uppercase line above the title — what kind of page this is. */
  eyebrow?: React.ReactNode;
  /** Icon shown in the eyebrow (not beside the title). */
  icon?: keyof typeof Icons;
  title: React.ReactNode;
  /** `id` for the h1, for `aria-labelledby` on the page region. */
  titleId?: string;
  titleClassName?: string;
  className?: string;
}

/**
 * An eyebrow naming the kind of page and the page's h1 set large in the display
 * face. Replaces the old "big amber icon + serif title" row, which put the
 * loudest colour on the least important element. Drops into an existing header
 * row; `PageHeader` wraps it with a description and actions.
 */
export const PageTitle: React.FC<PageTitleProps> = ({ eyebrow, icon, title, titleId, titleClassName, className }) => {
  const Icon = icon ? Icons[icon] : null;
  const isIllustrated = useUiStyle() === 'illustrated';
  return (
    <div className={twMerge('min-w-0', className)}>
      {(eyebrow || Icon) && (
        <p
          className={
            isIllustrated
              ? 'mb-1.5 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.16em] text-[color:var(--folio-rubric)]'
              : 'mb-1.5 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-amber-300/90'
          }
        >
          {Icon && <Icon className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />}
          <span className="truncate">{eyebrow}</span>
        </p>
      )}
      <h1
        id={titleId}
        className={twMerge(
          isIllustrated
            ? 'font-display text-[2.25rem] font-semibold leading-[1.04] tracking-tight text-[color:var(--folio-ink)] md:text-[2.85rem] break-words'
            : 'font-display text-[2.1rem] font-semibold leading-[1.05] text-slate-50 md:text-[2.6rem] break-words',
          titleClassName
        )}
      >
        {title}
      </h1>
    </div>
  );
};

interface PageHeaderProps extends PageTitleProps {
  /** One or two sentences under the title. */
  description?: React.ReactNode;
  /** Right-aligned controls (primary action, delete, …). */
  actions?: React.ReactNode;
}

/** The top of a page: `PageTitle`, an optional description, and actions on the right. */
export const PageHeader: React.FC<PageHeaderProps> = ({ description, actions, className, ...titleProps }) => {
  const isIllustrated = useUiStyle() === 'illustrated';
  return (
    <header
      data-workspace-page-header=""
      className={twMerge(
        'flex flex-wrap items-end justify-between gap-x-6 gap-y-4',
        isIllustrated && 'border-b border-[color:var(--folio-rule)] pb-5',
        className
      )}
    >
      <div className="min-w-0 max-w-3xl">
        <PageTitle {...titleProps} />
        {description && (
          <p
            className={
              isIllustrated
                ? 'mt-2.5 max-w-2xl text-[15.5px] leading-relaxed text-[color:var(--folio-soft)]'
                : 'mt-2.5 max-w-2xl text-[15px] leading-relaxed text-slate-400'
            }
          >
            {description}
          </p>
        )}
      </div>
      {/* Shrinkable and wrapping, so on a phone the actions wrap under the title instead of running off-screen. */}
      {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
};
