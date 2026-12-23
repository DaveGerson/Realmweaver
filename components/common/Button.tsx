/**
 * The shared action button, with five variants (primary, secondary, ghost, danger, icon) and three sizes. Open it
 * before styling an action: a surface has at most one gilded primary.
 *
 */

import React from 'react';
import { twMerge } from 'tailwind-merge';

// `ComponentPropsWithRef` (not `ButtonHTMLAttributes`) so callers can pass a
// `ref` — React 19 hands it to a function component as an ordinary prop, and
// the `...props` spread below puts it on the real <button>. Used to return
// focus to a control after an inline picker it opened closes.
interface ButtonProps extends React.ComponentPropsWithRef<'button'> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'icon';
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}) => {
  const baseClasses =
    'inline-flex items-center justify-center font-semibold select-none whitespace-nowrap ' +
    'transition-[background-color,border-color,color,box-shadow,filter,transform] duration-150 ease-out ' +
    // outline-hidden, not outline-none: forced colors (Windows contrast themes) drop the ring's
    // box-shadow, and outline-hidden keeps a transparent outline they paint in the system colour.
    'focus:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ' +
    // A finger needs 44px whatever the window's width: sized by the pointer, not the viewport.
    'pointer-coarse:min-h-11 ' +
    'active:translate-y-px disabled:opacity-45 disabled:pointer-events-none disabled:shadow-none';

  const variantClasses = {
    /** Matte antique gold with dark ink — the one action that matters on a surface. */
    primary:
      'rounded-lg bg-gilded text-slate-950 hover:brightness-[1.05] active:brightness-95 ' +
      // The gold fill appears in one frame. Switch the ink with it so a newly enabled
      // button never shows its disabled grey label over gold while the colour catches up.
      'transition-[box-shadow,filter,transform] ' +
      // Faded gold reads as mud on ink; a disabled primary goes quietly neutral instead.
      'disabled:bg-none disabled:bg-white/[0.07] disabled:text-slate-500 disabled:opacity-100 disabled:inset-shadow-none',
    /** Quiet tonal button that doesn't compete with the primary. */
    secondary:
      'rounded-lg border border-white/10 bg-white/[0.05] text-slate-100 ' +
      'hover:border-white/[0.16] hover:bg-white/[0.09]',
    ghost: 'rounded-lg bg-transparent text-slate-300 hover:bg-white/[0.06] hover:text-slate-50',
    /** Destructive, but calm until you mean it. */
    danger:
      'rounded-lg border border-red-500/35 bg-red-500/[0.12] text-red-200 ' +
      'hover:border-red-400/60 hover:bg-red-500/25 hover:text-red-50 focus-visible:ring-red-400/70',
    /** Toolbar-style icon-only button: transparent bg, circular, compact padding */
    icon: 'rounded-full bg-transparent text-slate-400 hover:bg-white/[0.07] hover:text-slate-100',
  };

  // No `gap`: callers space their icons with `mr-*`, and a gap would double it.
  // Every size is at least 44px tall on a coarse pointer (the base's pointer-coarse:min-h-11).
  const sizeClasses = {
    sm: 'px-2.5 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-6 py-3 text-base',
  };

  // Icon variant uses fixed padding regardless of size prop; square on a coarse pointer too.
  const iconSizeClass = 'p-2 pointer-coarse:min-w-11';

  const mergedClasses = twMerge(
    baseClasses,
    variantClasses[variant],
    variant === 'icon' ? iconSizeClass : sizeClasses[size],
    className
  );

  return (
    <button className={mergedClasses} {...props}>
      {children}
    </button>
  );
};
