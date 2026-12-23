/** "Draft zones" at a place's battlefield: the button, the wait, and the drafts to choose from under it. */
import React, { useId } from 'react';
import type { Zone } from '@/types/index';
import { Icons } from '@/components/common/Icons';
import { LoadingState } from '@/components/common/LoadingState';
import { PanelButton, type PanelLook } from '@/components/common/PanelButton';
import { CancelRequestButton } from '@/components/dialogs/CancelRequestButton';
import { ZoneNote } from '@/components/tools/combat/ZoneNotes';
import type { PlaceZone } from '@/utils/placeZones';
import type { ZoneDraftsState } from './useZoneDrafts';
import { draftAdds, type DraftedZone } from './zoneDraftRows';

type ButtonRef = React.RefObject<HTMLButtonElement | null>;

/** The drafts on the laptop's form, and on the page a phone or tablet shows (static map). */
const LOOKS = {
  form: {
    card: 'border-white/[0.07] bg-white/[0.025] hover:border-white/[0.14]',
    ticked: 'border-amber-300/40 bg-amber-400/[0.08]',
    tick: 'mt-1 h-4 w-4',
    notes: 'text-sm leading-relaxed text-slate-300',
    hint: 'text-xs text-slate-400',
    lead: 'text-xs text-slate-300',
    problem: 'text-xs text-red-300',
    actions: 'gap-2',
  },
  page: {
    card: 'border-rw-rule',
    ticked: 'border-rw-ink',
    tick: 'mt-0.5 size-5 accent-rw-rubric',
    notes: 'rw-body',
    hint: 'rw-label',
    lead: 'rw-label',
    problem: 'rw-label text-rw-ink',
    actions: 'gap-x-6 gap-y-2',
  },
};

/** Asks for the drafts. They open under it, in `ZoneDrafts`. */
export const DraftZonesButton: React.FC<{ state: ZoneDraftsState; ref: ButtonRef; look: PanelLook }> = ({ state, ref, look }) => (
  <PanelButton ref={ref} look={look} variant="secondary" onClick={() => void state.ask()} disabled={state.drafting}>
    {look === 'form' && <Icons.Sparkles className="mr-1.5 h-3 w-3" aria-hidden="true" />} Draft zones
  </PanelButton>
);

interface DraftCardProps {
  draft: DraftedZone;
  /** What keeping it would add, as the place would then read. */
  adds: PlaceZone;
  /** The GM has a zone of this name. */
  yours: boolean;
  ticked: boolean;
  nameOf: (id: string) => string;
  look: PanelLook;
  onToggle: () => void;
}

const DraftCard: React.FC<DraftCardProps> = ({ draft, adds, yours, ticked, nameOf, look, onToggle }) => {
  const notesId = useId();
  const words = LOOKS[look];
  return (
    <li>
      <label
        className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors ${ticked ? words.ticked : words.card}`}
      >
        <input
          type="checkbox"
          checked={ticked}
          onChange={onToggle}
          aria-label={adds.label}
          aria-describedby={notesId}
          className={`flex-shrink-0 ${words.tick}`}
        />
        <div id={notesId} className={`min-w-0 flex-1 space-y-0.5 break-words ${words.notes}`}>
          <ZoneNote zone={adds} nameOf={nameOf} look={look} />
          {yours && <p className={words.hint}>You have this zone. This fills in only what you left blank.</p>}
          <p className={words.hint}>
            {draft.takenFrom ? `Taken from “${draft.takenFrom}”` : 'The AI did not say what it took this from.'}
          </p>
        </div>
      </label>
    </li>
  );
};

interface ZoneDraftsProps {
  state: ZoneDraftsState;
  /** The place's zones as the page has them. */
  zones: Zone[];
  /** The same zones, as they are read elsewhere. */
  read: PlaceZone[];
  /** The button that asked: it takes the focus back when the drafts go. */
  askedBy: ButtonRef;
  look: PanelLook;
}

/** The wait, what went wrong, or the drafts with a tick for each and one press to keep them or let them go. */
export const ZoneDrafts: React.FC<ZoneDraftsProps> = ({ state, zones, read, askedBy, look }) => {
  const words = LOOKS[look];
  const { drafts, ticked, drafting, error } = state;
  const nameOf = (id: string) => [...read, ...drafts].find(zone => zone.id === id)?.label ?? '';
  const done = (press: () => void) => () => {
    press();
    askedBy.current?.focus();
  };
  return (
    <>
      {drafting && (
        <LoadingState
          size="inline"
          look={look}
          label="Drafting zones from what this place says…"
          action={<CancelRequestButton look={look} onCancel={state.cancel} focusAfter={askedBy} />}
        />
      )}
      {error && <p role="alert" className={`mb-2 ${words.problem}`}>{error}</p>}
      {drafts.length > 0 && (
        <section aria-label="Drafted zones" className="mb-3 space-y-2">
          <p role="status" className={words.lead}>
            Nothing here is saved until you keep it. Untick what you don’t want: it goes when you keep the rest.
          </p>
          <ul className="space-y-1.5">
            {drafts.map(draft => {
              const adds = draftAdds(zones, draft, ticked);
              return adds && (
                <DraftCard
                  key={draft.label}
                  draft={draft}
                  adds={adds}
                  yours={zones.some(({ id }) => id === draft.id)}
                  ticked={ticked.includes(draft)}
                  nameOf={nameOf}
                  look={look}
                  onToggle={() => state.toggle(draft.label)}
                />
              );
            })}
          </ul>
          <div className={`flex flex-wrap ${words.actions}`}>
            <PanelButton look={look} variant="primary" onClick={done(() => state.keep(zones))} disabled={ticked.length === 0}>
              Keep {ticked.length}
            </PanelButton>
            <PanelButton look={look} variant="ghost" onClick={done(state.discard)}>Discard all</PanelButton>
          </div>
        </section>
      )}
    </>
  );
};
