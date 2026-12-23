import React, { useId } from 'react';

interface BrandMarkProps {
  /** Rendered width/height in px. */
  size?: number;
  className?: string;
  /**
   * `full` draws every facet thread; `simple` keeps only the silhouette and the
   * gem, which stays legible at favicon sizes (≤ 20px).
   */
  detail?: 'full' | 'simple';
}

/*
 * The Realmweaver mark: a d20 seen face-on — the hexagonal silhouette of an
 * icosahedron — with its facet edges drawn as fine threads converging on a
 * gold gem (the front face). Geometry on a 32-unit grid: hexagon radius 13
 * about (16,16), front triangle radius 7.
 */
const HEX = 'M16 3 27.26 9.5 27.26 22.5 16 29 4.74 22.5 4.74 9.5Z';
const GEM = 'M16 9 22.06 19.5 9.94 19.5Z';
const THREADS =
  'M16 9 4.74 9.5M16 9 16 3M16 9 27.26 9.5' +
  'M9.94 19.5 4.74 9.5M9.94 19.5 4.74 22.5M9.94 19.5 16 29' +
  'M22.06 19.5 27.26 9.5M22.06 19.5 27.26 22.5M22.06 19.5 16 29';

export const BrandMark: React.FC<BrandMarkProps> = ({ size = 28, className, detail = 'full' }) => {
  // Gradient ids must be unique per instance or two marks on one page collide.
  const uid = useId().replace(/:/g, '');
  const edge = `rw-edge-${uid}`;
  const gem = `rw-gem-${uid}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <defs>
        <linearGradient id={edge} x1="16" y1="3" x2="16" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="oklch(0.93 0.09 92)" />
          <stop offset="0.55" stopColor="oklch(0.8 0.14 80)" />
          <stop offset="1" stopColor="oklch(0.64 0.13 68)" />
        </linearGradient>
        <linearGradient id={gem} x1="12" y1="9" x2="20" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="oklch(0.95 0.07 92)" />
          <stop offset="0.6" stopColor="oklch(0.82 0.14 82)" />
          <stop offset="1" stopColor="oklch(0.66 0.14 70)" />
        </linearGradient>
      </defs>
      <path d={HEX} fill="oklch(0.83 0.13 84 / 0.07)" stroke={`url(#${edge})`} strokeWidth="1.6" strokeLinejoin="round" />
      {detail === 'full' && (
        <path d={THREADS} stroke={`url(#${edge})`} strokeWidth="0.9" strokeLinecap="round" opacity="0.55" />
      )}
      <path d={GEM} fill={`url(#${gem})`} stroke="oklch(0.95 0.06 92)" strokeWidth="0.6" strokeLinejoin="round" />
    </svg>
  );
};

/** The wordmark: the mark plus "RealmWeaver" set in the display face. */
export const BrandLockup: React.FC<{ className?: string; markSize?: number; textClassName?: string }> = ({
  className,
  markSize = 26,
  textClassName,
}) => (
  <span className={`inline-flex items-center gap-2.5 ${className ?? ''}`}>
    <BrandMark size={markSize} />
    <span
      className={`font-display text-[1.35rem] font-semibold leading-none tracking-[-0.01em] text-slate-50 ${textClassName ?? ''}`}
    >
      Realm<span className="text-gilded">Weaver</span>
    </span>
  </span>
);
