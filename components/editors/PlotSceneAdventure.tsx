/**
 * Which adventure a plot's new scene goes in. Open it when a scene made from a plot lands in the wrong adventure, or the
 * page asks for one it should know.
 */
import React, { useEffect, useState } from 'react';
import type { Adventure, Campaign } from '../../types/index';
import { inputBaseClasses } from '../common/Textarea';
import { adventuresNamingPlot } from '../../utils/backlinkUtils';

interface PlotSceneAdventureChoice {
  adventures: Adventure[];
  /** `null` until the GM says, when nothing in the campaign answers it. */
  target: Adventure | null;
  choose: (adventureId: string) => void;
}

/**
 * The adventure the GM picked; else the only one there is, or the only one with a scene for this plot. The pick is for
 * this plot alone, and one that no longer exists is no pick.
 */
export function usePlotSceneAdventure(campaign: Campaign, plotId: string): PlotSceneAdventureChoice {
  const [chosenId, setChosenId] = useState<string | null>(null);
  useEffect(() => setChosenId(null), [plotId]);
  const { adventures } = campaign;
  const homes = adventures.length > 1 ? adventuresNamingPlot(campaign, plotId) : adventures;
  const target = adventures.find(a => a.id === chosenId) ?? (homes.length === 1 ? homes[0] : null);
  return { adventures, target, choose: setChosenId };
}

/** Where the scene will go, and a choice when there is one. */
export function PlotSceneAdventure({ choice: { adventures, target, choose }, isBusy }: { choice: PlotSceneAdventureChoice; isBusy: boolean }) {
  if (adventures.length <= 1) {
    return target && (
      <p className="text-xs text-slate-400">
        Adds to <span className="font-medium text-slate-300">{target.title || 'Untitled adventure'}</span>
      </p>
    );
  }
  return (
    <label className="flex max-w-full items-center gap-2 text-xs text-slate-400">
      <span className="flex-shrink-0">Adds to</span>
      <select
        value={target?.id ?? ''}
        onChange={e => choose(e.target.value)}
        disabled={isBusy}
        className={`${inputBaseClasses} min-w-0 max-w-[16rem] truncate px-2 py-1 text-xs`}
      >
        {!target && <option value="">Choose an adventure</option>}
        {adventures.map(a => (
          <option key={a.id} value={a.id}>{a.title || 'Untitled adventure'}</option>
        ))}
      </select>
    </label>
  );
}
