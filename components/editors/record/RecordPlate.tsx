/**
 * RecordPlate: the picture at the head of a record's page.
 *
 * How to use it: `<RecordPlate kind="person" name={npc.name} />` or `kind="place"`.
 *
 * What it does. There are no pictures yet (the art style is the owner's to settle), so it
 * draws a placeholder and says so in its caption: a person's initial in an oval (the shared
 * `Plate`), or, for a place, a bare headland under a ruled sky. On a wide page it is the framed
 * plate with its caption; on a narrow one it is a band across the top, as at the table.
 *
 * The shared `Plate` has four place drawings (a harbour, a cellar, a lighthouse, a beehive)
 * and which one suits a place is a choice the DM makes and a record does not yet hold. Until a
 * record has a picture field, every place gets the same plain drawing, drawn here; it belongs
 * in `components/common/page/plateDrawings.tsx` beside the others.
 */
import React from 'react';
import { Plate } from '@/components/common/page';
import { crestInitial } from '@/components/common/CampaignCrest';
import type { PlacePlateDrawing } from '@/types/index';
import { readPlacePlateDrawing } from '@/utils/pageAtmosphere';

interface RecordPlateProps {
  kind: 'person' | 'place';
  /** The record's name: a person's initial is taken from it. */
  name: string;
  /** Optional plate drawing facet (`'harbour' | 'cellar' | 'lighthouse' | 'beehive'`). */
  drawing?: PlacePlateDrawing;
  /** Optional real image (e.g. a 1:1 D&D Beyond / Workbench portrait or location plate). */
  image?: { src: string; alt: string } | null;
  /** Optional caption when rendering a real image. */
  caption?: React.ReactNode;
}

const SKY = Array.from({ length: 22 }, (_, i) => `M8 ${12 + i * 10}H380`).join(' ');

/** A bare headland under a ruled sky: a place nobody has drawn yet. */
const PlaceDrawing: React.FC<{ band: boolean }> = ({ band }) => (
  <svg
    viewBox={band ? '0 150 388 130' : '0 0 388 300'}
    preserveAspectRatio={band ? 'xMidYMid slice' : undefined}
    role="img"
    aria-label="Placeholder plate: a bare headland under a ruled sky, drawn in ink lines"
    className={band ? 'block h-[8.125rem] w-full bg-rw-plate' : 'block h-auto w-full bg-rw-plate'}
  >
    <path d={SKY} className="fill-none stroke-rw-ink" strokeWidth="0.7" strokeOpacity="0.45" />
    <path d="M248 84H324 M268 76H304" className="fill-none stroke-rw-ink" strokeWidth="1" strokeOpacity="0.7" />
    <path d="M8 262C70 240 130 232 196 232C262 232 322 242 380 264V292H8Z" className="fill-rw-ink" />
  </svg>
);

export const RecordPlate: React.FC<RecordPlateProps> = ({ kind, name, drawing, image, caption }) => {
  const validPlaceDrawing = readPlacePlateDrawing(drawing);
  if (image) {
    const plateKind = kind === 'person' ? 'portrait' : validPlaceDrawing ?? 'harbour';
    return (
      <>
        <Plate drawing={plateKind} image={image} shape="band" className="@min-[60rem]:hidden" />
        <Plate
          drawing={plateKind}
          image={image}
          caption={caption}
          className="hidden @min-[60rem]:flex"
        />
      </>
    );
  }
  if (validPlaceDrawing) {
    return (
      <>
        <Plate drawing={validPlaceDrawing} shape="band" className="@min-[60rem]:hidden" />
        <Plate
          drawing={validPlaceDrawing}
          caption="Placeholder plate, until there is a picture"
          className="hidden @min-[60rem]:flex"
        />
      </>
    );
  }
  if (kind === 'person') {
    const initial = crestInitial(name || '?');
    return (
      <>
        <Plate drawing="portrait" initial={initial} shape="band" className="@min-[60rem]:hidden" />
        <Plate
          drawing="portrait"
          initial={initial}
          caption="Placeholder portrait: their initial, until there is a picture"
          className="hidden @min-[60rem]:flex"
        />
      </>
    );
  }
  return (
    <>
      <div className="flex-none border-b border-rw-rule @min-[60rem]:hidden">
        <PlaceDrawing band />
      </div>
      <figure className="hidden flex-col gap-2 @min-[60rem]:flex">
        <div className="overflow-hidden rounded-2xl border border-rw-ink/15 bg-rw-plate shadow-[0_16px_38px_-18px_rgba(12,10,8,0.34),0_2px_8px_-2px_rgba(12,10,8,0.12)] ring-1 ring-inset ring-rw-paper/25">
          <PlaceDrawing band={false} />
        </div>
        <figcaption className="text-right text-[0.78125rem] italic text-rw-soft">Placeholder plate, until there is a picture</figcaption>
      </figure>
    </>
  );
};
