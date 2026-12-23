import React from 'react';
import { twMerge } from 'tailwind-merge';
import {
  BeehiveDrawing,
  CellarDrawing,
  HarbourDrawing,
  LighthouseDrawing,
  PortraitDrawing,
  type PlateDrawing,
} from './plateDrawings';

interface PlateProps {
  /** The drawn placeholder that holds the space while there is no picture. */
  drawing: PlateDrawing;
  /** For the `portrait` drawing: the person's initial. */
  initial?: string;
  /** What the drawing shows, spoken. Each drawing has its own words; pass this to change them. */
  label?: string;
  /** A real picture, shown in place of the drawing. Same-origin or a `data:` address (the page's CSP). */
  image?: { src: string; alt: string; onError?: () => void };
  /** The italic line under the frame. */
  caption?: React.ReactNode;
  /** `band`: a strip across a narrow page, with no frame and no caption. */
  shape?: 'plate' | 'band';
  className?: string;
}

/** Each place drawing: what draws it, what it says, and the shape a real picture takes in its frame. */
const PLACES = {
  harbour: {
    Drawing: HarbourDrawing,
    label: 'Placeholder plate: a harbour wall with lit lamps under a moon, drawn in ink lines',
    shape: 'aspect-[408/260]',
  },
  cellar: {
    Drawing: CellarDrawing,
    label: 'Placeholder plate: barrels under a stone arch, with one candle, drawn in ink lines',
    shape: 'aspect-[408/260]',
  },
  lighthouse: {
    Drawing: LighthouseDrawing,
    label: 'Placeholder plate: a lighthouse on a headland, drawn in ink lines',
    shape: 'aspect-[388/300]',
  },
  beehive: {
    Drawing: BeehiveDrawing,
    label: 'Placeholder plate: a straw beehive on a bench, drawn in ink lines',
    shape: 'aspect-[388/250]',
  },
} as const;

const PORTRAIT_IMAGE_SHAPE = 'aspect-square';

const PlatePicture: React.FC<{
  drawing: PlateProps['drawing'];
  initial: string;
  label?: string;
  image?: PlateProps['image'];
  band: boolean;
}> = ({ drawing, initial, label, image, band }) => {
  if (image) {
    const isPortrait = drawing === 'portrait';
    const frame = isPortrait ? PORTRAIT_IMAGE_SHAPE : PLACES[drawing].shape;
    return (
      <img
        src={image.src}
        alt={image.alt}
        onError={image.onError}
        className={twMerge(
          'block w-full bg-rw-plate object-cover',
          isPortrait && 'object-[50%_20%]',
          band ? 'h-[8.125rem]' : frame,
        )}
      />
    );
  }
  if (drawing === 'portrait') {
    return (
      <PortraitDrawing
        label={label ?? `Placeholder portrait: the letter ${initial} in an oval frame`}
        initial={initial}
        band={band}
      />
    );
  }
  const { Drawing, label: ownLabel } = PLACES[drawing];
  return <Drawing label={label ?? ownLabel} band={band} />;
};

/**
 * The picture frame: a thin ink frame around a picture of the place or the person, with an
 * italic caption. With no picture it shows a drawn placeholder, and the page still works.
 */
export const Plate: React.FC<PlateProps> = ({ drawing, initial = '?', label, image, caption, shape = 'plate', className }) => {
  const band = shape === 'band';
  const picture = <PlatePicture drawing={drawing} initial={initial} label={label} image={image} band={band} />;
  if (band) {
    return <div className={twMerge('flex-none border-b border-rw-rule', className)}>{picture}</div>;
  }
  return (
    <figure className={twMerge('flex flex-col gap-2', className)}>
      <div className="overflow-hidden rounded-2xl border border-rw-ink/15 bg-rw-plate ring-1 ring-inset ring-rw-paper/25">
        {picture}
      </div>
      {caption && <figcaption className="text-right text-[0.78125rem] italic text-rw-soft">{caption}</figcaption>}
    </figure>
  );
};
