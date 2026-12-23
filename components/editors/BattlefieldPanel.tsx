import React, { useId, useState } from 'react';
import type { RecordDraft } from './record/useRecordDraft';
import type { Location, NPC, Zone } from '../../types/index';
import { Button } from '../common/Button';
import { Icons } from '../common/Icons';
import { fieldLabelClasses } from '../common/fieldStyles';
import { inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import { newId } from '@/utils/newId';

/** The comma-separated tag box, as the tags it holds: trimmed, blanks dropped. */
const parseTags = (text: string): string[] => text.split(',').map((tag) => tag.trim()).filter(Boolean);

type Lair = NonNullable<Location['lair']>;

interface BattlefieldPanelProps {
  draft: RecordDraft<Location>;
  npcs: NPC[];
}

interface ZoneRowProps {
  zone: Zone;
  others: Zone[];
  onChange: (zone: Zone) => void;
  onRemove: () => void;
}

const ZoneRow: React.FC<ZoneRowProps> = ({ zone, others, onChange, onRemove }) => {
  // The tag box keeps what was typed ("a, " stays "a, "); the zone keeps the tags it parses to.
  const [tagsText, setTagsText] = useState(zone.tags.join(', '));
  const shownTags = parseTags(tagsText).join('\u0000') === zone.tags.join('\u0000') ? tagsText : zone.tags.join(', ');
  return (
    <div className="space-y-2 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
        <input
          type="text"
          value={zone.label}
          onChange={(e) => onChange({ ...zone, label: e.target.value })}
          aria-label="Zone label"
          placeholder="What the table calls it (the rope bridge)"
          maxLength={80}
          className={`${inputBaseClasses} w-full min-w-0 px-3 py-2 text-sm`}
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
          className={`${inputBaseClasses} w-full min-w-0 px-3 py-2 text-sm`}
        />
        <Button
          variant="icon"
          onClick={onRemove}
          className="text-slate-500 hover:text-red-300"
          aria-label={`Remove zone ${zone.label}`.trim()}
        >
          <Icons.Trash className="w-4 h-4" />
        </Button>
      </div>
      {others.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {others.map((other) => (
            <label key={other.id} className="flex items-center gap-1.5 text-xs text-slate-400">
              <input
                type="checkbox"
                checked={zone.adjacent.includes(other.id)}
                onChange={(e) =>
                  onChange({
                    ...zone,
                    adjacent: e.target.checked
                      ? [...zone.adjacent, other.id]
                      : zone.adjacent.filter((id) => id !== other.id),
                  })
                }
              />
              <span>Next to {other.label || 'an unnamed zone'}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * A place's battlefield: the zones a fight here is fought across and whose lair it is.
 * Zones seed the first "who is where" note, every one unseen until the narration shows it; tags, the lair's owner and
 * its regional effects are GM-only.
 */
export const BattlefieldPanel: React.FC<BattlefieldPanelProps> = ({ draft, npcs }) => {
  const { zones, lair } = draft.form;
  const fieldId = useId();
  const list = zones ?? [];
  const setZones = (next: Zone[]) => draft.write('zones', next.length > 0 ? next : undefined);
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
          <label className={fieldLabelClasses}>Zones</label>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setZones([...list, { id: newId(), label: '', tags: [], adjacent: [], seen: false }])}
          >
            <Icons.Plus className="w-3 h-3 mr-1.5" /> Add zone
          </Button>
        </div>
        <p className="text-xs text-slate-400 mb-2">
          The places a fight here moves across. The DM starts its notes of who stands where from these, and shows a zone to
          the players only when the story does. Tags are for the GM and the DM alone.
        </p>
        <div className="space-y-2">
          {list.map((zone, index) => (
            <ZoneRow
              key={zone.id}
              zone={zone}
              others={list.filter((other) => other.id !== zone.id)}
              onChange={(changed) => setZones(list.map((item, at) => (at === index ? changed : item)))}
              onRemove={() =>
                setZones(
                  list
                    .filter((item) => item.id !== zone.id)
                    .map((item) => ({ ...item, adjacent: item.adjacent.filter((id) => id !== zone.id) })),
                )
              }
            />
          ))}
          {list.length === 0 && <p className="text-sm text-slate-400 italic px-1 py-1">No zones defined for this place.</p>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4">
        <div>
          <label htmlFor={`${fieldId}-lair`} className={`${fieldLabelClasses} mb-1.5`}>Lair of</label>
          <select
            id={`${fieldId}-lair`}
            value={lair?.of ?? ''}
            onChange={(e) => setLair({ of: e.target.value })}
            className={`${inputBaseClasses} w-full min-w-0 px-3 py-2 text-sm`}
          >
            <option value="">-- Nobody's lair --</option>
            {npcs.map((npc) => (
              <option key={npc.id} value={npc.id}>{npc.name}</option>
            ))}
          </select>
          <p className="text-xs text-slate-400 mt-1">
            A creature fighting in its own lair gets its lair's extra legendary action and Legendary Resistance.
          </p>
        </div>
        <div>
          <label htmlFor={`${fieldId}-effects`} className={`${fieldLabelClasses} mb-1.5`}>Regional effects</label>
          <textarea
            id={`${fieldId}-effects`}
            value={lair?.regionalEffects ?? ''}
            onChange={(e) => setLair({ regionalEffects: e.target.value })}
            rows={3}
            maxLength={2000}
            placeholder="What the land around the lair does while its owner lives (GM-only)"
            className={`${textareaBaseClasses} w-full min-w-0 px-3 py-2 text-sm`}
          />
        </div>
      </div>
    </div>
  );
};
