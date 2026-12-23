
import React from 'react';

const SkeletonPulse: React.FC<{ className?: string }> = ({ className = '' }) => (
    <div className={`bg-white/[0.06] rounded-md shimmer ${className}`} />
);

export const SkeletonCard: React.FC<{ compact?: boolean }> = ({ compact }) => (
    <div className={`bg-slate-900/50 p-4 rounded-xl border border-white/[0.06] space-y-3 ${compact ? 'h-20' : ''}`}>
        <SkeletonPulse className="h-5 w-2/3" />
        <SkeletonPulse className="h-3 w-full" />
        <SkeletonPulse className="h-3 w-4/5" />
        {!compact && <SkeletonPulse className="h-3 w-1/3" />}
    </div>
);

export const SkeletonGeneratorOverlay: React.FC = () => (
    <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm flex flex-col items-center justify-center rounded-xl z-10 animate-fade-in">
        <div className="space-y-3 w-3/4">
            <SkeletonPulse className="h-6 w-1/2 mx-auto" />
            <SkeletonPulse className="h-4 w-full" />
            <SkeletonPulse className="h-4 w-5/6" />
            <SkeletonPulse className="h-4 w-3/4" />
            <SkeletonPulse className="h-3 w-1/3 mx-auto mt-4" />
        </div>
        <p className="mt-5 font-serif text-[15px] italic text-amber-200/90 animate-quill">Weaving into existence...</p>
    </div>
);
