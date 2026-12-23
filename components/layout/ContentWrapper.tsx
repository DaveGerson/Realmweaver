
import React from 'react';
import type { Icons } from '../common/Icons';
import { PageHeader } from '../common/PageHeader';

interface ContentWrapperProps {
    title: string;
    children: React.ReactNode;
    icon?: keyof typeof Icons;
    /** Small words above the title. */
    eyebrow?: string;
}

export const ContentWrapper: React.FC<ContentWrapperProps> = ({ title, children, icon, eyebrow }) => {
    return (
        <div className="p-4 md:p-6 lg:p-8 h-full overflow-y-auto custom-scrollbar space-y-6 md:space-y-8 animate-fade-in">
            <PageHeader title={title} icon={icon} eyebrow={eyebrow} />
            {children}
        </div>
    );
};
