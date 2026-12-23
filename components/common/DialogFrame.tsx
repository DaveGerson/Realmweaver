import React from 'react';
import { twMerge } from 'tailwind-merge';
import { Icons } from './Icons';
import { Button } from './Button';

/**
 * The inside of a modal — the panel, its header, a scrolling body and a footer.
 * `DialogShell` owns the behaviour (portal, focus trap, Escape, inert background);
 * these own the look, so every dialog in the app is the same object: an ink panel
 * with a hairline edge, a display-face title and one gilded action in the footer.
 *
 * ```tsx
 * <DialogShell isOpen={open} onClose={close} ariaLabel="Export campaign">
 *   <DialogPanel size="md">
 *     <DialogHeader icon="Download" title="Export campaign" onClose={close} closeLabel="Close export" />
 *     <DialogBody>…</DialogBody>
 *     <DialogFooter><Button variant="secondary">Cancel</Button><Button>Export</Button></DialogFooter>
 *   </DialogPanel>
 * </DialogShell>
 * ```
 */

const PANEL_SIZES = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-3xl',
  xl: 'max-w-5xl',
  full: 'max-w-7xl',
} as const;

export type DialogPanelSize = keyof typeof PANEL_SIZES;

/** The panel classes on their own, for a dialog that can't use `DialogPanel` directly. */
export const dialogPanelClasses =
  'relative flex w-[calc(100vw-1rem)] sm:w-[calc(100vw-2rem)] max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-3rem)] flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-900 text-slate-100 shadow-float [color-scheme:dark] animate-in fade-in zoom-in-95 duration-200';

interface DialogPanelProps extends React.ComponentPropsWithRef<'div'> {
  size?: DialogPanelSize;
}

/** A portal keeps React context but loses ancestor CSS variables. Pass the calling
 * surface's palette through the tree, leaving dialogs elsewhere on their default ink. */
export const DialogPalette = React.createContext<React.CSSProperties | undefined>(undefined);

/** Apply the nearest surface palette in the portal, allowing explicit overrides. */
export const DialogPanel: React.FC<DialogPanelProps> = ({ size = 'md', className, style, children, ...rest }) => {
  const palette = React.useContext(DialogPalette);
  return (
    <div className={twMerge(dialogPanelClasses, PANEL_SIZES[size], className)}
      style={palette ? { ...palette, ...style } : style} {...rest}>
      {children}
    </div>
  );
};

/** Gold for everything, violet for GM-only surfaces. Static maps — no composed classes. */
const HEADER_TONES = {
  gold: {
    tile: 'bg-white/[0.04] text-amber-300/90 ring-white/[0.08]',
    eyebrow: 'text-amber-300',
  },
  violet: {
    tile: 'bg-white/[0.04] text-violet-300/90 ring-white/[0.08]',
    eyebrow: 'text-violet-300/90',
  },
} as const;

interface DialogHeaderProps {
  /** A small icon tile before the title. */
  icon?: keyof typeof Icons;
  /** Shown in place of the icon tile (a character's portrait). */
  leading?: React.ReactNode;
  /** Small uppercase line above the title. */
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  /** `id` for the title, for `aria-labelledby`. */
  titleId?: string;
  /** A step change can announce the new heading without adding a Tab stop. */
  titleRef?: React.Ref<HTMLHeadingElement>;
  /** One line under the title. */
  description?: React.ReactNode;
  /** Controls placed before the close button (a mode switch, a status chip). */
  actions?: React.ReactNode;
  /** Renders the close button when given. */
  onClose?: () => void;
  closeLabel?: string;
  /** Colour of the icon tile and eyebrow. Default gold. */
  tone?: keyof typeof HEADER_TONES;
  className?: string;
  children?: React.ReactNode;
}

export const DialogHeader: React.FC<DialogHeaderProps> = ({
  icon,
  leading,
  eyebrow,
  title,
  titleId,
  titleRef,
  description,
  actions,
  onClose,
  closeLabel = 'Close',
  tone = 'gold',
  className,
  children,
}) => {
  const Icon = icon ? Icons[icon] : null;
  const toneClasses = HEADER_TONES[tone];
  return (
    <div className={twMerge('flex-shrink-0 border-b border-white/[0.06] bg-slate-900 px-5 py-4 sm:px-6', className)}>
      <div className="flex items-start gap-3">
        {leading}
        {Icon && !leading && (
          <span
            className={twMerge('mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg ring-1 ring-inset', toneClasses.tile)}
            aria-hidden="true"
          >
            <Icon className="h-[17px] w-[17px]" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          {eyebrow && (
            <p className={twMerge('mb-0.5 text-[11px] font-medium uppercase tracking-[0.12em]', toneClasses.eyebrow)}>{eyebrow}</p>
          )}
          <h2
            id={titleId}
            ref={titleRef}
            tabIndex={titleRef ? -1 : undefined}
            className="font-display text-2xl font-semibold leading-tight text-slate-50 break-words"
          >
            {title}
          </h2>
          {description && <p className="mt-1 text-sm leading-relaxed text-slate-400">{description}</p>}
        </div>
        {actions && <div className="flex flex-shrink-0 items-center gap-2">{actions}</div>}
        {onClose && (
          <Button
            variant="icon"
            onClick={onClose}
            aria-label={closeLabel}
            title={closeLabel}
            className="-mr-2 -mt-1 flex h-10 w-10 flex-shrink-0 items-center justify-center text-slate-400 hover:text-slate-100 sm:-mr-1.5 sm:-mt-0.5 sm:h-9 sm:w-9"
          >
            <Icons.X className="h-5 w-5" />
          </Button>
        )}
      </div>
      {children}
    </div>
  );
};

type DialogSectionProps = React.ComponentPropsWithRef<'div'>;

/** The scrolling middle of a dialog. `min-h-0` lets it shrink inside the panel's max height. */
export const DialogBody: React.FC<DialogSectionProps> = ({ className, children, ...rest }) => (
  <div className={twMerge('custom-scrollbar min-h-0 flex-1 overflow-y-auto bg-slate-900 px-5 py-5 sm:px-6', className)} {...rest}>
    {children}
  </div>
);

/** The action row: secondary actions first, the one primary action last. */
export const DialogFooter: React.FC<DialogSectionProps> = ({ className, children, ...rest }) => (
  <div
    className={twMerge(
      'flex flex-shrink-0 flex-wrap items-center justify-end gap-3 border-t border-white/[0.06] bg-slate-950 px-5 py-4 sm:px-6',
      className
    )}
    {...rest}
  >
    {children}
  </div>
);
