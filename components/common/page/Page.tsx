import React from 'react';
import { twMerge } from 'tailwind-merge';

export type PageLight = 'light' | 'dark';

export interface PageProps extends React.ComponentPropsWithRef<'div'> {
  /**
   * The viewer's light or dark page choice (`data-light`): `'light'` or `'dark'` only.
   * Never pass a mood name here; values outside `'light' | 'dark'` are ignored.
   */
  light?: PageLight;
  /** Keep the children mounted when this surface switches between page and Studio colours. */
  active?: boolean;
  /**
   * The mood's name (`data-mood`), matched against `index.css` mood blocks. Left out,
   * the page inherits an outer page's mood or shows the stylesheet's default mood.
   */
  mood?: string;
  /**
   * Holds atmosphere motion still on this page (`data-still`).
   */
  still?: boolean;
}

/**
 * A page of the book: the scope every illustrated-page screen sits in. It sets the six
 * `--rw-*` colours for its light and mood, the page ground, the ink and the book's type
 * (index.css, "illustrated page: design system"). Layout is the screen's own: pass it in
 * `className`.
 */
export const Page: React.FC<PageProps> = ({ light, mood, still, active = true, className, children, ...props }) => {
  if (!active) return <div {...props} className={className}>{children}</div>;
  const safeLight: PageLight | undefined = light === 'light' || light === 'dark' ? light : undefined;
  return (
    <div
      {...props}
      className={twMerge('rw-page', className)}
      data-light={safeLight}
      data-mood={mood || undefined}
      data-still={still ? '' : undefined}
    >
      {children}
    </div>
  );
};
