/**
 * "Region maps": a place's region map with what the GM's records say laid over it, for the GM alone.
 *
 * The map wears its pins, with the same numbers they have on the place's page, and a list says all that the map does.
 * Each layer (`utils/mapLayers.ts`) is off until the GM switches it on. A press on a pin or on its line in the list
 * picks both out and says under the map what is there. Nothing is written: a pin is changed on the place's own page.
 */
import React, { useId, useMemo, useState } from 'react';
import type { Campaign, PinTarget } from '@/types/index';
import { Button } from '@/components/common/Button';
import { GmOnlyChip } from '@/components/common/GmOnlyChip';
import { inputBaseClasses } from '@/components/common/Textarea';
import { fieldLabelClasses } from '@/components/common/fieldStyles';
import { useRecordPicture } from '@/components/common/useRecordPicture';
import { PICTURE_BOX, usePinnable } from '@/components/editors/place/PicturePins';
import { joinWords, midSentence } from '@/components/editors/record/recordStyles';
import { layeredMap, MAP_LAYERS, regionMaps, type LayeredMap, type MapLayer, type MapMark, type PlaceFacts, type RegionMap } from '@/utils/mapLayers';
import './PlaceMap.css';

interface PlaceMapProps {
  campaign: Campaign;
  /** Opens what a pin on this place's map marks; nothing for a record that is gone. */
  opens: (target: PinTarget, placeId: string) => (() => void) | undefined;
}

type Shown = ReadonlySet<MapLayer>;

const captionOf = ({ picture, place }: RegionMap) => picture.caption ?? `Region map of ${midSentence(place.name)}`;
const keyOf = ({ picture, place }: RegionMap) => `${place.id}/${picture.id}`;
const listed = (names: string[]) => joinWords(names.map(midSentence));

/** What each layer says of a place, in words. */
const SAID: Record<MapLayer, (facts: PlaceFacts) => string[]> = {
  holders: ({ holder }) => [holder ? `Held by ${midSentence(holder.name)}` : 'No holder written'],
  ways: ({ waysTo, reachedFrom }) => {
    const said = [
      ...(waysTo.length > 0 ? [`Ways to ${listed(waysTo)}`] : []),
      ...(reachedFrom.length > 0 ? [`Reached from ${listed(reachedFrom)}`] : []),
    ];
    return said.length > 0 ? said : ['No ways written'];
  },
  lairs: ({ lairOf }) => (lairOf ? [`Lair of ${midSentence(lairOf)}`] : []),
  visits: ({ visits }) => (visits.length > 0 ? [`The party came here in ${joinWords(visits)}`] : []),
};

/** What the layers that are on say of a mark. */
const saidOf = ({ facts }: MapMark, shown: Shown): string[] =>
  (facts ? MAP_LAYERS.filter(({ id }) => shown.has(id)).flatMap(({ id }) => SAID[id](facts)) : []);

/** One colour for each holder on the map, in the order they come up. More holders than colours share some: the words tell them apart. */
const HOLDER_COLOURS = [
  { ring: 'ring-teal-500', dot: 'bg-teal-500' },
  { ring: 'ring-fuchsia-500', dot: 'bg-fuchsia-500' },
  { ring: 'ring-orange-500', dot: 'bg-orange-500' },
  { ring: 'ring-emerald-400', dot: 'bg-emerald-400' },
  { ring: 'ring-rose-500', dot: 'bg-rose-500' },
  { ring: 'ring-violet-400', dot: 'bg-violet-400' },
];
type HolderColour = (typeof HOLDER_COLOURS)[number];

function holderColours(marks: MapMark[]): (mark: MapMark) => HolderColour | undefined {
  const holders = [...new Set(marks.flatMap(({ facts }) => facts?.holder?.id ?? []))];
  return ({ facts }) => (facts?.holder ? HOLDER_COLOURS[holders.indexOf(facts.holder.id) % HOLDER_COLOURS.length] : undefined);
}

const WAY = 'stroke-slate-950 stroke-[2.5px]';
const PATH = 'stroke-sky-700 stroke-[4px] [stroke-dasharray:10_9]';

/** A line between two marks, on a light edge so it reads on a dark map too. */
const Line: React.FC<{ from: MapMark; to: MapMark; look: string }> = ({ from, to, look }) => {
  const ends = { x1: from.pin.x, y1: from.pin.y, x2: to.pin.x, y2: to.pin.y, vectorEffect: 'non-scaling-stroke', strokeLinecap: 'round' } as const;
  return <><line {...ends} className="stroke-amber-50/80 stroke-[6px]" /><line {...ends} className={look} /></>;
};

/** The ways, and the party's road from place to place. The list says the same in words. */
const Lines: React.FC<{ map: LayeredMap; shown: Shown }> = ({ map: { ways, path }, shown }) => (
  <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="pointer-events-none absolute inset-0 size-full overflow-visible">
    {shown.has('ways') && <g data-layer="ways">{ways.map(([from, to]) => <Line key={`${from.number}-${to.number}`} from={from} to={to} look={WAY} />)}</g>}
    {shown.has('visits') && <g data-layer="visits">{path.slice(1).map((to, at) => <Line key={at} from={path[at]} to={to} look={PATH} />)}</g>}
  </svg>
);

/** The number on the map and in the list, so one finds the other. */
const Mark: React.FC<{ number: number; chosen: boolean }> = ({ number, chosen }) => (
  <span aria-hidden="true" data-chosen={chosen || undefined} className="place-map-mark">{number}</span>
);

/** A numbered mark with what the layers put round it: its holder's colour, "!" at a lair, a tick where the party has been. */
const LayeredMark: React.FC<{ mark: MapMark; shown: Shown; colour?: HolderColour; chosen: boolean }> = ({ mark, shown, colour, chosen }) => (
  <span className={`relative rounded-full ${shown.has('holders') && colour ? `ring-4 ${colour.ring}` : ''}`}>
    <Mark number={mark.number} chosen={chosen} />
    {shown.has('lairs') && mark.facts?.lairOf && <span aria-hidden="true" data-layer="lairs" className="place-map-badge">!</span>}
    {shown.has('visits') && mark.facts?.visits.length ? <span aria-hidden="true" data-layer="visits" className="place-map-badge">✓</span> : null}
  </span>
);

interface MarksProps {
  map: LayeredMap;
  shown: Shown;
  colourOf: (mark: MapMark) => HolderColour | undefined;
  chosen: string | null;
  onChoose: (id: string) => void;
}

/** The map: whole, with its marks as buttons. Where there is room each mark also says its name. */
const MapPicture: React.FC<MarksProps & { url: string; onError: () => void; name: string }> = ({ url, onError, name, map, shown, colourOf, chosen, onChoose }) => (
  <div className="overflow-hidden rounded-xl border border-white/10 bg-slate-950 p-4">
    <div className={PICTURE_BOX}>
      <img src={url} alt={name} onError={onError} className="block h-auto max-h-[70vh] max-w-full" />
      <Lines map={map} shown={shown} />
      {map.marks.map((mark) => (
        <button
          key={mark.pin.id}
          type="button"
          aria-label={`Pin ${mark.number}: ${[mark.name, ...saidOf(mark, shown)].join('. ')}`}
          aria-pressed={chosen === mark.pin.id}
          style={{ left: `${mark.pin.x}%`, top: `${mark.pin.y}%` }}
          className={`absolute grid size-8 -translate-1/2 place-items-center rounded-full pointer-coarse:size-11 focus-visible:outline-2 focus-visible:outline-amber-300 ${chosen === mark.pin.id ? 'z-10' : ''}`}
          onClick={() => onChoose(mark.pin.id)}
        >
          <LayeredMark mark={mark} shown={shown} colour={colourOf(mark)} chosen={chosen === mark.pin.id} />
          <span className="absolute top-full left-1/2 hidden max-w-36 -translate-x-1/2 truncate rounded-md bg-slate-950/90 px-1.5 py-0.5 text-xs text-slate-100 @min-[46rem]:block">
            {mark.name}
          </span>
        </button>
      ))}
    </div>
  </div>
);

/** The same marks as lines, so nobody has to see the map. */
const MarkList: React.FC<MarksProps> = ({ map, shown, colourOf, chosen, onChoose }) => (
  <ul className="space-y-1">
    {map.marks.map((mark) => {
      const said = saidOf(mark, shown);
      const colour = shown.has('holders') ? colourOf(mark) : undefined;
      return (
        <li key={mark.pin.id}>
          <button
            type="button"
            aria-pressed={chosen === mark.pin.id}
            className={`flex min-h-11 w-full items-start gap-2.5 rounded-lg p-2 text-left focus-visible:outline-2 focus-visible:outline-amber-300 ${chosen === mark.pin.id ? 'bg-slate-800' : 'hover:bg-slate-800/60'}`}
            onClick={() => onChoose(mark.pin.id)}
          >
            <Mark number={mark.number} chosen={chosen === mark.pin.id} />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className="block text-sm font-medium text-slate-100">{mark.name}</span>
              {said.length > 0 && (
                <span className="block text-[13px] text-slate-400">
                  {colour && <span aria-hidden="true" className={`mr-1.5 inline-block size-2.5 rounded-full ${colour.dot}`} />}
                  {said.join('. ')}
                </span>
              )}
            </span>
          </button>
        </li>
      );
    })}
  </ul>
);

const LayerSwitches: React.FC<{ shown: Shown; onFlip: (layer: MapLayer) => void }> = ({ shown, onFlip }) => (
  <fieldset>
    <legend className="pb-1 font-serif text-base font-semibold text-slate-100">Show on the map</legend>
    {MAP_LAYERS.map(({ id, label }) => (
      <label key={id} className="flex min-h-11 cursor-pointer items-center gap-3 border-t border-white/[0.07] text-sm text-slate-200">
        <input type="checkbox" checked={shown.has(id)} onChange={() => onFlip(id)} className="size-5 accent-amber-400" />
        {label}
      </label>
    ))}
  </fieldset>
);

interface OneMapProps extends PlaceMapProps {
  region: RegionMap;
  shown: Shown;
  onFlip: (layer: MapLayer) => void;
}

const OneMap: React.FC<OneMapProps> = ({ region, campaign, opens, shown, onFlip }) => {
  const { place, picture } = region;
  const { url, missing, onError } = useRecordPicture(picture.url);
  const pinnable = usePinnable(place, campaign);
  const [chosen, setChosen] = useState<string | null>(null);
  const map = useMemo(
    () => layeredMap(picture, campaign, ({ type, id }) => pinnable.find((record) => record.type === type && record.id === id)?.name),
    [picture, campaign, pinnable],
  );
  const listId = useId();
  const marks = { map, shown, colourOf: holderColours(map.marks), chosen, onChoose: setChosen };
  const at = map.marks.find(({ pin }) => pin.id === chosen);
  const open = at?.pin.target && opens(at.pin.target, place.id);
  const editPins = opens({ type: 'location', id: place.id }, place.id);
  const name = captionOf(region);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="min-w-0 font-serif text-xl font-semibold text-slate-100 [overflow-wrap:anywhere]">{name}</h2>
        <GmOnlyChip />
        {editPins && <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={editPins}>Edit pins on its page</Button>}
      </div>
      <div className="grid items-start gap-5 @min-[60rem]:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-2">
          {url
            ? <MapPicture {...marks} url={url} onError={onError} name={name} />
            : <p role="status" className="text-sm text-amber-200">{missing ? "This picture is missing or can't be read. Change it on the place's page. Its pins are listed here." : 'Opening the map…'}</p>}
          <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-300">
            <p role="status" className="min-w-0 [overflow-wrap:anywhere]">{at && `${[at.name, ...saidOf(at, shown)].join('. ')}.`}</p>
            {at && open && <Button type="button" variant="secondary" size="sm" onClick={open}>Open {midSentence(at.name)}</Button>}
          </div>
          <p className="text-[13px] text-slate-400">
            Every layer is read from your records. Change who holds a place on its page and this map follows.
          </p>
        </div>
        <div className="min-w-0 space-y-5">
          <LayerSwitches shown={shown} onFlip={onFlip} />
          <section aria-labelledby={listId}>
            <h3 id={listId} className="pb-1 font-serif text-base font-semibold text-slate-100">The same, as a list</h3>
            {map.marks.length > 0 ? <MarkList {...marks} /> : <p className="text-sm text-slate-400">No pins on this map yet.</p>}
          </section>
        </div>
      </div>
    </div>
  );
};

/** The "Region maps" view: which map, and what is laid over it. */
export const PlaceMap: React.FC<PlaceMapProps> = (props) => {
  const { locations } = props.campaign;
  const maps = useMemo(() => regionMaps(locations), [locations]);
  const [asked, setAsked] = useState('');
  const [shown, setShown] = useState<Shown>(new Set());
  const region = maps.find((map) => keyOf(map) === asked) ?? maps[0];
  const flip = (layer: MapLayer) => setShown((on) => new Set(on.has(layer) ? [...on].filter((other) => other !== layer) : [...on, layer]));
  return (
    <section aria-label="Region maps" className="@container min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-slate-200 sm:p-6">
      {!region && <p className="text-sm">No place has a region map yet. Add one on a place's page, under “Pictures and maps”, and pin its towns and lairs.</p>}
      {maps.length > 1 && (
        <label className="flex max-w-md flex-col gap-1">
          <span className={fieldLabelClasses}>Which map?</span>
          <select value={keyOf(region)} className={`${inputBaseClasses} w-full px-3 py-2 text-sm`} onChange={(event) => setAsked(event.target.value)}>
            {maps.map((map) => <option key={keyOf(map)} value={keyOf(map)}>{captionOf(map)}</option>)}
          </select>
        </label>
      )}
      {region && <OneMap key={keyOf(region)} {...props} region={region} shown={shown} onFlip={flip} />}
    </section>
  );
};
