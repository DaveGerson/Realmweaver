// components/views/session/StagePanel.tsx
//
// The Stage (docs/design/unstructured-play.md) — where the party is, who is
// with them, and what is happening RIGHT NOW, independent of any prepped
// Scene. It is the centre of a freeform session and a live overlay on a
// scene-driven one: the scene's own cast renders as fixed chips, everyone the
// DM adds on the fly or made up tonight renders as removable chips,
// and the place can be a linked Location or three words typed at the table.
//
// Copy rules (docs/design/schema-presentation-guide.md): second person, plain
// verbs, no data words, no exclamation marks. Nothing here is a required
// field and nothing nags — an empty Stage is an invitation, not a gap.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Campaign, Location, NPC, SessionStage } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { EntityLink } from '@/components/common/EntityLink';
import { twMerge } from 'tailwind-merge';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { answersTo } from '@/utils/recordLabels';
import { sceneMadeUpIn } from '@/utils/sessionRoster';
import { AddSomeone } from './AddSomeone';
import { PANEL, PANEL_HEADING } from './panelStyles';
import { PlaceAsWritten, WrittenInScene } from './WrittenInScene';
import { PICKER, PICKER_OPTION, PickerList, pickerGroups, pickerInputClasses, type PickerRoster } from './PickerList';

/** The Stage as it stands, and where each change the GM makes to it goes. */
export interface StagePanelProps extends PickerRoster {
    campaign: Campaign;
    stage: SessionStage;
  /** The active scene's own cast — on stage because the scene says so. Only someone made up tonight is removable. */
    sceneCast: NPC[];
    /** NPCs the DM put on the Stage — removable. */
    stageCast: NPC[];
    /** The place in effect: the Stage's linked location, else the scene's. */
    presentLocation: Location | null;
    hasActiveScene: boolean;
    onSetLocation: (locationId: string | null, place?: string) => void;
    onAddNpc: (npcId: string) => void;
  /** Makes a person of a name nobody has and puts them on stage. */
  onNameNpc?: (name: string) => void;
    onRemoveNpc: (npcId: string) => void;
    onSetFocus: (focus: string) => void;
    /** Promotes a freeform place to a real Location (improv becomes canon). */
    onSaveFreeformPlace?: () => void;
    onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

/** The quiet text buttons on the Stage ("Change place", "Add someone"). */
const TEXT_BUTTON = 'h-10 @min-[60rem]/runner:h-8 text-xs text-slate-400 hover:text-amber-200';

/** Someone on stage. With `onRemove` the GM can take them off; the written cast is here because the scene says so. */
function CastChip({ npc, onRemove, onNavigate }: { npc: NPC; onRemove?: (npcId: string) => void } & Pick<StagePanelProps, 'onNavigate'>) {
  const name = onNavigate
    ? <EntityLink entityType="npc" entityId={npc.id} label={npc.name} onNavigate={onNavigate} className="text-[13px] no-underline text-amber-100 hover:text-amber-50" />
    : npc.name;
  if (!onRemove) {
    return (
      <span
        className="inline-flex h-9 md:h-8 items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-3 font-serif text-[13px] text-amber-100"
        title="Here because the scene says so"
      >
        {name}
      </span>
    );
  }
  return (
    <span className="inline-flex h-9 md:h-8 items-center gap-0.5 rounded-full border border-amber-300/30 bg-amber-400/10 pl-3 pr-0.5 font-serif text-[13px] text-amber-100">
      {name}
      <button
        type="button"
        onClick={() => onRemove(npc.id)}
        aria-label={`Take ${npc.name} off stage`}
        title="They leave"
        className="flex h-8 w-8 md:h-7 md:w-7 items-center justify-center rounded-full text-amber-200/70 transition-colors hover:bg-red-500/15 hover:text-red-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
      >
        <Icons.X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </span>
  );
}

export const StagePanel: React.FC<StagePanelProps> = ({
    campaign,
    stage,
    sceneCast,
    stageCast,
    presentLocation,
  leftOut,
  expected,
    hasActiveScene,
    onSetLocation,
    onAddNpc,
  onNameNpc,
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

  // Focus handoff for keyboard users: the option they click inside the place picker unmounts with
  // it, so focus would otherwise fall to <body> and the next Tab restarts from the top of the
  // page. The picker hands focus back to the control that opened it. A name tapped on the Stage
  // goes the same way, to "Add someone".
    const placeTriggerRef = useRef<HTMLButtonElement>(null);
  const castTriggerRef = useRef<HTMLButtonElement>(null);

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

  const placeGroups = useMemo(
    () => pickerGroups<Location>({
      options: campaign.locations.filter(l => l.id !== presentLocation?.id),
      matches: answersTo,
      query: placeQuery,
      leftOut: leftOut?.locationIds,
      expected: expected?.locationIds,
      othersLabel: 'Everywhere else',
    }),
    [campaign.locations, expected?.locationIds, leftOut?.locationIds, placeQuery, presentLocation?.id],
  );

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

  const bringOn = (npcId: string) => {
    onAddNpc(npcId);
    castTriggerRef.current?.focus();
  };

    const clearPlace = () => {
        onSetLocation(null);
        closePlacePicker();
    };

    return (
        <section
            aria-label="On stage"
      className={twMerge(PANEL, 'space-y-3')}
        >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className={twMerge(PANEL_HEADING, 'text-amber-300/90')}>
                    <Icons.Roleplay className="w-3.5 h-3.5" aria-hidden="true" />
                    On stage
                </h3>
                {hasActiveScene && (
          <span className="text-[11px] text-slate-500">Someone new stays with the scene. Someone picked is here until the party moves on.</span>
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

      <PlaceAsWritten
        places={campaign.locations} leftOut={leftOut} hidden={placePickerOpen}
        here={presentLocation?.name ?? stage.place} onChoose={choosePlace}
      />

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
          {placeGroups.length === 0 && (
            <p className="px-1 text-xs italic text-slate-400">
              {campaign.locations.length === 0 ? 'No places written yet — name one below.' : 'Nothing matches — name the place below instead.'}
            </p>
          )}
          <PickerList groups={placeGroups}>
            {loc => (
              <button
                type="button"
                onClick={() => choosePlace(loc.id)}
                className={twMerge(PICKER_OPTION, 'font-serif text-emerald-200')}
              >
                {loc.name}
              </button>
            )}
          </PickerList>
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
        {[...sceneCast, ...stageCast].map(npc => (
          <CastChip
            key={npc.id} npc={npc} onNavigate={onNavigate}
            onRemove={stageCast.includes(npc) || sceneMadeUpIn(campaign, npc.id) ? onRemoveNpc : undefined}
          />
        ))}
                <Button
          ref={castTriggerRef}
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

      <WrittenInScene
        records={campaign.npcs} leftOut={leftOut?.npcIds} present={presentIds} hidden={castPickerOpen}
        onAdd={bringOn} onMore={() => setCastPickerOpen(true)}
      />

            {castPickerOpen && (
        <AddSomeone
          campaign={campaign}
          presentIds={presentIds}
          leftOut={leftOut}
          expected={expected}
          query={castQuery}
          onQuery={setCastQuery}
          onAdd={onAddNpc}
          onNameNpc={onNameNpc}
        />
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
