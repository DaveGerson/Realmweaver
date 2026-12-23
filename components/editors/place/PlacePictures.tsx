/**
 * "Pictures and maps.": a place's pictures (`Location.pictures`), each shown whole with what it is, a caption and its
 * pins (`PicturePins.tsx`), for the GM alone. "Add a picture or map" takes one from this device into the shared
 * library; "Change the picture" puts a better one in its place, under the same pins; pressing a picture opens it full
 * size in a new tab.
 *
 * `PlacePictures` is the illustrated page's section, where a picture's line opens to change it and the page's foot puts
 * back one taken away. `ClassicPlacePictures` is the laptop form's, with its boxes always open and its own way back.
 */
import React, { useId } from 'react';
import type { Location, PicturePin, PlacePicture, PlacePlateDrawing } from '@/types/index';
import { Button } from '@/components/common/Button';
import { PictureUpload } from '@/components/common/PictureUpload';
import { inputBaseClasses } from '@/components/common/Textarea';
import { fieldLabelClasses } from '@/components/common/fieldStyles';
import { TextButton } from '@/components/common/page';
import type { SceneLinkRoster } from '@/services/linking/sceneLinks';
import { newId } from '@/utils/newId';
import { PICTURE_KIND_WORDS, PLACE_PICTURE_KINDS, placePictures } from '@/utils/placePictures';
import { useRecordPicture } from '@/components/common/useRecordPicture';
import { RecordLine, composing } from '../record/RecordLine';
import type { Navigate } from '../record/RecordLink';
import { RecordPlate } from '../record/RecordPlate';
import { RecordPutBackScope, usePutBackScope } from '../record/RecordPutBack';
import { SMALL_FIELD } from '../record/recordStyles';
import type { RecordDraft } from '../record/useRecordDraft';
import { useRows } from '../record/useRows';
import { PinnedPicture, usePinnable, type PinEdits } from './PicturePins';

interface PlacePicturesProps {
  draft: RecordDraft<Location>;
  /** An unsaved draft has no record for a picture to belong to. */
  isDraftPreview: boolean;
  /** The campaign's records, which a pin can mark. */
  roster?: SceneLinkRoster;
  onNavigate?: Navigate;
}

const ADD = 'Add a picture or map';
const PRIVATE = 'Only you see these.';

const orNone = <T extends object>(rows: T[]) => (rows.length > 0 ? rows : undefined);
const pinsOf = (row: PlacePicture | undefined): PicturePin[] => (Array.isArray(row?.pins) ? row.pins : []);
const neverBlank = () => false;

function usePlacePictures({ draft, roster, onNavigate }: PlacePicturesProps) {
  const place = draft.form;
  const offerKey = useId();
  const scope = usePutBackScope();
  const saved = Array.isArray(place.pictures) ? place.pictures.filter(Boolean) : [];
  const rows = useRows<PlacePicture>(
    saved,
    (next) => draft.write('pictures', orNone(next)),
    (next) => draft.writeNow({ pictures: orNone(next) }),
    draft.flush,
    place.id,
    ({ url, pins }) => ({ url, pins }),
  );
  const pinnable = usePinnable(place, roster);
  const rowOf = (id: string) => saved.find((row) => row.id === id);
  const pinEdits = (id: string): PinEdits => {
    const change: PinEdits['change'] = (next) => rows.change(id, (row) => ({ pins: orNone(next(pinsOf(row))) }));
    return {
      change,
      remove: (pinId) => {
        const at = pinsOf(rowOf(id)).findIndex((pin) => pin?.id === pinId);
        const was = pinsOf(rowOf(id))[at];
        change((pins) => pins.filter((pin) => pin?.id !== pinId));
        scope?.make({
          key: offerKey,
          label: 'the pin',
          inFoot: true,
          restore: () => change((pins) => (pins.some((pin) => pin?.id === pinId) ? pins : [...pins.slice(0, at), was, ...pins.slice(at)])),
        });
      },
    };
  };
  const swap = (id: string, url: string) => {
    const was = rowOf(id)?.url;
    rows.change(id, { url });
    if (was && was !== url) {
      scope?.make({ key: offerKey, label: 'the old picture', inFoot: true, restore: () => rows.change(id, { url: was }) });
    }
  };
  return {
    pictures: placePictures(place),
    rows,
    /** A caption as it is typed: `pictures` holds it trimmed, which would eat the space between two words. */
    typed: (id: string) => rowOf(id)?.caption ?? '',
    line: (picture: PlacePicture) => rows.line(rowOf(picture.id) ?? picture, neverBlank),
    /** What the picture and its pins need (`PinnedPicture`). */
    pinned: (picture: PlacePicture) => ({
      picture,
      name: nameOf(picture),
      placeId: place.id,
      pinnable,
      typed: pinsOf(rowOf(picture.id)),
      edits: pinEdits(picture.id),
      onSwap: (url: string) => swap(picture.id, url),
      onNavigate,
    }),
    add: (url: string) => rows.addLate({ id: newId(), kind: 'view', url }),
    remove: (id: string) => {
      const restore = rows.remove(id);
      scope?.make({ key: offerKey, label: 'the picture', restore, inFoot: true });
    },
    scope,
  };
}
type PlacePicturesHere = ReturnType<typeof usePlacePictures>;

const nameOf = ({ kind, caption }: PlacePicture) => caption ?? PICTURE_KIND_WORDS[kind];

/** The picture at the head of a place's page: its first view, else its drawing. */
export const PlacePlate: React.FC<{ place: Location; drawing?: PlacePlateDrawing }> = ({ place, drawing }) => {
  const view = placePictures(place).find((picture) => picture.kind === 'view');
  const { url, onError } = useRecordPicture(view?.url);
  const image = view && url ? { src: url, alt: nameOf(view), onError } : undefined;
  return <RecordPlate kind="place" name={place.name} drawing={drawing} image={image} caption={view?.caption} />;
};

/** The boxes that say what a picture is. */
const PictureFields: React.FC<{
  picture: PlacePicture;
  here: PlacePicturesHere;
  look: { label: string; field: string };
  onEnter?: () => void;
}> = ({ picture, here: { rows, typed }, look, onEnter }) => (
  <>
    <label className="flex flex-col gap-1">
      <span className={look.label}>What is it?</span>
      <select
        value={picture.kind}
        className={look.field}
        onChange={(event) => rows.change(picture.id, { kind: event.target.value as PlacePicture['kind'] })}
      >
        {PLACE_PICTURE_KINDS.map((kind) => <option key={kind} value={kind}>{PICTURE_KIND_WORDS[kind]}</option>)}
      </select>
    </label>
    <label className="flex flex-col gap-1">
      <span className={look.label}>Caption</span>
      <input
        type="text"
        value={typed(picture.id)}
        placeholder="The keep from the causeway"
        className={look.field}
        onChange={(event) => rows.change(picture.id, { caption: event.target.value || undefined })}
        onKeyDown={(event) => {
          if (!onEnter || event.key !== 'Enter' || event.ctrlKey || event.metaKey || composing(event)) return;
          event.preventDefault();
          onEnter();
        }}
      />
    </label>
  </>
);

const PAGE_LOOK = { label: 'rw-label', field: SMALL_FIELD };

/** The section on the illustrated page. */
export const PlacePictures: React.FC<PlacePicturesProps> = (props) => {
  const { draft, isDraftPreview } = props;
  const here = usePlacePictures(props);
  const { pictures, rows, line, add, remove, pinned } = here;
  if (isDraftPreview) return null;
  return (
    <section aria-label="Pictures and maps" ref={rows.boxRef} className="flex flex-col gap-4">
      {pictures.length > 0 && (
        <p className="rw-body-lg">
          <span className="rw-lead-in rw-accent">Pictures and maps.</span> <span className="rw-label">{PRIVATE}</span>
        </p>
      )}
      {pictures.map((picture) => (
        <div key={`${draft.form.id}/${picture.id}`} className="flex flex-col gap-3" onBlur={draft.flush}>
          <PinnedPicture look="page" {...pinned(picture)}>
            <RecordLine
              label={`Picture: ${nameOf(picture)}`}
              {...line(picture)}
              field={({ close }) => (
                <div className="flex flex-col gap-2">
                  <PictureFields picture={picture} here={here} look={PAGE_LOOK} onEnter={close} />
                  <div className="flex flex-wrap gap-x-6">
                    <TextButton tone="ink" underline onClick={close}>Done</TextButton>
                    <TextButton aria-label={`Remove the picture: ${nameOf(picture)}`} onClick={() => remove(picture.id)}>
                      Remove it
                    </TextButton>
                  </div>
                </div>
              )}
            >
              <p className="rw-body [overflow-wrap:anywhere]">
                {picture.caption && `${picture.caption} `}
                <span className="italic text-rw-soft">{picture.caption ? `(${PICTURE_KIND_WORDS[picture.kind].toLowerCase()})` : PICTURE_KIND_WORDS[picture.kind]}</span>
              </p>
            </RecordLine>
          </PinnedPicture>
        </div>
      ))}
      <PictureUpload look="page" forPlace addsRow recordId={draft.form.id} label={ADD} onSaved={add} />
    </section>
  );
};

const FORM_LOOK = { label: fieldLabelClasses, field: `${inputBaseClasses} w-full px-3 py-2 text-sm` };

const ClassicPictures: React.FC<PlacePicturesProps> = (props) => {
  const { draft } = props;
  const here = usePlacePictures(props);
  const { pictures, rows, add, remove, pinned, scope } = here;
  const removed = scope?.offer;
  const putBack = () => {
    rows.boxRef.current?.querySelector<HTMLElement>('[data-row-add]')?.focus(); // this button goes with the offer
    scope?.withdraw();
    removed?.restore();
  };
  return (
    <section
      aria-label="Pictures and maps"
      className="space-y-4 rounded-xl border border-white/[0.08] bg-slate-950/40 p-4"
      ref={rows.boxRef}
      onBlur={draft.flush}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-serif text-sm font-semibold text-slate-100">Pictures and maps</h3>
        <p className="text-xs text-slate-400">{PRIVATE}</p>
      </div>
      <ul className="space-y-5">
        {pictures.map((picture) => (
          <li key={`${draft.form.id}/${picture.id}`} className="space-y-3">
            <PinnedPicture look="form" {...pinned(picture)}>
              <div className="grid gap-3 sm:grid-cols-[14rem_1fr_auto] sm:items-end">
                <PictureFields picture={picture} here={here} look={FORM_LOOK} />
                <Button type="button" variant="ghost" size="sm" aria-label={`Remove the picture: ${nameOf(picture)}`} onClick={() => remove(picture.id)}>
                  Remove
                </Button>
              </div>
            </PinnedPicture>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-start gap-2">
        <PictureUpload forPlace addsRow recordId={draft.form.id} label={ADD} onSaved={add} />
        {removed && <Button type="button" variant="ghost" size="sm" onClick={putBack}>Put back {removed.label}</Button>}
      </div>
    </section>
  );
};

/** The section on the laptop form. */
export const ClassicPlacePictures: React.FC<PlacePicturesProps> = (props) =>
  props.isDraftPreview ? null : (
    <RecordPutBackScope resetOn={props.draft.form.id}>
      <ClassicPictures {...props} />
    </RecordPutBackScope>
  );
