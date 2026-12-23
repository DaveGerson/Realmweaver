/**
 * The small pieces every tab of the 5.5e sheet shares: the raised panel with a named region, the
 * chips a line wears (SRD link, book, edited, source), the "PDF +4" mark beside a total that
 * disagrees with its formula, and a signed-number formatter. Ink & Gold tokens only.
 */
import React, { useId } from 'react';
import { twMerge } from 'tailwind-merge';
import type { PlayerCharacter } from '../../../types/index';
import type { BuildLine } from '../../../types/MechanicalBuild';

/** A raised section card. */
export const PANEL = 'surface-card rounded-xl p-4 md:p-5';
/** A section title: Literata, primary ink. */
export const PANEL_TITLE = 'font-serif text-lg font-semibold text-slate-100';
/** A small uppercase label above a value. */
export const LABEL = 'text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400';
/** A table's header cell. */
export const TH = 'px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-400';
export const TD = 'px-2 py-1.5 align-top text-sm text-slate-300';
/** A finger needs 40px on a phone whatever its pointer reports: a row's buttons are at least 40px square below `md`. */
export const PHONE_TARGET = 'max-md:min-h-10 max-md:min-w-10';

/** The character's name for a title or a confirmation: trimmed text, or '' when there is none (a stored name may not be text). */
export function characterNameOf(pc: PlayerCharacter): string {
  const name: unknown = pc.characterSocial?.characterName;
  return typeof name === 'string' ? name.trim() : '';
}

/** +3, +0, -1: a modifier or bonus as the sheet prints it. */
export const signed = (n: number): string => (n >= 0 ? `+${n}` : `${n}`);

/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
export function ordinal(n: number): string {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}

/** A named region (`aria-label` = the title) holding a titled panel. */
export const Panel: React.FC<{
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ title, description, actions, className, children }) => {
  const id = useId();
  return (
    <section className={twMerge(PANEL, className)} aria-labelledby={id}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id={id} className={PANEL_TITLE}>{title}</h3>
          {description && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-400">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
};

export const EmptyNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="text-sm italic leading-relaxed text-slate-400">{children}</p>
);

const CHIP = 'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none';
const CHIP_TONE = {
  srd: 'border-teal-400/30 bg-teal-400/10 text-teal-200',
  edited: 'border-amber-300/35 bg-amber-400/10 text-amber-200',
  quiet: 'border-white/10 bg-white/[0.05] text-slate-300',
} as const;

export const Chip: React.FC<{ tone?: keyof typeof CHIP_TONE; children: React.ReactNode; title?: string }> = ({
  tone = 'quiet',
  children,
  title,
}) => (
  <span className={twMerge(CHIP, CHIP_TONE[tone])} title={title}>{children}</span>
);

/**
 * What a line says about itself, after its name: whether it is linked to the SRD, the book and page
 * printed with it, whether the owner has edited it, and where in the PDF's text it was found.
 */
export const LineBadges: React.FC<{ line: BuildLine }> = ({ line }) => (
  <span className="inline-flex flex-wrap items-center gap-1.5 align-middle">
    {line.ref ? <Chip tone="srd" title={line.ref}>SRD</Chip> : null}
    {line.book ? <span className="font-mono text-[11px] text-slate-400">{line.book}</span> : null}
    {line.edited ? <Chip tone="edited">edited</Chip> : null}
    {line.source ? <span className="font-mono text-[10px] text-slate-500" title="Where this is in the PDF's text">{line.source}</span> : null}
  </span>
);

/**
 * "PDF +4": the total the PDF printed where it differs from the sheet's own formula (`plain`:
 * unsigned, for a passive score or a save DC). Once the owner has accepted the difference on the
 * Decisions tab it reads "PDF +4 (accepted)" in a quieter ink: the number is still the one the PDF
 * prints and the game plays, but nothing is waiting on the owner.
 */
export const PdfMark: React.FC<{ printed: number; plain?: boolean; accepted?: boolean }> = ({
  printed,
  plain = false,
  accepted = false,
}) => (
  <span
    className={twMerge('font-mono text-[11px]', accepted ? 'text-slate-400' : 'text-amber-300')}
    title={
      accepted
        ? 'The PDF printed a different number, and you accepted it. See Decisions to show it again.'
        : 'The PDF printed a different number. See Decisions.'
    }
  >
    PDF {plain ? printed : signed(printed)}
    {accepted ? ' (accepted)' : ''}
  </span>
);
