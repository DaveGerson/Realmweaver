import React, { useEffect, useId, useRef, useState } from 'react';
import { DraftZonesButton, ZoneDrafts } from './place/ZoneDrafts';
import type { ZoneDraftsState } from './place/useZoneDrafts';
import type { RecordDraft } from './record/useRecordDraft';
import type { Location, NPC, Zone } from '../../types/index';
import { Button } from '../common/Button';
import { Icons } from '../common/Icons';
import { PanelButton, type PanelLook } from '../common/PanelButton';
import { fieldLabelClasses } from '../common/fieldStyles';
import { inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import { SMALL_AREA, SMALL_FIELD } from './record/recordStyles';
import { useAskedZone } from '@/hooks/useAskedZone';
import { newId } from '@/utils/newId';
import { listOf } from '@/utils/stageEvents';
import { withoutPinsTo } from '@/utils/pins';
import { placeZones, wayWordsTyped, withWay, withoutWay, withoutZone, withWayWords, type PlaceZone } from '@/utils/placeZones';

/** The comma-separated tag box, as the tags it holds: trimmed, blanks dropped. */
const parseTags = (text: string): string[] => text.split(',').map((tag) => tag.trim()).filter(Boolean);

type Lair = NonNullable<Location['lair']>;

/** What a fight's own list of zones holds (`rw.positions/1`): the rest stays with the place. */
const FIGHT_ZONES = 12;
const FIGHT_TAGS = 8;

/** The panel on the laptop's form, and on the paper of the page a phone or tablet shows (static map). */
const LOOKS = {
  form: {
    heading: fieldLabelClasses,
    label: `${fieldLabelClasses} mb-1.5`,
    hint: 'text-xs text-slate-400',
    none: 'text-sm text-slate-400 italic px-1 py-1',
    theirs: 'text-xs text-slate-300',
    way: 'text-xs text-slate-400',
    tick: undefined,
    field: `${inputBaseClasses} w-full min-w-0 px-3 py-2 text-sm`,
    area: `${textareaBaseClasses} w-full min-w-0 px-3 py-2 text-sm`,
    row: 'border-white/[0.07] bg-white/[0.025] focus:ring-2 focus:ring-amber-400/70',
  },
  page: {
    heading: 'rw-body font-semibold',
    label: 'rw-label block',
    hint: 'rw-label',
    none: 'rw-label',
    theirs: 'rw-label text-rw-ink',
    way: 'rw-label',
    tick: 'size-5 shrink-0 accent-rw-rubric',
    field: SMALL_FIELD,
    area: SMALL_AREA,
    row: 'border-rw-rule focus:ring-2 focus:ring-rw-rubric',
  },
};

interface BattlefieldPanelProps {
  draft: RecordDraft<Location>;
  npcs: NPC[];
  /** Held by the page, so the drafts outlast a closed battlefield. */
  zoneDrafts: ZoneDraftsState;
  look?: PanelLook;
}

interface ZoneRowProps {
  zone: Zone;
  /** All the place's zones, this one too, as they are read elsewhere. */
  read: PlaceZone[];
  /** Say how the boxes below work: once per place, under its first zone. */
  hint: boolean;
  /** Set when a GM came here for this zone: it is brought into view and takes the focus. */
  asked: object | null;
  look: PanelLook;
  onChange: (zone: Zone) => void;
  onLink: (otherId: string, on: boolean) => void;
  onRemove: () => void;
}

/**
 * The place's zones as the DM and the search read them, a repeated name numbered. Only here does one with no name yet
 * have one, so that it can be ticked before it is named.
 */
const readZones = (zones: Zone[]): PlaceZone[] => placeZones({
  zones: zones.map(zone => (zone.label.trim() ? zone : { ...zone, label: 'an unnamed zone' })),
});

/** The zones it leads to. A tick whose zone does not lead back says so. */
const ZoneNeighbours: React.FC<Pick<ZoneRowProps, 'zone' | 'read' | 'look' | 'onLink'>> = ({ zone, read, look, onLink }) => {
  const ways = read.find(({ id }) => id === zone.id)?.leadsTo ?? [];
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {read.filter(({ id }) => id !== zone.id).map(other => {
        const way = ways.find(({ to }) => to === other.id);
        return (
          <label key={other.id} className={`flex items-center gap-1.5 pointer-coarse:min-h-11 ${LOOKS[look].way}`}>
            <input type="checkbox" className={LOOKS[look].tick} checked={!!way} onChange={event => onLink(other.id, event.target.checked)} />
            <span>
              Next to {other.label}
              {way && !way.back && ' (one way)'}
            </span>
          </label>
        );
      })}
    </div>
  );
};

/** What the GM wrote of a way at its other end, read here and changed there. */
const FromThere: React.FC<{ name: string; words: string; look: PanelLook }> = ({ name, words, look }) => (
  <p className={`break-words sm:pl-[10.75rem] ${LOOKS[look].theirs}`}>From {name}: {words}</p>
);

/** How far each zone it leads to is, a box for each, with what was written at a way's other end where this one is blank. */
const ZoneDistances: React.FC<Pick<ZoneRowProps, 'zone' | 'read' | 'look' | 'onChange'>> = ({ zone, read, look, onChange }) => {
  const own = read.find(({ id }) => id === zone.id);
  const nameOf = (id: string) => read.find(other => other.id === id)?.label ?? '';
  const drops = own?.reachedFrom.filter(({ words }) => words) ?? [];
  if (!own?.leadsTo.length && drops.length === 0) return null;
  return (
    <div className="space-y-1.5">
      {own?.leadsTo.map(({ to, words, theirs }) => (
        <div key={to} className="space-y-1">
          <label className={`flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3 ${LOOKS[look].way}`}>
            <span className="min-w-0 break-words sm:w-40 sm:shrink-0">To {nameOf(to)}</span>
            <input
              type="text"
              value={wayWordsTyped(zone, to)}
              onChange={event => onChange(withWayWords(zone, to, event.target.value))}
              placeholder="How far, and what it takes (40 ft, a running jump)"
              maxLength={120}
              className={LOOKS[look].field}
            />
          </label>
          {!words && theirs && <FromThere name={nameOf(to)} words={theirs} look={look} />}
        </div>
      ))}
      {drops.map(({ from, words }) => <FromThere key={from} name={`${nameOf(from)} (one way)`} words={words} look={look} />)}
    </div>
  );
};

/** Joining makes two zones lead to each other. Parting takes only this side away: that is how a drop is written. */
function linkZones(zones: Zone[], zoneId: string, otherId: string, on: boolean): Zone[] {
  return zones.map(zone => {
    if (zone.id === zoneId) return on ? withWay(zone, otherId) : withoutWay(zone, otherId);
    return on && zone.id === otherId ? withWay(zone, zoneId) : zone;
  });
}

/** A zone from an import or an AI's edit may have no list of tags or ways. */
const withLists = (zone: Zone): Zone => ({ ...zone, tags: [...listOf(zone.tags)], adjacent: [...listOf(zone.adjacent)] });

/** The zone with the GM's words for its ground, and no key for none. */
function withGround({ ground: _before, ...zone }: Zone, ground: string): Zone {
  return ground.trim() ? { ...zone, ground } : zone;
}

/** Takes a zone away: a bin on the form, the word on the page. */
const RemoveZone: React.FC<{ look: PanelLook; onClick: () => void; 'aria-label': string }> = ({ look, ...button }) => (look === 'page'
  ? <PanelButton look={look} variant="ghost" {...button}>Remove</PanelButton>
  : <Button variant="icon" className="text-slate-500 hover:text-red-300" {...button}><Icons.Trash className="w-4 h-4" /></Button>);

const ZoneRow: React.FC<ZoneRowProps> = ({ zone, read, hint, asked, look, onChange, onLink, onRemove }) => {
  const words = LOOKS[look];
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asked) row.current?.focus();
  }, [asked]);
  // The tag box keeps what was typed ("a, " stays "a, "); the zone keeps the tags it parses to.
  const [tagsText, setTagsText] = useState(zone.tags.join(', '));
  const shownTags = parseTags(tagsText).join('\u0000') === zone.tags.join('\u0000') ? tagsText : zone.tags.join(', ');
  const name = zone.label.trim() && (read.find(({ id }) => id === zone.id)?.label ?? zone.label);
  return (
    <div
      ref={row}
      role="group"
      aria-label={name || 'Unnamed zone'}
      tabIndex={-1}
      className={`space-y-2 rounded-xl border p-3 focus:outline-hidden ${words.row}`}
    >
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
        <input
          type="text"
          value={zone.label}
          onChange={(e) => onChange({ ...zone, label: e.target.value })}
          aria-label="Zone label"
          placeholder="What the table calls it (the rope bridge)"
          maxLength={80}
          className={words.field}
        />
        <input
          type="text"
          value={shownTags}
          onChange={(e) => {
            setTagsText(e.target.value);
            onChange({ ...zone, tags: parseTags(e.target.value) });
          }}
          aria-label="Zone tags"
          placeholder="GM-only tags (chokepoint, high-cover)"
          className={words.field}
        />
        <RemoveZone look={look} onClick={onRemove} aria-label={`Remove zone ${name}`.trim()} />
      </div>
      <textarea
        value={zone.ground ?? ''}
        onChange={(e) => onChange(withGround(zone, e.target.value))}
        aria-label="Height, footing and cover"
        placeholder="Height, footing and cover (up 15 ft, slick, half cover behind the crates)"
        rows={2}
        maxLength={200}
        className={`block ${words.area}`}
      />
      {zone.tags.length > FIGHT_TAGS && (
        <p className={words.hint}>A fight here keeps the first {FIGHT_TAGS} tags.</p>
      )}
      {read.length > 1 && <ZoneNeighbours zone={zone} read={read} look={look} onLink={onLink} />}
      {hint && read.length > 1 && (
        <p className={words.hint}>
          Ticking joins both. Untick one side for a drop or a door that only opens one way.
        </p>
      )}
      <ZoneDistances zone={zone} read={read} look={look} onChange={onChange} />
    </div>
  );
};

/**
 * A place's battlefield: the zones a fight here is fought across and whose lair it is.
 * Zones seed the first "who is where" note, every one unseen until the narration shows it; tags, the words for the
 * ground and the ways, the lair's owner and its regional effects are GM-only.
 */
export const BattlefieldPanel: React.FC<BattlefieldPanelProps> = ({ draft, npcs, zoneDrafts, look = 'form' }) => {
  const words = LOOKS[look];
  const { zones, lair } = draft.form;
  const asked = useAskedZone(draft.form.id);
  const fieldId = useId();
  const draftButton = useRef<HTMLButtonElement>(null);
  const list = listOf(zones).map(withLists);
  const read = readZones(list);
  const setZones = (next: Zone[]) => draft.write('zones', next.length > 0 ? next : undefined);
  const removeZone = (id: string) => {
    setZones(withoutZone(list, id));
    const { pictures } = draft.form;
    const left = Array.isArray(pictures) ? withoutPinsTo(pictures, id, 'zone') : pictures;
    if (left !== pictures) draft.write('pictures', left && [...left]);
  };
  // A way taken away by mistake takes its words with it. They come back when the two zones are joined again, from
  // either side.
  const parted = useRef(new Map<string, string>());
  const rejoined = (zone: Zone, to: string): Zone => {
    const way = `${zone.id} ${to}`;
    const words = parted.current.get(way);
    parted.current.delete(way);
    return words && !wayWordsTyped(zone, to) ? withWayWords(zone, to, words) : zone;
  };
  const setLink = (zone: Zone, to: string, on: boolean) => {
    const words = wayWordsTyped(zone, to);
    if (!on && words) parted.current.set(`${zone.id} ${to}`, words);
    const ends = new Map([[zone.id, to], [to, zone.id]]);
    const next = linkZones(list, zone.id, to, on);
    setZones(on ? next.map(item => (ends.has(item.id) ? rejoined(item, ends.get(item.id)!) : item)) : next);
  };
  const setLair = (changes: Partial<Lair>) => {
    const next: Lair = { ...lair, ...changes };
    if (!next.of) delete next.of;
    if (!next.regionalEffects) delete next.regionalEffects;
    draft.write('lair', next.of || next.regionalEffects ? next : undefined);
  };
  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
          <label className={words.heading}>Zones</label>
          <div className={`flex flex-wrap items-center ${look === 'page' ? 'gap-x-6 gap-y-2' : 'gap-2'}`}>
            <DraftZonesButton ref={draftButton} state={zoneDrafts} look={look} />
            <PanelButton
              look={look}
              variant="ghost"
              onClick={() => setZones([...list, { id: newId(), label: '', tags: [], adjacent: [], seen: false }])}
            >
              {look === 'form' && <Icons.Plus className="w-3 h-3 mr-1.5" />} Add zone
            </PanelButton>
          </div>
        </div>
        <p className={`mb-2 ${words.hint}`}>
          The places a fight here moves across. A fight started here brings them into the
          Combat Tracker. Only you see them.
        </p>
        <ZoneDrafts state={zoneDrafts} zones={list} read={read} askedBy={draftButton} look={look} />
        <div className="space-y-2">
          {list.map((zone, index) => (
            <ZoneRow
              key={zone.id}
              zone={zone}
              read={read}
              hint={index === 0}
              asked={asked?.zoneId === zone.id ? asked : null}
              look={look}
              onChange={(changed) => setZones(list.map((item, at) => (at === index ? changed : item)))}
              onLink={(otherId, on) => setLink(zone, otherId, on)}
              onRemove={() => removeZone(zone.id)}
            />
          ))}
          {list.length > FIGHT_ZONES && (
            <p className={words.hint}>A fight here keeps the first {FIGHT_ZONES} zones.</p>
          )}
          {list.length === 0 && <p className={words.none}>No zones defined for this place.</p>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4">
        <div>
          <label htmlFor={`${fieldId}-lair`} className={words.label}>Lair of</label>
          <select
            id={`${fieldId}-lair`}
            value={lair?.of ?? ''}
            onChange={(e) => setLair({ of: e.target.value })}
            className={words.field}
          >
            <option value="">-- Nobody's lair --</option>
            {npcs.map((npc) => (
              <option key={npc.id} value={npc.id}>{npc.name}</option>
            ))}
          </select>
          <p className={`mt-1 ${words.hint}`}>
            A creature fighting in its own lair gets its lair's extra legendary action and Legendary Resistance.
          </p>
        </div>
        <div>
          <label htmlFor={`${fieldId}-effects`} className={words.label}>Regional effects</label>
          <textarea
            id={`${fieldId}-effects`}
            value={lair?.regionalEffects ?? ''}
            onChange={(e) => setLair({ regionalEffects: e.target.value })}
            rows={3}
            maxLength={2000}
            placeholder="What the land around the lair does while its owner lives (GM-only)"
            className={words.area}
          />
        </div>
      </div>
    </div>
  );
};
