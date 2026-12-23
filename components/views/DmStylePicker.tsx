import React, { useRef } from 'react';
import { Icons } from '../common/Icons';
import type { DmStyle } from '../../types/index';

const DM_STYLE_OPTIONS: Array<{
  value: DmStyle;
  label: string;
  description: string;
  icon: React.ReactNode;
  badge?: string;
}> = [
  {
    value: 'guided',
    label: "I'm New to DMing",
    description: 'Focus on the essentials. Advanced tools are hidden until you need them.',
    icon: <Icons.Adventures className="w-6 h-6" />,
    badge: 'Guided',
  },
  {
    value: 'standard',
    label: 'I Keep It Simple',
    description: 'A balanced toolkit for experienced DMs. All the core tools, nothing overwhelming.',
    icon: <Icons.Exploration className="w-6 h-6" />,
    badge: 'Recommended',
  },
  {
    value: 'power',
    label: 'Give Me Everything',
    description: 'Every tool, every panel, every option — nothing hidden.',
    icon: <Icons.Zap className="w-6 h-6" />,
    badge: 'Power',
  },
];

/** The option an arrow key moves to from `index`, wrapping at both ends. Any other key moves nowhere. */
function optionAfterKey(key: string, index: number): number | null {
  const count = DM_STYLE_OPTIONS.length;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1) % count;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (index - 1 + count) % count;
  return null;
}

type DmStyleOption = (typeof DM_STYLE_OPTIONS)[number];

function DmStyleCard({ option, isSelected }: { option: DmStyleOption; isSelected: boolean }) {
  return (
    <>
      <span className="flex w-full items-start justify-between gap-2">
        <span className={isSelected ? 'text-amber-300' : 'text-slate-400'} aria-hidden="true">
          {option.icon}
        </span>
        <span className="flex items-center gap-1.5">
          {isSelected && (
            <Icons.CheckCircle className="w-4 h-4 text-amber-300" aria-hidden="true" />
          )}
          {option.badge && (
            <span className="rounded-full border border-white/[0.06] bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-300">
              {option.badge}
            </span>
          )}
        </span>
      </span>
      <span className={`font-semibold text-sm leading-tight ${isSelected ? 'text-amber-100' : 'text-slate-100'}`}>
        {option.label}
      </span>
      <span className="text-xs text-slate-400 leading-snug">{option.description}</span>
    </>
  );
}

/** "How do you like to run your games?": one radio card per DM style, moved between with the arrow keys. */
export function DmStylePicker({ value, onChange }: { value: DmStyle; onChange: (style: DmStyle) => void }) {
  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleKeyDown(e: React.KeyboardEvent, index: number) {
    const next = optionAfterKey(e.key, index);
    if (next === null) return;
    e.preventDefault();
    onChange(DM_STYLE_OPTIONS[next].value);
    cardRefs.current[next]?.focus();
  }

  return (
    <div>
      <p id="campaign-creator-dm-style-label" className="block text-sm font-medium text-slate-400 mb-3">
        How do you like to run your games?
      </p>
      <div
        role="radiogroup"
        aria-labelledby="campaign-creator-dm-style-label"
        aria-describedby="campaign-creator-dm-style-hint"
        className="grid grid-cols-1 sm:grid-cols-3 gap-3"
      >
        {DM_STYLE_OPTIONS.map((option, index) => {
          const isSelected = value === option.value;
          return (
            <button
              key={option.value}
              ref={(el) => { cardRefs.current[index] = el; }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => onChange(option.value)}
              onKeyDown={e => handleKeyDown(e, index)}
              className={[
                'flex h-full flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors duration-150',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70',
                isSelected
                  ? 'border-amber-300/50 bg-amber-400/[0.08]'
                  : 'border-white/[0.08] bg-white/[0.025] hover:border-white/[0.16] hover:bg-white/[0.045]',
              ].join(' ')}
            >
              <DmStyleCard option={option} isSelected={isSelected} />
            </button>
          );
        })}
      </div>
      <p id="campaign-creator-dm-style-hint" className="text-xs text-slate-400 mt-2 leading-relaxed">
        Change it anytime from <span className="text-slate-400">DM Style</span> — the
        <Icons.Sliders className="inline-block w-3.5 h-3.5 mx-1 -mt-0.5 text-slate-400" aria-hidden="true" />
        sliders beside your campaign&apos;s name in the sidebar.
      </p>
    </div>
  );
}
