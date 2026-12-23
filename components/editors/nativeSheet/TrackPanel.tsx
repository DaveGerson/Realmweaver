import React from 'react';
import { Button } from '@/components/common/Button';
import { FIELDS } from '@/utils/nativeSheet/fields';
import { NumberField } from '../characterSheet/sheetFields';
import { Panel } from '../characterSheet/sheetParts';
import type { SheetDraft } from './NativeSheetEditor';

function Recovery({ sheet, readOnly, onChange }: SheetDraft) {
  const { maxStamina, stamina, recoveryValue, recoveries } = sheet.tracks;
  const next = Math.min(maxStamina, stamina + recoveryValue);
  const spend = () => {
    onChange({ ...sheet, tracks: { ...sheet.tracks, stamina: next, recoveries: recoveries - 1 } });
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-slate-300">Winded at {Math.floor(maxStamina / 2)}</span>
      {!readOnly && (
        <Button type="button" size="sm" variant="secondary" onClick={spend} disabled={recoveries < 1 || next <= stamina}>
          Spend a recovery
        </Button>
      )}
    </div>
  );
}

function Tracker({ sheet, onChange, readOnly, id }: SheetDraft & { id: string }) {
  const fields = FIELDS[sheet.system].tracks;
  const spec = fields[id];
  const { tracks } = sheet;
  const dependent = Object.keys(fields).find(other => fields[other].ceiling === id);
  const min = dependent ? Math.max(spec.min, tracks[dependent]) : spec.min;
  const max = spec.ceiling ? tracks[spec.ceiling] : spec.max;
  const value = tracks[id];
  const label = id === 'heroicResource' && sheet.details.resourceName?.trim() || spec.label;
  const update = (n: number) => onChange({ ...sheet, tracks: { ...tracks, [id]: n } });
  return (
    <div className="flex min-w-0 flex-col justify-end gap-1">
      <span className="break-words text-sm text-slate-300">{label}</span>
      <div className="flex items-center gap-1">
        {!readOnly && <Button type="button" variant="ghost" size="sm" className="min-h-10 min-w-10"
          disabled={value <= min} aria-label={'Decrease ' + label} onClick={() => update(value - 1)}>−</Button>}
        <NumberField aria-label={label} min={min} max={max} value={value} onCommit={update} disabled={readOnly}
          className="min-h-10 w-full min-w-0" />
        {!readOnly && <Button type="button" variant="ghost" size="sm" className="min-h-10 min-w-10"
          disabled={value >= max} aria-label={'Increase ' + label} onClick={() => update(value + 1)}>+</Button>}
      </div>
    </div>
  );
}

const hints = {
  'kids-on-bikes': 'Record tokens earned or spent here. You can also spend a token on your latest check above.',
  'blades-in-the-dark': 'Record stress and trauma as they happen. Add the lasting effects under Character details.',
  'draw-steel': 'Check the values against your class. To reduce a maximum below the current amount, lower the current amount first.',
};

/** Current and maximum values move independently so editing one never refills the other. */
export function TrackPanel(props: SheetDraft) {
  const system = props.sheet.system;
  return (
    <Panel title="Resources" description={!props.readOnly && hints[system]}
      actions={system === 'draw-steel' && <Recovery {...props} />}>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-4">
        {Object.keys(FIELDS[system].tracks).map(id => <Tracker key={id} id={id} {...props} />)}
      </div>
    </Panel>
  );
}
