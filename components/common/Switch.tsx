import React from 'react';
import { twMerge } from 'tailwind-merge';

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Visible caption beside the switch, and its accessible name. */
  label: string;
  /** The ids of what describes the switch (its help, where its value comes from). */
  describedBy?: string;
  /** Hide the visible caption below `sm` (the accessible name stays). */
  hideLabelOnPhone?: boolean;
  title?: string;
  className?: string;
  /** False: only the switch shows, and `label` stays its accessible name (the caller draws its own caption). */
  showLabel?: boolean;
  /** A touch-sized switch: the control itself is 40px tall (44px on coarse pointers), with the track drawn inside it. */
  touch?: boolean;
  disabled?: boolean;
  /**
   * A change on its way: the switch ignores presses and says so (`aria-disabled`) but keeps focus,
   * which a natively disabled button would lose.
   */
  pending?: boolean;
}

const TRACK_ON = 'border-amber-300/40 bg-amber-400/80';
const TRACK_OFF = 'border-white/10 bg-slate-700';

/** The sliding knob; the same in both sizes. */
const Knob: React.FC<{ checked: boolean }> = ({ checked }) => (
  <span
    aria-hidden="true"
    className={twMerge(
      'pointer-events-none absolute left-0.5 top-0.5 inline-block h-[18px] w-[18px] rounded-full shadow-[0_1px_3px_rgb(0_0_0/0.5)] transition duration-200 ease-out',
      checked ? 'translate-x-5 bg-slate-950' : 'translate-x-0 bg-slate-200'
    )}
  />
);

/**
 * An on/off setting: a small uppercase caption and a gold track — the same
 * object as the header's Mock Mode switch, so every toggle in the app reads as
 * one control. `role="switch"` + `aria-checked`, named by `label`.
 *
 * `showLabel={false}` leaves the caption to the caller (a settings row with its own sentence);
 * `touch` makes the control 40px tall (44px on coarse pointers) for a finger.
 */
export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  label,
  describedBy,
  hideLabelOnPhone = false,
  title,
  className,
  showLabel = true,
  touch = false,
  disabled = false,
  pending = false,
}) => (
  <span className={twMerge('flex flex-shrink-0 items-center gap-2', className)}>
    {showLabel && (
      <span
        aria-hidden="true"
        onClick={() => !disabled && !pending && onChange(!checked)}
        className={twMerge(
          'cursor-pointer select-none text-[11px] font-semibold uppercase tracking-[0.14em] transition-colors',
          hideLabelOnPhone && 'hidden sm:inline',
          checked ? 'text-amber-300' : 'text-slate-400'
        )}
      >
        {label}
      </span>
    )}
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      title={title}
      disabled={disabled}
      aria-disabled={pending || undefined}
      onClick={() => {
        if (!pending) onChange(!checked);
      }}
      className={twMerge(
        'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 disabled:cursor-not-allowed disabled:opacity-45 aria-disabled:cursor-progress aria-disabled:opacity-60',
        touch
          ? 'inline-flex h-10 pointer-coarse:h-11 w-14 flex-shrink-0 items-center justify-center rounded-full'
          : twMerge(
              'relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border transition-colors duration-200 ease-out',
              'focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950',
              checked ? TRACK_ON : TRACK_OFF
            )
      )}
    >
      {touch ? (
        <span
          aria-hidden="true"
          className={twMerge(
            'relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border transition-colors duration-200 ease-out',
            checked ? TRACK_ON : TRACK_OFF
          )}
        >
          <Knob checked={checked} />
        </span>
      ) : (
        <Knob checked={checked} />
      )}
    </button>
  </span>
);
