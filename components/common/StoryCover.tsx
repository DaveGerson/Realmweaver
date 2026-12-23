import React from 'react';
import { twMerge } from 'tailwind-merge';

/** The painted study at the head of the title's door. Decoration only. */
export function StoryCover({ className }: { className?: string }) {
  return (
    <img alt="" src="/art/wizards-study.webp" className={twMerge('block h-32 w-full shrink-0 object-cover', className)} />
  );
}
