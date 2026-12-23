
import React from 'react';
import type { Icons } from '../common/Icons';
import { PageHeader, PageTitle } from '../common/PageHeader';

interface ContentWrapperProps {
  title: string;
  children: React.ReactNode;
  icon?: keyof typeof Icons;
  /** Small uppercase line above the title; defaults to none. */
  eyebrow?: React.ReactNode;
  /** Controls at the right of the title; under it on a phone. */
  actions?: React.ReactNode;
  /**
     * The child fills the height left under the title instead of the page
     * scrolling — for a canvas that sizes itself to its box (the World Graph).
     */
  fill?: boolean;
}

/** A page under its title, scrolling as one unless its child fills the height. */
export const ContentWrapper: React.FC<ContentWrapperProps> = ({ title, children, icon, eyebrow, actions, fill = false }) => {
  if (fill) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-4 p-4 md:gap-6 md:p-6 lg:p-8 animate-fade-in">
        <PageTitle eyebrow={eyebrow} icon={icon} title={title} />
        <div className="min-h-0 flex-1">{children}</div>
      </div>
    );
  }
  return (
    <div className="p-4 md:p-6 lg:p-8 h-full overflow-y-auto custom-scrollbar space-y-6 md:space-y-8 animate-fade-in">
      {actions
        ? <PageHeader eyebrow={eyebrow} icon={icon} title={title} actions={actions} />
        : <PageTitle eyebrow={eyebrow} icon={icon} title={title} />}
      {children}
    </div>
  );
};
