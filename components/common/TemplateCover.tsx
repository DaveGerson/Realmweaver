import React from 'react';
import { Icons } from './Icons';
import { crestTone } from './CampaignCrest';

/** A cover glyph for a starter template, by the kind of game it is. */
function templateGlyph(id: string, className: string): React.ReactNode {
  if (/dungeon|crawl|vault/i.test(id)) return <Icons.Skull className={className} />;
  if (/intrigue|politic|crown/i.test(id)) return <Icons.Crown className={className} />;
  if (/sandbox|explor|wild/i.test(id)) return <Icons.Exploration className={className} />;
  if (/one-?shot|festival/i.test(id)) return <Icons.Flame className={className} />;
  return <Icons.Scroll className={className} />;
}

interface TemplateCoverProps {
  id: string;
  title: string;
  /** Shown as a chip on the cover; a thumbnail shows none. */
  playstyle?: string;
  /**
   * Drawn small, beside the card's words: the glyph sits whole in the middle and there is no
   * chip, since a thumbnail has no room for one. The card says the playstyle in its own words.
   */
  thumbnail?: boolean;
  className?: string;
}

/**
 * The painted band across the top of a template card: a jewel-toned wash keyed
 * to the template's title (the same tone its campaign crest will wear) and a
 * large faint glyph for its kind of game. Decorative — hidden from assistive tech.
 * Its chip wraps inside the band, never past its edge.
 */
export const TemplateCover: React.FC<TemplateCoverProps> = ({ id, title, playstyle, thumbnail, className }) => {
  const { hue, chroma } = crestTone(title);
  return (
    <span
      className={`relative block h-24 overflow-hidden border-b border-white/[0.06] ${className ?? ''}`}
      style={{
        background: `radial-gradient(120% 140% at 85% 0%, oklch(0.45 ${chroma} ${hue} / 0.9), transparent 60%), linear-gradient(135deg, oklch(0.24 ${chroma * 0.5} ${hue}), oklch(0.16 0.01 285))`,
      }}
      aria-hidden="true"
    >
      {thumbnail ? (
        <span className="absolute inset-0 flex items-center justify-center text-white/[0.16]">
          {templateGlyph(id, 'h-8 w-8')}
        </span>
      ) : (
        <span className="absolute -bottom-4 right-5 text-white/[0.13] transition-transform duration-300 group-hover:scale-110">
          {templateGlyph(id, 'h-16 w-16')}
        </span>
      )}
      {playstyle && !thumbnail && (
        // The row spans the band less its 1rem sides; the chip fits its words and wraps at the row's edge.
        <span className="absolute inset-x-4 top-4 flex">
          <span className="max-w-full rounded-full border border-white/15 bg-black/60 px-2.5 py-0.5 text-[11px] font-medium text-white/95 backdrop-blur-sm">
            {playstyle}
          </span>
        </span>
      )}
    </span>
  );
};
