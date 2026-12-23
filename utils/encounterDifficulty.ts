/**
 * How hard a fight looks, by SRD 5.2.1, "Combat Encounters".
 *
 * The party's budget at Low, Moderate and High is each character's XP budget for their level, added up. The rating is
 * the lowest band the foes' XP fits in, or beyond High. The number of foes changes nothing by itself. The figures and
 * the bands are checked against `tests/fixtures/encounter-difficulty-cases.json`. Information for the GM, never a limit.
 */

/** The bands, and 'none' when there is nothing to rate. */
export type EncounterRating = 'none' | 'low' | 'moderate' | 'high' | 'beyond_high';

/** An XP budget at each band. */
export interface XpBudgets {
  low: number;
  moderate: number;
  high: number;
}

/** Who is fighting: the party's levels and the foes' challenge ratings. */
export interface EncounterDifficultyInput {
  /** Character levels, one entry per party member. Clamped to 1–20. */
  partyLevels: number[];
  /** Challenge ratings, one per monster: 2, 0.25, "1/4", "CR 1/2", ... */
  monsterCRs: (number | string)[];
}

/** A fight's rating, with the figures behind it. */
export interface EncounterDifficultyResult {
  /** The foes' XP, added up. */
  xp: number;
  /** Number of monsters with a recognised CR. */
  monsterCount: number;
  /** CR values that could not be parsed and were left out. */
  ignoredCRs: (number | string)[];
  partySize: number;
  budgets: XpBudgets;
  /** 'none' when there are no party members or no recognised monsters. */
  rating: EncounterRating;
}

/** XP award by challenge rating. Fractional CRs are keyed by their decimal value. */
export const XP_BY_CR: Readonly<Record<string, number>> = {
  '0': 10,
  '0.125': 25,
  '0.25': 50,
  '0.5': 100,
  '1': 200,
  '2': 450,
  '3': 700,
  '4': 1100,
  '5': 1800,
  '6': 2300,
  '7': 2900,
  '8': 3900,
  '9': 5000,
  '10': 5900,
  '11': 7200,
  '12': 8400,
  '13': 10000,
  '14': 11500,
  '15': 13000,
  '16': 15000,
  '17': 18000,
  '18': 20000,
  '19': 22000,
  '20': 25000,
  '21': 33000,
  '22': 41000,
  '23': 50000,
  '24': 62000,
  '25': 75000,
  '26': 90000,
  '27': 105000,
  '28': 120000,
  '29': 135000,
  '30': 155000,
};

/** XP budget per character, index = level - 1. */
const XP_BUDGETS_BY_LEVEL: readonly XpBudgets[] = [
  { low: 50, moderate: 75, high: 100 },
  { low: 100, moderate: 150, high: 200 },
  { low: 150, moderate: 225, high: 400 },
  { low: 250, moderate: 375, high: 500 },
  { low: 500, moderate: 750, high: 1100 },
  { low: 600, moderate: 1000, high: 1400 },
  { low: 750, moderate: 1300, high: 1700 },
  { low: 1000, moderate: 1700, high: 2100 },
  { low: 1300, moderate: 2000, high: 2600 },
  { low: 1600, moderate: 2300, high: 3100 },
  { low: 1900, moderate: 2900, high: 4100 },
  { low: 2200, moderate: 3700, high: 4700 },
  { low: 2600, moderate: 4200, high: 5400 },
  { low: 2900, moderate: 4900, high: 6200 },
  { low: 3300, moderate: 5400, high: 7800 },
  { low: 3800, moderate: 6100, high: 9800 },
  { low: 4500, moderate: 7200, high: 11700 },
  { low: 5000, moderate: 8700, high: 14200 },
  { low: 5500, moderate: 10700, high: 17200 },
  { low: 6400, moderate: 13200, high: 22000 },
];

/**
 * Parses a challenge rating into its numeric value. Accepts numbers (0.25),
 * fractions ("1/4"), decimals ("0.5"), and prefixed forms ("CR 1/2",
 * "Challenge 3"). Returns null for anything that is not a CR in the 0–30 table.
 */
export const parseChallengeRating = (cr: number | string | null | undefined): number | null => {
  if (cr === null || cr === undefined) return null;
  let value: number;
  if (typeof cr === 'number') {
    value = cr;
  } else {
    const cleaned = cr.trim().replace(/^(?:cr|challenge(?:\s+rating)?)\s*[:=]?\s*/i, '').trim();
    if (cleaned === '') return null;
    const fraction = cleaned.match(/^(\d+)\s*\/\s*(\d+)$/);
    if (fraction) {
      const denominator = parseInt(fraction[2], 10);
      if (denominator === 0) return null;
      value = parseInt(fraction[1], 10) / denominator;
    } else if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
      value = parseFloat(cleaned);
    } else {
      return null;
    }
  }
  if (!Number.isFinite(value)) return null;
  return String(value) in XP_BY_CR ? value : null;
};

/** XP for a single monster of the given CR, or null if the CR is not recognised. */
export const xpForChallengeRating = (cr: number | string): number | null => {
  const value = parseChallengeRating(cr);
  return value === null ? null : XP_BY_CR[String(value)];
};

/** Formats a numeric CR the way a stat block prints it: 0.25 → "1/4". */
export const formatChallengeRating = (cr: number): string => {
  if (cr === 0.125) return '1/8';
  if (cr === 0.25) return '1/4';
  if (cr === 0.5) return '1/2';
  return String(cr);
};

const clampLevel = (level: number): number => {
  if (!Number.isFinite(level)) return 1;
  return Math.max(1, Math.min(20, Math.round(level)));
};

/** The party's XP budget at each band: its characters' budgets added up. */
export const getPartyBudgets = (partyLevels: number[]): XpBudgets =>
  partyLevels.reduce<XpBudgets>(
    (sum, level) => {
      const own = XP_BUDGETS_BY_LEVEL[clampLevel(level) - 1];
      return { low: sum.low + own.low, moderate: sum.moderate + own.moderate, high: sum.high + own.high };
    },
    { low: 0, moderate: 0, high: 0 },
  );

/** The lowest band `xp` fits in, or beyond High. */
const bandOf = (xp: number, budgets: XpBudgets): EncounterRating => {
  if (xp <= budgets.low) return 'low';
  if (xp <= budgets.moderate) return 'moderate';
  return xp <= budgets.high ? 'high' : 'beyond_high';
};

/** Rates a fight for a party, leaving out any CR it cannot read. */
export const calculateEncounterDifficulty = ({
  partyLevels,
  monsterCRs,
}: EncounterDifficultyInput): EncounterDifficultyResult => {
  const ignoredCRs: (number | string)[] = [];
  let xp = 0;
  let monsterCount = 0;
  for (const cr of monsterCRs) {
    const worth = xpForChallengeRating(cr);
    if (worth === null) {
      ignoredCRs.push(cr);
      continue;
    }
    xp += worth;
    monsterCount++;
  }

  const partySize = partyLevels.length;
  const budgets = getPartyBudgets(partyLevels);
  const rating: EncounterRating = partySize === 0 || monsterCount === 0 ? 'none' : bandOf(xp, budgets);

  return { xp, monsterCount, ignoredCRs, partySize, budgets, rating };
};
