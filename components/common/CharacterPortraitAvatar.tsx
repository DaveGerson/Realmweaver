/**
 * A character's picture in a square frame (1:1, upper chest), or their initial when there is none,
 * the link is not safe to show, or the picture does not load.
 */
import React, { useEffect, useState } from 'react';
import { twMerge } from 'tailwind-merge';
import { Icons } from '@/components/common/Icons';
import { safePortraitUrl } from '@/utils/portraitUrl';

export type PortraitSize = 'xs' | 'sm' | 'md' | 'lg';

const SIZES: Record<PortraitSize, string> = {
  xs: 'h-5 w-5 rounded-md text-[10px]',
  sm: 'h-11 w-11 rounded-xl text-base',
  md: 'h-16 w-16 rounded-xl text-2xl',
  lg: 'h-40 w-40 rounded-2xl text-5xl',
};

const FRAME =
  'relative inline-flex flex-shrink-0 items-center justify-center overflow-hidden border border-white/15 bg-slate-950/70 font-serif font-semibold text-slate-200 select-none';

export interface CharacterPortraitAvatarProps {
  name: string;
  portraitUrl?: string | null;
  size?: PortraitSize;
  /** Beside the name in text, so a screen reader hears the name once. */
  decorative?: boolean;
  className?: string;
}

function initialOf(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '';
}

const PortraitPicture: React.FC<{ src: string | null; name: string; hidden: boolean }> = ({ src, name, hidden }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={hidden ? '' : `Portrait of ${name || 'this character'}`}
        draggable={false}
        onError={() => setFailed(true)}
        className="h-full w-full object-cover object-[50%_20%]"
      />
    );
  }
  const initial = initialOf(name);
  return (
    <span
      data-portrait-fallback=""
      {...(hidden ? { 'aria-hidden': true } : { role: 'img', 'aria-label': `${name || 'This character'} has no portrait` })}
    >
      {initial || <Icons.PlayerCharacters className="h-1/2 w-1/2" aria-hidden="true" />}
    </span>
  );
};

export const CharacterPortraitAvatar: React.FC<CharacterPortraitAvatarProps> = ({
  name,
  portraitUrl,
  size = 'md',
  decorative = false,
  className,
}) => {
  const src = safePortraitUrl(portraitUrl);
  return (
    <span data-portrait={size} className={twMerge(FRAME, SIZES[size], className)}>
      <PortraitPicture src={src} name={name} hidden={decorative} />
    </span>
  );
};
