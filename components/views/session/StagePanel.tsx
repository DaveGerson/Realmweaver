// components/views/session/StagePanel.tsx
//
// The Stage (docs/design/unstructured-play.md) — where the party is, who is
// with them, and what is happening RIGHT NOW, independent of any prepped
// Scene. It is the centre of a freeform session and a live overlay on a
// scene-driven one: the scene's own cast renders as fixed chips, everyone the
// DM adds on the fly renders as removable chips, and the place can be a linked
// Location or three words typed at the table.
//
// Copy rules (docs/design/schema-presentation-guide.md): second person, plain
// verbs, no data words, no exclamation marks. Nothing here is a required
// field and nothing nags — an empty Stage is an invitation, not a gap.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Campaign, Location, NPC, SessionStage } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { EntityLink } from '@/components/common/EntityLink';
import { inputBaseClasses } from '@/components/common/Textarea';
import { twMerge } from 'tailwind-merge';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';

/** How many matches a picker lists before asking for a narrower search. */
const PICKER_LIMIT = 8;

export interface StagePanelProps {
    campaign: Campaign;
    stage: SessionStage;
    /** The active scene's own cast — on stage because the scene says so; not removable here. */
    sceneCast: NPC[];
    /** NPCs the DM put on the Stage — removable. */
    stageCast: NPC[];
    /** The place in effect: the Stage's linked location, else the scene's. */
    presentLocation: Location | null;
    hasActiveScene: boolean;
    onSetLocation: (locationId: string | null, place?: string) => void;
    onAddNpc: (npcId: string) => void;
    onRemoveNpc: (npcId: string) => void;
    onSetFocus: (focus: string) => void;
    /** Promotes a freeform place to a real Location (improv becomes canon). */
    onSaveFreeformPlace?: () => void;
    onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

/** Every field on the Stage is the app's recessed ink well. */
const pickerInputClasses = twMerge(inputBaseClasses, 'w-full h-10 px-3 text-sm');

/** A picker's pop-down: one quiet well under the control that opened it. */
const PICKER = 'rounded-xl border border-white/[0.08] bg-slate-950/50 p-3 space-y-2';

/** An option row in a picker — a real tap target on a phone, compact on a desk. */
const OPTION =
    'w-full min-h-10 md:min-h-9 text-left px-2.5 py-1.5 rounded-lg text-sm transition-colors hover:bg-white/[0.06] ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70';

/** The quiet text buttons on the Stage ("Change place", "Add someone"). */
const TEXT_BUTTON = 'h-10 md:h-8 text-xs text-slate-400 hover:text-amber-200';

export const StagePanel: React.FC<StagePanelProps> = ({
    campaign,
    stage,
    sceneCast,
    stageCast,
    presentLocation,
    hasActiveScene,
    onSetLocation,
    onAddNpc,
    onRemoveNpc,
    onSetFocus,
    onSaveFreeformPlace,
    onNavigate,
}) => {
    const [placePickerOpen, setPlacePickerOpen] = useState(false);
    const [placeQuery, setPlaceQuery] = useState('');
    const [freeformPlace, setFreeformPlace] = useState('');
    const [castPickerOpen, setCastPickerOpen] = useState(false);
    const [castQuery, setCastQuery] = useState('');
    const [focusDraft, setFocusDraft] = useState(stage.focus ?? '');

    // Focus handoff for keyboard users: the option they click inside a picker
    // unmounts with it (or drops out of the list once that NPC is present), so
    // focus would otherwise fall to <body> and the next Tab restarts from the
    // top of the page. The place picker hands focus back to the control that
    // opened it; the cast picker stays open, so it hands focus to its search.
    const placeTriggerRef = useRef<HTMLButtonElement>(null);
    const castSearchRef = useRef<HTMLInputElement>(null);

    // The focus box mirrors the store but is edited locally, so a store update
    // from elsewhere (a beat played from the scene list, a Stage reset on
    // entering a scene) lands in the box without clobbering a half-typed line
    // only when the box is not the thing that changed.
    useEffect(() => {
        setFocusDraft(stage.focus ?? '');
    }, [stage.focus]);

    const presentIds = useMemo(
        () => new Set([...sceneCast.map(n => n.id), ...stageCast.map(n => n.id)]),
        [sceneCast, stageCast]
    );

    const placeMatches = useMemo(() => {
        const q = placeQuery.trim().toLowerCase();
        const pool = campaign.locations.filter(l => l.id !== presentLocation?.id);
        const matched = q ? pool.filter(l => l.name.toLowerCase().includes(q)) : pool;
        return matched.slice(0, PICKER_LIMIT);
    }, [campaign.locations, placeQuery, presentLocation?.id]);

    const castMatches = useMemo(() => {
        const q = castQuery.trim().toLowerCase();
        const pool = campaign.npcs.filter(n => !presentIds.has(n.id));
        const matched = q ? pool.filter(n => n.name.toLowerCase().includes(q)) : pool;
        return matched.slice(0, PICKER_LIMIT);
    }, [campaign.npcs, castQuery, presentIds]);

    const isFreeformPlace = !presentLocation && !!stage.place?.trim();
    const isEmpty =
        !hasActiveScene &&
        !presentLocation &&
        !stage.place?.trim() &&
        sceneCast.length === 0 &&
        stageCast.length === 0 &&
        !stage.focus?.trim();

    const commitFocus = () => {
        if (focusDraft.trim() === (stage.focus ?? '').trim()) return;
        onSetFocus(focusDraft);
    };

    const closePlacePicker = () => {
        setPlacePickerOpen(false);
        setPlaceQuery('');
        setFreeformPlace('');
        placeTriggerRef.current?.focus();
    };

    const choosePlace = (locationId: string) => {
        onSetLocation(locationId);
        closePlacePicker();
    };

    const chooseFreeformPlace = () => {
        const text = freeformPlace.trim();
        if (!text) return;
        onSetLocation(null, text);
        closePlacePicker();
    };

    const clearPlace = () => {
        onSetLocation(null);
        closePlacePicker();
    };

    const addNpc = (npcId: string) => {
        onAddNpc(npcId);
        setCastQuery('');
        castSearchRef.current?.focus();
    };

    return (
        <section
            aria-label="On stage"
            className="rounded-xl border border-white/[0.08] bg-slate-800/45 p-4 md:p-5 space-y-3 shadow-card backdrop-blur-sm"
        >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <h3 className="text-[11px] font-semibold text-amber-300/90 uppercase tracking-[0.18em] flex items-center gap-2">
                    <Icons.Roleplay className="w-3.5 h-3.5" aria-hidden="true" />
                    On stage
                </h3>
                {hasActiveScene && (
                    <span className="text-[11px] text-slate-500">Anything you add here joins the scene</span>
                )}
            </div>

            {isEmpty && (
                <p className="text-sm text-slate-400 italic leading-relaxed">
                    Set the stage: where is the party, and who is with them? Or pick a scene from the list — either way works.
                </p>
            )}

            {/* Place */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Icons.MapPin className="w-4 h-4 text-emerald-400 flex-shrink-0" aria-hidden="true" />
                {presentLocation ? (
                    <span className="font-serif text-base font-semibold leading-snug text-emerald-200">
                        {onNavigate
                            ? <EntityLink entityType="location" entityId={presentLocation.id} label={presentLocation.name} onNavigate={onNavigate} className="text-emerald-200 hover:text-emerald-100" />
                            : presentLocation.name}
                    </span>
                ) : isFreeformPlace ? (
                    <span className="font-serif text-base italic text-slate-200">{stage.place}</span>
                ) : (
                    <span className="text-sm text-slate-400 italic">Nowhere in particular yet</span>
                )}
                <Button
                    ref={placeTriggerRef}
                    variant="ghost"
                    size="sm"
                    onClick={() => setPlacePickerOpen(o => !o)}
                    aria-expanded={placePickerOpen}
                    className={TEXT_BUTTON}
                >
                    {presentLocation || isFreeformPlace ? 'Change place' : 'Set the place'}
                </Button>
                {isFreeformPlace && onSaveFreeformPlace && (
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={onSaveFreeformPlace}
                        className="h-10 md:h-8 text-xs text-emerald-300/90 hover:text-emerald-200"
                        title="Turn this place into a location you can come back to"
                    >
                        <Icons.Plus className="w-3 h-3 mr-1" aria-hidden="true" />
                        Save as a location
                    </Button>
                )}
            </div>

            {placePickerOpen && (
                <div className={PICKER}>
                    <input
                        type="text"
                        value={placeQuery}
                        onChange={e => setPlaceQuery(e.target.value)}
                        placeholder="Search your places…"
                        aria-label="Search places"
                        className={pickerInputClasses}
                        autoFocus
                    />
                    {placeMatches.length > 0 ? (
                        <ul className="space-y-0.5">
                            {placeMatches.map(loc => (
                                <li key={loc.id}>
                                    <button
                                        type="button"
                                        onClick={() => choosePlace(loc.id)}
                                        className={twMerge(OPTION, 'font-serif text-emerald-200')}
                                    >
                                        {loc.name}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="text-xs text-slate-400 italic px-1">
                            {campaign.locations.length === 0 ? 'No places written yet — name one below.' : 'Nothing matches — name the place below instead.'}
                        </p>
                    )}
                    <div className="flex gap-1.5 pt-2 border-t border-white/[0.06]">
                        <input
                            type="text"
                            value={freeformPlace}
                            onChange={e => setFreeformPlace(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') chooseFreeformPlace(); }}
                            placeholder="Or just name it: a nameless roadside shrine"
                            aria-label="Name a place"
                            className={pickerInputClasses}
                        />
                        <Button variant="secondary" size="sm" onClick={chooseFreeformPlace} disabled={!freeformPlace.trim()} className="h-10 flex-shrink-0">
                            Use it
                        </Button>
                    </div>
                    {(presentLocation || isFreeformPlace) && (
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={clearPlace}
                            className="h-10 md:h-8 text-xs text-slate-400 hover:text-slate-200"
                        >
                            Clear the place
                        </Button>
                    )}
                </div>
            )}

            {/* Cast */}
            <div className="flex flex-wrap items-center gap-1.5">
                <Icons.NPCs className="w-4 h-4 text-amber-400 flex-shrink-0" aria-hidden="true" />
                {sceneCast.length === 0 && stageCast.length === 0 && (
                    <span className="text-sm text-slate-400 italic">No one here yet</span>
                )}
                {sceneCast.map(npc => (
                    <span
                        key={`scene-${npc.id}`}
                        className="inline-flex h-9 md:h-8 items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-3 font-serif text-[13px] text-amber-100"
                        title="Here because the scene says so"
                    >
                        {onNavigate
                            ? <EntityLink entityType="npc" entityId={npc.id} label={npc.name} onNavigate={onNavigate} className="text-[13px] no-underline text-amber-100 hover:text-amber-50" />
                            : npc.name}
                    </span>
                ))}
                {stageCast.map(npc => (
                    <span
                        key={`stage-${npc.id}`}
                        className="inline-flex h-9 md:h-8 items-center gap-0.5 rounded-full border border-amber-300/30 bg-amber-400/10 pl-3 pr-0.5 font-serif text-[13px] text-amber-100"
                    >
                        {onNavigate
                            ? <EntityLink entityType="npc" entityId={npc.id} label={npc.name} onNavigate={onNavigate} className="text-[13px] no-underline text-amber-100 hover:text-amber-50" />
                            : npc.name}
                        <button
                            type="button"
                            onClick={() => onRemoveNpc(npc.id)}
                            aria-label={`Take ${npc.name} off stage`}
                            title="They leave"
                            className="flex h-8 w-8 md:h-7 md:w-7 items-center justify-center rounded-full text-amber-200/70 transition-colors hover:bg-red-500/15 hover:text-red-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                        >
                            <Icons.X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                    </span>
                ))}
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setCastPickerOpen(o => !o)}
                    aria-expanded={castPickerOpen}
                    className={TEXT_BUTTON}
                >
                    <Icons.UserPlus className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                    Add someone
                </Button>
            </div>

            {castPickerOpen && (
                <div className={PICKER}>
                    <input
                        ref={castSearchRef}
                        type="text"
                        value={castQuery}
                        onChange={e => setCastQuery(e.target.value)}
                        placeholder="Who walks in?"
                        aria-label="Search NPCs"
                        className={pickerInputClasses}
                        autoFocus
                    />
                    {castMatches.length > 0 ? (
                        <ul className="space-y-0.5">
                            {castMatches.map(npc => (
                                <li key={npc.id}>
                                    <button
                                        type="button"
                                        onClick={() => addNpc(npc.id)}
                                        className={twMerge(OPTION, 'flex items-center gap-2')}
                                    >
                                        <Icons.Plus className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" aria-hidden="true" />
                                        {/* The name keeps its room; the traits give way first. */}
                                        <span className="shrink-0 max-w-[55%] truncate font-serif text-amber-200">{npc.name}</span>
                                        {npc.traits && <span className="min-w-0 truncate text-xs text-slate-400">— {npc.traits}</span>}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="text-xs text-slate-400 italic px-1">
                            {campaign.npcs.length === 0 ? 'No one lives here yet.' : 'Nothing matches.'}
                        </p>
                    )}
                    <p className="text-[11px] leading-snug text-slate-500 px-1">Someone brand new? Quick NPC in the tools column makes them and puts them on stage.</p>
                </div>
            )}

            {/* Focus */}
            <div className="flex items-center gap-2">
                <Icons.Zap className="w-4 h-4 text-amber-400 flex-shrink-0" aria-hidden="true" />
                <input
                    type="text"
                    value={focusDraft}
                    onChange={e => setFocusDraft(e.target.value)}
                    onBlur={commitFocus}
                    onKeyDown={e => {
                        if (e.key === 'Enter') {
                            commitFocus();
                            (e.target as HTMLInputElement).blur();
                        }
                    }}
                    placeholder="What's happening right now…"
                    aria-label="What's happening right now"
                    className={pickerInputClasses}
                />
            </div>
        </section>
    );
};
