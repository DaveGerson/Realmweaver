import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useUiStyle } from '../../utils/uiStyle';
import { resolvePortaledSurfaceStyle, useAnchoredPortalStyle } from '../common/portaledPopover';

export const menuItemClasses =
  'w-full text-left flex items-center gap-3 px-3 py-2 pointer-coarse:min-h-10 text-sm text-slate-200 rounded-lg transition-colors hover:bg-white/[0.07] hover:text-slate-50 focus:outline-hidden focus-visible:outline-hidden focus:bg-white/[0.07] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/90';

interface HeaderMenuProps {
  /** The menu's name to a screen reader. */
  label: string;
  align: 'start' | 'end';
  trigger: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'aria-haspopup' | 'aria-expanded'>;
  triggerContent: React.ReactNode;
  className?: string;
  /** The layout the items belong to. The menu closes when it changes, keeping the focus on its trigger. */
  layout?: string;
  /** The items. `choose` closes the menu, hands the focus back to the trigger, then acts. */
  children: (choose: (action: () => void) => () => void) => React.ReactNode;
}

/** A menu in the header: arrow keys, Home, End and Escape, closed by a press outside. It opens above every panel. */
export function HeaderMenu({ label, align, trigger, triggerContent, className, layout, children }: HeaderMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const isIllustrated = useUiStyle() === 'illustrated';
  const anchorStyle = useAnchoredPortalStyle({
    open, anchorRef: buttonRef, popoverRef: popupRef, placement: 'below', align, gapPx: 8, marginPx: 8,
  });
  const items = () => [...(popupRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];

  useEffect(() => {
    if (!open) return undefined;
    const onPress = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !popupRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('mousedown', onPress);
    const frame = requestAnimationFrame(() => {
      const all = items();
      if (!all.includes(document.activeElement as HTMLElement)) all[0]?.focus();
    });
    return () => {
      document.removeEventListener('mousedown', onPress);
      cancelAnimationFrame(frame);
    };
  }, [open]);

  const shownLayout = useRef(layout);
  useLayoutEffect(() => {
    if (shownLayout.current === layout) return;
    shownLayout.current = layout;
    // The focused item may have gone already, leaving the focus on the page.
    if (open && (document.activeElement === document.body || popupRef.current?.contains(document.activeElement))) {
      buttonRef.current?.focus();
    }
    setOpen(false);
  }, [layout, open]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };
  const choose = (action: () => void) => () => {
    // A dialog opened from here gives the focus back to the trigger when it closes.
    close();
    action();
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!open) return;
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next: Partial<Record<string, number>> = {
      ArrowDown: (at + 1) % all.length,
      ArrowUp: at > 0 ? at - 1 : all.length - 1,
      Home: 0,
      End: all.length - 1,
    };
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (next[event.key] !== undefined) {
      event.preventDefault();
      all[next[event.key] as number]?.focus();
    }
  };

  const surface = isIllustrated
    ? 'border-[color:var(--folio-rule)] bg-[color:var(--folio-card)]'
    : 'border-white/15 bg-slate-900';
  return (
    <div className={className ?? 'relative'} ref={rootRef} onKeyDown={onKeyDown}>
      <button {...trigger} type="button" ref={buttonRef} onClick={() => setOpen((was) => !was)} aria-haspopup="menu" aria-expanded={open}>
        {triggerContent}
      </button>
      {open &&
        createPortal(
          <div
            ref={popupRef}
            role="menu"
            aria-label={label}
            style={{ ...anchorStyle, ...resolvePortaledSurfaceStyle(buttonRef.current, true) }}
            className={`fixed z-[95] w-64 overflow-y-auto rounded-xl border shadow-float animate-in fade-in slide-in-from-top-2 duration-150 ${surface}`}
          >
            <div className="p-1.5">{children(choose)}</div>
          </div>,
          document.body,
        )}
    </div>
  );
}
