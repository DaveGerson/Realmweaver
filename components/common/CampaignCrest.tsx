import React from 'react';

/*
 * A campaign's crest: its initial in the display face on a jewel-toned hexagon.
 * The tone is a stable hash of the title, so a campaign keeps its colours across
 * sessions and two campaigns side by side are told apart at a glance. Colours
 * are inline styles (computed at runtime), so no Tailwind safelist is involved.
 */

/** Curated jewel tones (OKLCH hue, chroma) that all carry gold lettering well. */
const TONES: ReadonlyArray<readonly [number, number]> = [
  [15, 0.13],   // garnet
  [300, 0.11],  // amethyst
  [262, 0.12],  // sapphire
  [160, 0.1],   // emerald
  [55, 0.11],   // bronze
  [200, 0.09],  // deep teal
  [340, 0.11],  // mulberry
  [230, 0.1],   // midnight
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function crestTone(title: string): { hue: number; chroma: number } {
  const [hue, chroma] = TONES[hashString(title.trim().toLowerCase()) % TONES.length];
  return { hue, chroma };
}

/** The first letter worth showing ("The Crown Conspiracy" → "C"). */
export function crestInitial(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const meaningful = words.find(w => !/^(the|a|an|of)$/i.test(w)) ?? words[0] ?? '?';
  const letter = meaningful.match(/[\p{L}\p{N}]/u)?.[0] ?? '?';
  return letter.toUpperCase();
}

interface CampaignCrestProps {
  title: string;
  /** Edge length in px. */
  size?: number;
  className?: string;
}

export const CampaignCrest: React.FC<CampaignCrestProps> = ({ title, size = 32, className }) => {
  const { hue, chroma } = crestTone(title);
  const initial = crestInitial(title);
  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex flex-shrink-0 items-center justify-center ${className ?? ''}`}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 32 32" width={size} height={size} className="absolute inset-0">
        <path
          d="M16 1.5 29 9v14L16 30.5 3 23V9Z"
          style={{
            fill: `oklch(0.34 ${chroma} ${hue})`,
            stroke: 'oklch(0.83 0.13 84 / 0.55)',
          }}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path d="M16 4 26.6 10.2" style={{ stroke: 'rgb(255 255 255 / 0.18)' }} strokeWidth="1" strokeLinecap="round" />
      </svg>
      <span
        className="relative font-display font-semibold leading-none text-amber-200"
        style={{ fontSize: Math.round(size * 0.52) }}
      >
        {initial}
      </span>
    </span>
  );
};
