import React, { useLayoutEffect, useState } from 'react';
import { PAGE_BRIDGE_STYLE } from './pageBridge';

export interface AnchoredPortalOptions {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  popoverRef: React.RefObject<HTMLElement | null>;
  placement: 'above' | 'below';
  align: 'start' | 'end';
  gapPx?: number;
  marginPx?: number;
}

const ILLUSTRATED_LIGHT_FALLBACK = {
  paper: '#faf6ed',
  plate: '#eae0cc',
  ink: '#221b15',
  soft: '#54483d',
  rule: '#cbbca0',
  rubric: '#764a1b',
} as const;

const ILLUSTRATED_DARK_FALLBACK = {
  paper: '#221d17',
  plate: '#1c1c23',
  ink: '#f2eadb',
  soft: '#b8aa95',
  rule: '#3f3529',
  rubric: '#f0c362',
} as const;

function readNonTransparentVar(
  computed: CSSStyleDeclaration | null,
  name: string,
  fallback: string,
): string {
  const raw = computed?.getPropertyValue(name).trim() ?? '';
  if (!raw || raw === 'transparent' || raw === 'rgba(0, 0, 0, 0)' || raw === 'rgba(0,0,0,0)') {
    return fallback;
  }
  return raw;
}

/**
 * Resolves guaranteed-opaque surface styles for menus and popovers portaled to `document.body`,
 * where `.rw-page` custom properties are not inherited.
 */
export function resolvePortaledSurfaceStyle(
  anchorEl: HTMLElement | null,
  bridgeTailwindTokens: boolean,
): React.CSSProperties {
  const isIllustrated =
    typeof document !== 'undefined' && document.documentElement.dataset.uiStyle === 'illustrated';

  if (!isIllustrated) {
    return {
      backgroundColor: '#0f172a',
      color: '#f1f5f9',
      borderColor: 'rgba(255, 255, 255, 0.16)',
      colorScheme: 'dark',
    };
  }

  const sourceEl =
    anchorEl?.closest<HTMLElement>('.rw-page') ??
    (typeof document !== 'undefined'
      ? document.querySelector<HTMLElement>('.rw-page')
      : null);

  const sourceLight = sourceEl?.getAttribute('data-light');
  const docPolarity =
    typeof document !== 'undefined' ? document.documentElement.dataset.folioPolarity : undefined;
  const isLight = sourceLight === 'light' || (!sourceLight && docPolarity === 'light');
  const fallback = isLight ? ILLUSTRATED_LIGHT_FALLBACK : ILLUSTRATED_DARK_FALLBACK;

  const computed =
    sourceEl && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
      ? window.getComputedStyle(sourceEl)
      : null;

  const paper = readNonTransparentVar(computed, '--rw-paper', fallback.paper);
  const plate = readNonTransparentVar(computed, '--rw-plate', fallback.plate);
  const ink = readNonTransparentVar(computed, '--rw-ink', fallback.ink);
  const soft = readNonTransparentVar(computed, '--rw-soft', fallback.soft);
  const rule = readNonTransparentVar(computed, '--rw-rule', fallback.rule);
  const rubric = readNonTransparentVar(computed, '--rw-rubric', fallback.rubric);

  return {
    backgroundColor: paper,
    color: ink,
    borderColor: rule,
    colorScheme: isLight ? 'light' : 'dark',
    '--rw-paper': paper,
    '--rw-plate': plate,
    '--rw-ink': ink,
    '--rw-soft': soft,
    '--rw-rule': rule,
    '--rw-rubric': rubric,
    '--folio-card': paper,
    '--folio-ink': ink,
    '--folio-soft': soft,
    '--folio-rule': rule,
    '--folio-rubric': rubric,
    ...(bridgeTailwindTokens ? PAGE_BRIDGE_STYLE : undefined),
  } as React.CSSProperties;
}

function computeAnchoredRectStyle({
  anchorEl,
  popoverEl,
  placement,
  align,
  gapPx,
  marginPx,
}: {
  anchorEl: HTMLElement | null;
  popoverEl: HTMLElement | null;
  placement: 'above' | 'below';
  align: 'start' | 'end';
  gapPx: number;
  marginPx: number;
}): React.CSSProperties {
  const vw =
    typeof window !== 'undefined' && Number.isFinite(window.innerWidth) && window.innerWidth > 0
      ? window.innerWidth
      : 390;
  const vh =
    typeof window !== 'undefined' && Number.isFinite(window.innerHeight) && window.innerHeight > 0
      ? window.innerHeight
      : 844;

  const rect = anchorEl?.getBoundingClientRect();
  const hasLayout = Boolean(rect && (rect.width > 0 || rect.height > 0 || rect.top > 0 || rect.left > 0));
  if (!rect || !hasLayout) {
    return {
      position: 'fixed',
      ...(placement === 'above' ? { bottom: 56 } : { top: 52 }),
      ...(align === 'end' ? { right: marginPx } : { left: marginPx }),
      maxWidth: `calc(100vw - ${marginPx * 2}px)`,
      overflowY: 'auto',
    };
  }

  const popRect = popoverEl?.getBoundingClientRect();
  const popWidth = popRect && popRect.width > 0 ? popRect.width : (popoverEl?.offsetWidth ?? 0);

  let horizontal: React.CSSProperties;
  if (popWidth > 0) {
    const rawLeft = align === 'end' ? rect.right - popWidth : rect.left;
    const maxLeft = Math.max(marginPx, vw - popWidth - marginPx);
    const clampedLeft = Math.round(Math.min(Math.max(marginPx, rawLeft), maxLeft));
    horizontal = { left: clampedLeft, right: 'auto' };
  } else if (align === 'end') {
    horizontal = { right: Math.max(marginPx, Math.round(vw - rect.right)) };
  } else {
    horizontal = { left: Math.max(marginPx, Math.round(rect.left)) };
  }

  if (placement === 'above') {
    const spaceAbove = rect.top - gapPx - marginPx;
    const spaceBelow = vh - rect.bottom - gapPx - marginPx;
    if (spaceAbove < 120 && spaceBelow > spaceAbove) {
      const top = Math.max(marginPx, Math.round(rect.bottom + gapPx));
      return {
        position: 'fixed',
        top,
        maxHeight: Math.max(120, Math.floor(vh - top - marginPx)),
        maxWidth: `calc(100vw - ${marginPx * 2}px)`,
        overflowY: 'auto',
        ...horizontal,
      };
    }
    const bottom = Math.max(marginPx, Math.round(vh - rect.top + gapPx));
    return {
      position: 'fixed',
      bottom,
      maxHeight: Math.max(120, Math.floor(rect.top - gapPx - marginPx)),
      maxWidth: `calc(100vw - ${marginPx * 2}px)`,
      overflowY: 'auto',
      ...horizontal,
    };
  }

  const top = Math.max(marginPx, Math.round(rect.bottom + gapPx));
  return {
    position: 'fixed',
    top,
    maxHeight: Math.max(140, Math.floor(vh - top - marginPx)),
    maxWidth: `calc(100vw - ${marginPx * 2}px)`,
    overflowY: 'auto',
    ...horizontal,
  };
}

/**
 * Dynamically anchors a `document.body`-portaled popover/menu to `anchorRef` (`position: fixed`),
 * updating on viewport resize and scroll while clamping within `marginPx` of viewport edges.
 */
export function useAnchoredPortalStyle({
  open,
  anchorRef,
  popoverRef,
  placement,
  align,
  gapPx = 6,
  marginPx = 8,
}: AnchoredPortalOptions): React.CSSProperties {
  const [, setTick] = useState(0);

  useLayoutEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const sync = () => setTick((n) => n + 1);
    // Sync once immediately after mount so `popoverRef.current` width is measured & clamped before paint.
    sync();
    window.addEventListener('resize', sync);
    window.addEventListener('scroll', sync, { capture: true, passive: true });
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('scroll', sync, { capture: true });
    };
  }, [open, placement, align]);

  if (!open) return { position: 'fixed' };

  return {
    ...computeAnchoredRectStyle({
      anchorEl: anchorRef.current,
      popoverEl: popoverRef.current,
      placement,
      align,
      gapPx,
      marginPx,
    }),
  };
}
