import React, { useEffect, useRef, useState } from 'react';
import type { StatBlock5e } from '../../../types/StatBlock5e';
import { Button } from '../../common/Button';
import { dropEmptyLegendary } from './featureLists';
import { NumberField } from './NumberField';
import { FeatureListGroup } from './StatBlockFeaturesEditor';

const COUNTS = [
  ['uses', 'Legendary action uses'],
  ['usesInLair', 'Uses in lair'],
  ['resistance', 'Legendary resistance'],
  ['resistanceInLair', 'Resistance in lair'],
] as const;
type LegendaryCount = (typeof COUNTS)[number][0];

/** An edit of one legendary count; a blank count is one the block does not state. */
function countEdit(key: LegendaryCount, value: number | undefined): (next: StatBlock5e) => void {
  return next => {
    const legendary = { ...next.legendary, actions: next.legendary?.actions ?? [] };
    if (value === undefined) delete legendary[key];
    else legendary[key] = value;
    next.legendary = legendary;
    dropEmptyLegendary(next);
  };
}

interface LegendarySectionProps {
  block: StatBlock5e;
  prefix: string;
  change: (field: string, edit: (next: StatBlock5e) => void) => void;
  disabled: boolean;
}

/**
 * The legendary part, the 2024 way: the counts the block states (blank when it states none) and its actions. A
 * creature without one shows a single quiet button, and nothing is stored until something is written.
 */
export const LegendarySection: React.FC<LegendarySectionProps> = ({ block, prefix, change, disabled }) => {
  // Once shown it stays, so clearing the last box never takes the section from under the GM's hands.
  const [open, setOpen] = useState(false);
  if (block.legendary && !open) setOpen(true);
  const section = useRef<HTMLDivElement>(null);
  const focusNext = useRef(false);
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    section.current?.querySelector('input')?.focus();
  }, [open]);
  if (!open) {
    if (disabled) return null;
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => { focusNext.current = true; setOpen(true); }}>
        Add legendary actions or resistance
      </Button>
    );
  }
  return (
    <div ref={section} className="space-y-3 border-t border-white/[0.06] pt-3">
      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-amber-200/90">Legendary</h4>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {COUNTS.map(([key, label]) => (
          <NumberField
            key={key}
            id={`${prefix}-${key}`}
            label={label}
            value={block.legendary?.[key]}
            low={0}
            high={10}
            optional
            onValue={value => change(`legendary.${key}`, countEdit(key, value))}
          />
        ))}
      </div>
      <FeatureListGroup
        sectionKey="legendary.actions"
        label="Legendary actions"
        addLabel="Add legendary action"
        block={block}
        onPatch={change}
        disabled={disabled}
      />
    </div>
  );
};
