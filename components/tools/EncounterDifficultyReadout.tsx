/**
 * How hard a fight looks, as information for the GM: the Combat Tracker's panel, and one quiet line where a fight is
 * planned. Both rate the same rows the same way (`utils/encounterDifficulty.ts`).
 */
import React from 'react';
import { twMerge } from 'tailwind-merge';
import type { Combatant } from '../../types/index';
import {
  calculateEncounterDifficulty,
  formatChallengeRating,
  parseChallengeRating,
  type EncounterRating,
} from '../../utils/encounterDifficulty';
import { sideName, smallFieldClass } from './combat/rowStyles';

/**
 * Derives calculator inputs from the combatant list. PCs supply party levels
 * (falling back to `fallbackLevel` when a PC has no level); with no PCs in the
 * fight, a party of `fallbackPartySize` at `fallbackLevel` is assumed.
 * Foes are the non-PC combatants the GM has not marked as on the party's side
 * (`ally`); the foes with a recognised CR are `counted`. The ones on the
 * party's side (`allies`) count on neither side.
 */
export const deriveDifficultyInputs = (combatants: Combatant[], fallbackLevel: number, fallbackPartySize: number) => {
  const pcs = combatants.filter(c => c.type === 'pc');
  const hasPcs = pcs.length > 0;
  const partyLevels = hasPcs
    ? pcs.map(c => (typeof c.level === 'number' && c.level > 0 ? c.level : fallbackLevel))
    : Array.from({ length: Math.max(0, fallbackPartySize) }, () => fallbackLevel);
  const foes = combatants.filter(c => c.type !== 'pc' && c.ally !== true);
  const allies = combatants.filter(c => c.type !== 'pc' && c.ally === true);
  const counted = foes.filter(c => c.cr !== undefined && parseChallengeRating(c.cr) !== null);
  const monsterCRs = counted.map(c => c.cr as string);
  const uncounted = foes.filter(c => !counted.includes(c));
  const needsFallbackLevel = !hasPcs || pcs.some(c => !(typeof c.level === 'number' && c.level > 0));
  return { partyLevels, monsterCRs, hasPcs, needsFallbackLevel, hasFoes: foes.length > 0, counted, uncounted, allies };
};

/** "Sentry (CR 1/2)" for a counted foe. */
const countedLabel = (c: Combatant): string => {
  const cr = parseChallengeRating(c.cr);
  return cr === null ? sideName(c) : `${sideName(c)} (CR ${formatChallengeRating(cr)})`;
};

/** The foes the estimate leaves out, so a rating never reads as if it covered them. */
const Uncounted = ({ foes, className }: { foes: Combatant[]; className?: string }) => (foes.length === 0 ? null : (
  <span className={className} data-testid="encounter-difficulty-uncounted">
    Not counted, no CR: {foes.map(sideName).join(', ')}
  </span>
));

const RATING_CLASSES: Record<EncounterRating, string> = {
  none: 'text-slate-400',
  low: 'text-green-300',
  moderate: 'text-yellow-300',
  high: 'text-orange-300',
  beyond_high: 'text-red-300',
};

const RATING_LABELS: Record<EncounterRating, string> = {
  none: '—',
  low: 'Low',
  moderate: 'Moderate',
  high: 'High',
  beyond_high: 'Beyond High',
};

const formatXp = (n: number) => n.toLocaleString('en-US');

interface PartyBoxProps {
  label: string;
  max: number;
  value: number;
  onChange: (value: number) => void;
}

/** One number about a party nobody has on file. */
const PartyBox = ({ label, max, value, onChange }: PartyBoxProps) => (
  <input
    type="number"
    min={1}
    max={max}
    value={value}
    onChange={(e) => onChange(Math.max(1, Math.min(max, parseInt(e.target.value, 10) || 1)))}
    aria-label={label}
    className={smallFieldClass('w-12')}
  />
);

interface EncounterDifficultyReadoutProps {
  combatants: Combatant[];
  partyLevel: number;
  partySize: number;
  onPartyLevelChange: (level: number) => void;
  onPartySizeChange: (size: number) => void;
  /** One plain line, for a fight still being planned: no panel, colour or thresholds, and nothing until a foe counts. */
  quiet?: boolean;
}

type ReadoutParts = Omit<EncounterDifficultyReadoutProps, 'quiet'> & { inputs: ReturnType<typeof deriveDifficultyInputs> };

/** The rating in a sentence. */
const QuietLine = ({ inputs, partyLevel, partySize, onPartyLevelChange, onPartySizeChange }: ReadoutParts) => {
  const { partyLevels, monsterCRs, hasPcs, needsFallbackLevel, uncounted } = inputs;
  if (monsterCRs.length === 0) return null;
  const { rating } = calculateEncounterDifficulty({ partyLevels, monsterCRs });
  const level = <PartyBox label="Party level" max={20} value={partyLevel} onChange={onPartyLevelChange} />;
  return (
    <div data-testid="planned-difficulty" className="space-y-1 text-sm leading-relaxed text-slate-400">
      <p>
        {hasPcs
          ? 'For your heroes as they are now: '
          : <>For a party of <PartyBox label="Party size" max={10} value={partySize} onChange={onPartySizeChange} /> at level {level}: </>}
        {RATING_LABELS[rating]}. Information only.
      </p>
      {hasPcs && needsFallbackLevel && <p>A hero with no level on file counts as level {level}</p>}
      <Uncounted foes={uncounted} className="block" />
    </div>
  );
};

/** The party the estimate is for, as the panel shows it. */
const PanelParty = ({ inputs, partyLevel, partySize, onPartyLevelChange, onPartySizeChange }: ReadoutParts) => {
  const { partyLevels, hasPcs, needsFallbackLevel } = inputs;
  return (
    <span className="ml-auto flex items-center gap-3">
      {hasPcs ? (
        <span>{partyLevels.length} PC{partyLevels.length === 1 ? '' : 's'}</span>
      ) : (
        <label className="flex items-center gap-1.5">
          Party
          <PartyBox label="Party size" max={10} value={partySize} onChange={onPartySizeChange} />
        </label>
      )}
      {needsFallbackLevel && (
        <label className="flex items-center gap-1.5" title={hasPcs ? 'Used for PCs without a level' : undefined}>
          Lv
          <PartyBox label="Party level" max={20} value={partyLevel} onChange={onPartyLevelChange} />
        </label>
      )}
    </span>
  );
};

/** How big a fight is for the heroes in it: the tracker's full readout, or one plain line where a fight is being planned. */
export const EncounterDifficultyReadout: React.FC<EncounterDifficultyReadoutProps> = ({ quiet = false, ...props }) => {
  const inputs = deriveDifficultyInputs(props.combatants, props.partyLevel, props.partySize);
  const { partyLevels, monsterCRs, hasFoes, counted, uncounted, allies } = inputs;
  if (quiet) return <QuietLine {...props} inputs={inputs} />;
  if (!hasFoes) return null;

  const alliesLine = allies.length > 0 ? (
    <span className="basis-full text-slate-400" data-testid="encounter-difficulty-left-out">
      On the party's side, so left out: {allies.map(sideName).join(', ')}
    </span>
  ) : null;

  if (monsterCRs.length === 0) {
    return (
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
        <p className="italic">Set a CR on enemies to see encounter difficulty.</p>
        {alliesLine}
      </div>
    );
  }

  const result = calculateEncounterDifficulty({ partyLevels, monsterCRs });
  const { budgets } = result;

  return (
    <section
      aria-label="Encounter difficulty"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-2.5 text-xs text-slate-400"
    >
      <span className="flex items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em]">Difficulty</span>
        <span className={twMerge('text-sm font-semibold', RATING_CLASSES[result.rating])} data-testid="encounter-difficulty-rating">
          {RATING_LABELS[result.rating]}
        </span>
      </span>
      <span className="tabular-nums">
        <span className="font-semibold text-slate-100">{formatXp(result.xp)}</span> XP of foes
      </span>
      <span className="tabular-nums text-slate-400" title="The most XP of foes that still counts as each, for this party">
        Up to: Low {formatXp(budgets.low)} · Moderate {formatXp(budgets.moderate)} · High {formatXp(budgets.high)}
      </span>
      <PanelParty {...props} inputs={inputs} />
      <span className="basis-full text-slate-300" data-testid="encounter-difficulty-foes">
        Foes in this estimate: {counted.map(countedLabel).join(', ')}
      </span>
      <Uncounted foes={uncounted} className="basis-full text-amber-200" />
      {alliesLine}
    </section>
  );
};
