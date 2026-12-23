
import React, { useEffect, useId, useRef } from 'react';
import { twMerge } from 'tailwind-merge';
import { Icons } from '@/components/common/Icons';

export interface StepIndicatorStep {
  label: string;
  icon?: React.ReactNode;
}

export interface StepIndicatorProps {
  steps: StepIndicatorStep[];
  activeStep: number;
  onStepClick?: (index: number) => void;
  className?: string;
  /** Accessible name of the navigation landmark. Default "Progress steps". */
  ariaLabel?: string;
  /**
   * Lets `onStepClick` reach upcoming steps too — for wizards whose steps can
   * be visited in any order (the session prep and session end wizards).
   * Default false: only completed steps and the current one are clickable.
   */
  allowSkipAhead?: boolean;
}

/**
 * StepIndicator — a one-line wizard step bar with completed / current /
 * upcoming states.
 *
 * Visual states:
 *   Completed  — gold ring with a check, the label in secondary text
 *   Current    — gold disc with the step number, the label in primary text
 *   Upcoming   — hairline ring with the step number, muted label
 *
 * Layout: labels never wrap. When the steps are wider than the bar (a phone),
 * the bar scrolls sideways and keeps the current step centred in view.
 *
 * Accessibility:
 *   - a `nav` landmark named by `ariaLabel`
 *   - each step's accessible name is its label; the current step adds
 *     ", Step N of M" (visually hidden) and `aria-current="step"`
 *   - completed steps are described as "Completed"
 *   - the step number is drawn by CSS inside an `aria-hidden` bubble, so a
 *     step button's text is exactly its label
 *   - clickable only on completed steps and the current one, or on every step
 *     with `allowSkipAhead`
 */
export const StepIndicator: React.FC<StepIndicatorProps> = ({
  steps,
  activeStep,
  onStepClick,
  className,
  ariaLabel = 'Progress steps',
  allowSkipAhead = false,
}) => {
  const scrollerRef = useRef<HTMLElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const completedHintId = useId();

  // Keep the current step in view when the bar is narrower than its steps.
  // Scrolls the bar itself — never scrollIntoView, which would also drag the
  // dialog and the page behind it.
  useEffect(() => {
    const scroller = scrollerRef.current;
    const active = activeRef.current;
    if (!scroller || !active || scroller.scrollWidth <= scroller.clientWidth) return;
    const left = Math.max(0, active.offsetLeft - (scroller.clientWidth - active.offsetWidth) / 2);
    if (typeof scroller.scrollTo !== 'function') {
      scroller.scrollLeft = left;
      return;
    }
    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    scroller.scrollTo({ left, behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [activeStep, steps.length]);

  return (
    <nav
      ref={scrollerRef}
      aria-label={ariaLabel}
      className={twMerge(
        'relative w-full min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        className
      )}
    >
      <span id={completedHintId} hidden>
        Completed
      </span>
      <ol className="flex w-max min-w-full items-center">
        {steps.map((step, index) => {
          const isCompleted = index < activeStep;
          const isActive = index === activeStep;
          const isUpcoming = index > activeStep;
          const isClickable = !!onStepClick && (allowSkipAhead || isCompleted || isActive);
          const isLast = index === steps.length - 1;

          return (
            <li key={index} className={twMerge('flex items-center', !isLast && 'flex-1')}>
              <button
                ref={isActive ? activeRef : undefined}
                type="button"
                aria-current={isActive ? 'step' : undefined}
                aria-describedby={isCompleted ? completedHintId : undefined}
                disabled={!isClickable}
                onClick={() => {
                  if (isClickable) onStepClick?.(index);
                }}
                className={twMerge(
                  'flex min-h-10 flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-full py-1 pl-1 pr-3 text-xs font-medium',
                  'transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70',
                  isClickable ? 'cursor-pointer hover:bg-white/[0.05] hover:text-slate-50' : 'cursor-default',
                  isActive && 'text-slate-50',
                  isCompleted && 'text-slate-300',
                  isUpcoming && 'text-slate-400'
                )}
              >
                <span
                  aria-hidden="true"
                  data-step={index + 1}
                  className={twMerge(
                    'flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums transition-colors duration-150',
                    !isCompleted && !step.icon && 'before:content-[attr(data-step)]',
                    isCompleted && 'bg-amber-400/15 text-amber-300 ring-1 ring-inset ring-amber-400/40',
                    isActive && 'bg-amber-400 text-slate-950 shadow-[0_0_0_3px_rgb(239_192_91/0.18)]',
                    isUpcoming && 'bg-white/[0.05] text-slate-400 ring-1 ring-inset ring-white/10'
                  )}
                >
                  {isCompleted ? <Icons.Check className="h-3.5 w-3.5" /> : step.icon ?? null}
                </span>
                <span>{step.label}</span>
                {isActive && (
                  <span className="sr-only">
                    , Step {index + 1} of {steps.length}
                  </span>
                )}
              </button>
              {!isLast && (
                <span
                  aria-hidden="true"
                  className={twMerge(
                    'mx-1.5 h-px min-w-3 flex-1 transition-colors duration-200',
                    isCompleted ? 'bg-amber-400/40' : 'bg-white/10'
                  )}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};
