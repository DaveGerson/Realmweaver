import React from 'react';
import { twMerge } from 'tailwind-merge';
import { LeaderRow } from '@/components/common/page';

interface CatalogueLineProps extends Omit<React.HTMLAttributes<HTMLElement>, 'children'> {
  ref?: React.Ref<HTMLElement>;
  /** What the line is: an `article` standing on its own, or an `li` inside a list. */
  as?: 'article' | 'li';
  /** The name, set as a name. */
  name: string;
  /** What the name is: a heading in a catalogue read by its headings, else a paragraph. */
  nameAs?: 'h2' | 'h3' | 'p';
  /** `md` (27px) for a campaign; `sm` (22px) for something set aside, such as an archived one. */
  size?: 'md' | 'sm';
  /**
   * A pointer's press on the name. Give it what the line's first action does: that action is the
   * button a keyboard and a screen reader use, so the name itself is not one.
   */
  onNameClick?: () => void;
  /** What the dotted leader runs out to: when it was last touched, in a few words. */
  value?: React.ReactNode;
  /** The line's actions, each a `TextButton` with `size="inline"`. */
  actions?: React.ReactNode;
  /** A hairline above the line. */
  ruled?: boolean;
  /** Lines under it, each the full width: a note, the actions that "More" opens, a refusal. */
  children?: React.ReactNode;
}

const NAMES = {
  md: 'rw-name rw-name-sm',
  sm: 'rw-name text-[1.375rem]',
} as const;

/**
 * A line of a catalogue: a name, a dotted leader out to when it was last touched, then its
 * actions as words. When the name
 * leaves no room, the leader, the value and the actions go under it as one line, and on a
 * narrow page the value wraps beside the actions. Built beside the library and the archive:
 * the shared `LeaderRow` keeps its leader and its value apart, so its value cannot wrap under
 * a long name with the leader still leading to it.
 */
export const CatalogueLine: React.FC<CatalogueLineProps> = ({
  as: Line = 'article',
  name,
  nameAs: Name = 'h3',
  size = 'md',
  onNameClick,
  value,
  actions,
  ruled = false,
  children,
  className,
  ref,
  ...props
}) => (
  <Line
    {...props}
    // One ref type for either element: a caller only needs the line as an element.
    ref={ref as React.Ref<HTMLLIElement>}
    className={twMerge('flex flex-wrap items-baseline gap-x-3 py-[0.71875rem]', ruled && 'border-t border-rw-rule', className)}
  >
    <Name
      data-line-name=""
      onClick={onNameClick}
      className={twMerge(
        NAMES[size],
        'min-w-0 max-w-full [overflow-wrap:anywhere]',
        onNameClick && 'cursor-pointer underline-offset-4 hover:underline'
      )}
    >
      {name}
    </Name>
    {/* One group, so the leader never stands on a line by itself: it wraps with what it leads to. */}
    <LeaderRow
      as="div"
      label={null}
      labelProps={{ className: 'hidden' }}
      className="flex-auto flex-wrap items-baseline gap-x-3 gap-y-1"
    >
      {value && <span className="min-w-0 text-sm text-rw-soft">{value}</span>}
      {actions}
    </LeaderRow>
    {React.Children.toArray(children).length > 0 && <div className="basis-full">{children}</div>}
  </Line>
);
