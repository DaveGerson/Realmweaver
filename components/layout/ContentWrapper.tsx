
import React from 'react';
import { Icons } from '../common/Icons';
import { PageTitle } from '../common/PageHeader';

interface ContentWrapperProps {
    title: string;
    children: React.ReactNode;
    icon?: keyof typeof Icons;
    /** Small uppercase line above the title; defaults to none. */
    eyebrow?: React.ReactNode;
    /**
     * The child fills the height left under the title instead of the page
     * scrolling — for a canvas that sizes itself to its box (the World Graph).
     */
    fill?: boolean;
}

export const ContentWrapper: React.FC<ContentWrapperProps> = ({ title, children, icon, eyebrow, fill = false }) => {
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
            <PageTitle eyebrow={eyebrow} icon={icon} title={title} />
            {children}
        </div>
    );
};
