
import React, { useState, useCallback, useMemo } from 'react';
import type { Campaign, SessionLog, Scene, Beat } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { twMerge } from 'tailwind-merge';
import { campaignService } from '@/services/campaignService';
import { EntityLink } from '@/components/common/EntityLink';
import { inputBaseClasses } from '@/components/common/Textarea';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { LooseEndsPanel } from './LooseEndsPanel';
// Strong start (docs/design/lazy-dm-lens.md §4 R1) is zero-new-schema: it is
// written by the Session Prep Wizard as a leading delimited section of
// `prepNotes`. Reuse the wizard's own encoder/decoder so the write side and
// this, the read side, can never drift apart.
import { parseStrongStartPrepNotes } from '@/utils/strongStartFormat';
// The scene menu (docs/design/unstructured-play.md): tonight's scenes may come
// from any adventure, and any prepped scene can be pulled off the shelf live.
import { deriveSceneShelf, resolveSceneById } from '@/utils/storyDerivations';

/** One player character's share of tonight's spotlight, for the strip at the bottom. */
export interface SpotlightTonightEntry {
    pcId: string;
    pcName: string;
    /** Running-log entries tonight that named or tagged this character. */
    count: number;
}

interface SceneListPanelProps {
    plannedScenes: Scene[];
    activeSceneId: string | null | undefined;
    campaign: Campaign;
    sessionLog: SessionLog;
    previousSessionRecap: string | null;
    mobileTab: 'scenes' | 'active' | 'tools';
    onSelectScene: (sceneId: string) => void;
    onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
    // ── Unstructured play (all optional; legacy callers render the list as before) ──
    /** Pulls a prepped scene from any adventure into tonight's list. Enables the shelf picker. */
    onAddScene?: (sceneId: string) => void;
    /** Puts a scene back on the shelf. Enables the per-scene remove control. */
    onRemoveScene?: (sceneId: string) => void;
    /** Makes a beat the Stage's "what's happening right now". Enables the per-beat play control. */
    onPlayBeat?: (beat: Beat) => void;
    /** Who has had a moment tonight — shown as a compact strip when supplied. */
    spotlightTonight?: SpotlightTonightEntry[];
}

/**
 * The status glyph reads the scene MENU, not a track: a started scene that is
 * not the one on stage shows as paused (come back any time), not as done.
 */
const sceneStatusIcon = (scene: Scene, isActive: boolean) => {
    if (isActive) return <Icons.Play className="w-4 h-4 text-amber-300" />;
    switch (scene.status) {
        case 'completed': return <Icons.CheckCircle className="w-4 h-4 text-green-300/80" />;
        case 'in-progress': return <Icons.Stalled className="w-4 h-4 text-slate-400" aria-label="Started — come back any time" />;
        default: return <div className="w-4 h-4 rounded-full border border-slate-500" />;
    }
};

/** The rail's section headings: small letter-spaced caps, structural. */
const RAIL_HEADING = 'text-[11px] font-semibold text-slate-400 uppercase tracking-[0.18em]';

/** Controls that only show on hover with a mouse — but always on touch, and on keyboard focus. */
const HOVER_REVEAL =
    'opacity-100 @min-[60rem]/runner:opacity-0 @min-[60rem]/runner:group-hover/scene:opacity-100 @min-[60rem]/runner:group-focus-within/scene:opacity-100 @min-[60rem]/runner:focus-visible:opacity-100';

export const SceneListPanel: React.FC<SceneListPanelProps> = ({
    plannedScenes,
    activeSceneId,
    campaign,
    sessionLog,
    previousSessionRecap,
    mobileTab,
    onSelectScene,
    onNavigate,
    onAddScene,
    onRemoveScene,
    onPlayBeat,
    spotlightTonight,
}) => {
    const [beatInput, setBeatInput] = useState('');
    const [shelfOpen, setShelfOpen] = useState(false);

    const handleAddBeat = useCallback(() => {
        const title = beatInput.trim();
        if (!title) return;
        campaignService.addBeat(title);
        setBeatInput('');
    }, [beatInput]);

    // A strong start written at prep time is the first thing the DM says, so it
    // is the first thing on this screen — surfaced above Scenes, never hunted
    // for. Parsing is defensive by construction: anything that isn't exactly
    // the wizard's delimited block is left as ordinary (unrendered-here) prep
    // notes, never partially displayed.
    const { strongStart } = useMemo(
        () => parseStrongStartPrepNotes(sessionLog.prepNotes),
        [sessionLog.prepNotes]
    );

    const shelf = useMemo(
        () => (onAddScene ? deriveSceneShelf(campaign, sessionLog) : []),
        [campaign, sessionLog, onAddScene]
    );

    /** The owning adventure's title when a scene was pulled from a different adventure than tonight's. */
    const foreignAdventureTitle = (sceneId: string): string | null => {
        const resolved = resolveSceneById(campaign, sceneId);
        if (!resolved) return null;
        if (sessionLog.adventureId && resolved.adventure.id === sessionLog.adventureId) return null;
        if (!sessionLog.adventureId && campaign.adventures.length <= 1) return null;
        return resolved.adventure.title;
    };

    return (
        <div className={twMerge(
            "flex-shrink-0 bg-slate-950/40 border-r border-white/[0.06] overflow-y-auto custom-scrollbar p-3",
            "w-full @min-[60rem]/runner:w-64",
            mobileTab === 'scenes' ? "flex flex-col @min-[60rem]/runner:flex" : "hidden @min-[60rem]/runner:flex @min-[60rem]/runner:flex-col"
        )}>
            {strongStart && (
                <div className="mb-4 pb-4 border-b border-white/[0.06]">
                    <h2 className="text-[11px] font-semibold text-amber-300/90 uppercase tracking-[0.18em] mb-2 flex items-center gap-1.5">
                        <Icons.Zap className="w-3.5 h-3.5" aria-hidden="true" /> Strong Start
                    </h2>
                    {/* The first thing the DM says, so it reads as prose on the page. */}
                    <p className="surface-page rounded-lg px-3 py-2.5 font-serif text-[14px] leading-relaxed text-slate-100 whitespace-pre-wrap">{strongStart}</p>
                </div>
            )}
            <h2 className={twMerge(RAIL_HEADING, 'mb-1 px-1')}>Scenes</h2>
            {onAddScene && plannedScenes.length > 0 && (
                <p className="text-[11px] text-slate-500 mb-2 px-1">Play them in any order</p>
            )}
            <div className="space-y-1">
                {plannedScenes.map((scene) => {
                    const sceneLocation = scene.locationId
                        ? campaign.locations.find(l => l.id === scene.locationId)
                        : null;
                    const sceneNpcCount = scene.npcIds.length;
                    const isActive = activeSceneId === scene.id;
                    const owner = foreignAdventureTitle(scene.id);
                    return (
                        <div
                            key={scene.id}
                            className={twMerge(
                                "relative flex items-stretch rounded-lg text-sm transition-colors group/scene",
                                isActive
                                    ? "bg-white/[0.06]"
                                    : "hover:bg-white/[0.04]"
                            )}
                        >
                            {/* The scene on stage: a lifted row with a short gold edge */}
                            {isActive && (
                                <span
                                    aria-hidden="true"
                                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-amber-300 shadow-[0_0_10px_rgb(246_212_126/0.55)]"
                                />
                            )}
                            {/* Main scene button — click to enter */}
                            <button
                                onClick={() => onSelectScene(scene.id)}
                                aria-current={isActive ? 'true' : undefined}
                                className={twMerge(
                                    "flex-1 flex items-start gap-2 pl-2.5 pr-1 py-2 min-h-[44px] text-left min-w-0 rounded-lg",
                                    "focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70",
                                    isActive
                                        ? "text-amber-100 font-medium"
                                        : scene.status === 'completed'
                                        ? "text-slate-500"
                                        : "text-slate-200"
                                )}
                            >
                                <span className="flex-shrink-0 mt-0.5">{sceneStatusIcon(scene, isActive)}</span>
                                <span className="flex flex-col min-w-0">
                                    <span className="line-clamp-2 leading-snug">{scene.title}</span>
                                    {owner && (
                                        <span className="text-[11px] text-orange-300/80 truncate" title={`From ${owner}`}>
                                            {owner}
                                        </span>
                                    )}
                                    {(sceneLocation || sceneNpcCount > 0) && (
                                        <span className="flex items-center gap-1.5 mt-0.5 min-w-0">
                                            {sceneLocation && (
                                                <span className="text-[11px] text-emerald-300/80 truncate max-w-[9rem]" title={sceneLocation.name}>
                                                    {sceneLocation.name}
                                                </span>
                                            )}
                                            {sceneNpcCount > 0 && (
                                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/[0.05] text-slate-400 flex-shrink-0 tabular-nums">
                                                    {sceneNpcCount} NPC{sceneNpcCount !== 1 ? 's' : ''}
                                                </span>
                                            )}
                                        </span>
                                    )}
                                </span>
                            </button>
                            {/* Info icon — hover to show EntityQuickCard tooltip */}
                            <div className="flex items-center pr-1 flex-shrink-0">
                                <EntityLink
                                    entityType="scene"
                                    entityId={scene.id}
                                    label={<Icons.Help className="w-3.5 h-3.5 text-slate-500 hover:text-blue-300 transition-colors" aria-hidden="true" />}
                                    onNavigate={onNavigate ?? (() => {})}
                                    className="flex h-8 w-8 items-center justify-center rounded-md no-underline"
                                />
                                {onRemoveScene && scene.status !== 'completed' && (
                                    <button
                                        type="button"
                                        onClick={() => onRemoveScene(scene.id)}
                                        aria-label={`Put "${scene.title}" back on the shelf`}
                                        title="Not tonight — back on the shelf"
                                        className={twMerge(
                                            "flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:text-red-300 hover:bg-red-500/10 transition-opacity",
                                            "focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70",
                                            HOVER_REVEAL
                                        )}
                                    >
                                        <Icons.X className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                )}
                            </div>
                        </div>
                    );
                })}
                {plannedScenes.length === 0 && (
                    <p className="text-xs text-slate-400 italic px-1">No scenes planned</p>
                )}
            </div>

            {/* The shelf — every prepped scene in the campaign, from any adventure */}
            {onAddScene && (
                <div className="mt-2">
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShelfOpen(o => !o)}
                        aria-expanded={shelfOpen}
                        className="w-full justify-start h-10 @min-[60rem]/runner:h-8 text-xs text-slate-400 hover:text-amber-200"
                    >
                        <Icons.Plus className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                        Pull a scene from the shelf
                    </Button>
                    {shelfOpen && (
                        <div className="mt-1 rounded-xl border border-white/[0.07] bg-slate-950/50 p-1.5 space-y-0.5">
                            {shelf.length === 0 ? (
                                <p className="text-[11px] text-slate-400 italic px-1.5 py-1">
                                    Nothing on the shelf — every prepped scene is already in tonight's list.
                                </p>
                            ) : (
                                shelf.map(({ scene, adventureTitle }) => (
                                    <button
                                        key={scene.id}
                                        type="button"
                                        onClick={() => { onAddScene(scene.id); }}
                                        aria-label={`Add "${scene.title}" to tonight`}
                                        className="w-full min-h-10 text-left px-2 py-1.5 rounded-lg text-sm text-slate-200 hover:bg-white/[0.06] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                                    >
                                        <span className="block truncate">{scene.title}</span>
                                        <span className="block text-[11px] text-orange-300/80 truncate">{adventureTitle}</span>
                                    </button>
                                ))
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* Previous Session Recap */}
            {previousSessionRecap && (
                <div className="mt-6 px-1">
                    <h2 className={twMerge(RAIL_HEADING, 'mb-2')}>Last Session</h2>
                    <p className="text-xs text-slate-300 leading-relaxed">
                        {previousSessionRecap.substring(0, 300)}{previousSessionRecap.length > 300 ? '...' : ''}
                    </p>
                </div>
            )}

            {/* Loose ends carried forward (roadmap L3) */}
            <LooseEndsPanel campaign={campaign} onNavigate={onNavigate} />

            {/* Beats Section */}
            <div className="mt-6">
                <h2 className={twMerge(RAIL_HEADING, 'mb-2 px-1')}>Beats</h2>
                <div className="space-y-0.5">
                    {(sessionLog.beats || []).map((beat: Beat) => (
                        <div
                            key={beat.id}
                            className="flex items-start gap-1.5 group/scene rounded-lg px-1 py-0.5 hover:bg-white/[0.04]"
                        >
                            <button
                                onClick={() => campaignService.toggleBeatComplete(beat.id)}
                                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-slate-400 hover:text-amber-300 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                                title={beat.isCompleted ? 'Mark incomplete' : 'Mark complete'}
                                aria-label={beat.isCompleted ? `Mark "${beat.title}" not done` : `Mark "${beat.title}" done`}
                            >
                                {beat.isCompleted
                                    ? <Icons.CheckCircle className="w-4 h-4 text-green-300/80" aria-hidden="true" />
                                    : <span className="w-4 h-4 rounded border border-slate-500 group-hover/scene:border-amber-400/70" aria-hidden="true" />
                                }
                            </button>
                            <span className={twMerge(
                                "flex-1 min-w-0 py-1.5 text-xs leading-snug",
                                beat.isCompleted ? "line-through text-slate-500" : "text-slate-200"
                            )}>
                                {beat.title}
                                {beat.notes && (
                                    <span className="block text-slate-400 not-italic mt-0.5">{beat.notes}</span>
                                )}
                            </span>
                            {onPlayBeat && !beat.isCompleted && (
                                <button
                                    type="button"
                                    onClick={() => onPlayBeat(beat)}
                                    aria-label={`Play beat: ${beat.title}`}
                                    title="Make this what's happening right now"
                                    className={twMerge(
                                        "flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md transition-opacity text-slate-400 hover:text-amber-300 hover:bg-white/[0.06]",
                                        "focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70",
                                        HOVER_REVEAL
                                    )}
                                >
                                    <Icons.Play className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                            )}
                            <button
                                onClick={() => campaignService.deleteBeat(beat.id)}
                                className={twMerge(
                                    "flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md transition-opacity text-slate-500 hover:text-red-300 hover:bg-red-500/10",
                                    "focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70",
                                    HOVER_REVEAL
                                )}
                                title="Delete beat"
                                aria-label={`Delete beat: ${beat.title}`}
                            >
                                <Icons.X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </div>
                    ))}
                    {(sessionLog.beats || []).length === 0 && (
                        <p className="text-xs text-slate-400 italic px-1">No beats yet</p>
                    )}
                </div>
                <div className="flex gap-1.5 mt-2">
                    <input
                        type="text"
                        value={beatInput}
                        onChange={(e) => setBeatInput(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') handleAddBeat(); }}
                        placeholder="Add a beat..."
                        aria-label="Add a beat"
                        className={twMerge(inputBaseClasses, 'flex-1 min-w-0 h-10 @min-[60rem]/runner:h-9 px-3 text-sm')}
                    />
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleAddBeat}
                        disabled={!beatInput.trim()}
                        className="h-10 w-10 @min-[60rem]/runner:h-9 @min-[60rem]/runner:w-9 flex-shrink-0 px-0"
                        title="Add beat"
                        aria-label="Add beat"
                    >
                        <Icons.Plus className="w-4 h-4" aria-hidden="true" />
                    </Button>
                </div>
            </div>

            {/* Spotlight tonight — who has had a moment, read off the running log */}
            {spotlightTonight && spotlightTonight.length > 0 && (
                <div className="mt-6">
                    <h2 className={twMerge(RAIL_HEADING, 'mb-2 px-1')}>Spotlight Tonight</h2>
                    <ul className="space-y-1.5" aria-label="Spotlight tonight">
                        {spotlightTonight.map(entry => (
                            <li key={entry.pcId} className="flex items-center justify-between gap-2 px-1 text-xs">
                                <span className={twMerge('truncate font-serif text-[13px]', entry.count === 0 ? 'text-teal-100' : 'text-teal-200/80')}>
                                    {entry.pcName}
                                </span>
                                <span
                                    className={twMerge(
                                        'flex-shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border tabular-nums',
                                        entry.count === 0
                                            ? 'border-amber-300/30 bg-amber-400/10 text-amber-200'
                                            : 'border-white/[0.08] bg-white/[0.04] text-slate-400'
                                    )}
                                    title={entry.count === 0 ? 'No moment yet tonight' : `${entry.count} moment${entry.count === 1 ? '' : 's'} tonight`}
                                >
                                    {entry.count === 0 ? 'quiet so far' : `${entry.count} moment${entry.count === 1 ? '' : 's'}`}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
};
