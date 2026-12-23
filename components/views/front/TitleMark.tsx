import React from 'react';
import { twMerge } from 'tailwind-merge';
import { BrandMark } from '@/components/common/BrandMark';

interface TitleMarkProps {
  className?: string;
}

/**
 * The mark under the book's name on its title page: the faceted d20 `BrandMark` between two short
 * rules. It is an ornament: a screen reader passes over it.
 */
export const TitleMark: React.FC<TitleMarkProps> = ({ className }) => (
  <div aria-hidden="true" className={twMerge('flex max-w-full items-center gap-[18px]', className)}>
    <span className="h-px w-16 shrink bg-current opacity-25 @min-[40rem]:w-[120px]" />
    <BrandMark size={42} className="flex-none" />
    <span className="h-px w-16 shrink bg-current opacity-25 @min-[40rem]:w-[120px]" />
  </div>
);
