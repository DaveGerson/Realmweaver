
import React from 'react';
import { Icons } from './Icons';
import { twMerge } from 'tailwind-merge';
import { fieldLabelClasses } from './fieldStyles';

interface AiTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  onAiGenerate?: () => void;
  isGenerating?: boolean;
  /**
   * Optional RegenerateButton rendered inline next to the label text in the label row.
   * RegenerateButton uses absolute positioning for its expanded panel so it does
   * not disrupt the layout when activated.
   */
  regenerateButton?: React.ReactNode;
}

/**
 * Shared input base classes for text inputs and textareas across the app.
 * A recessed ink well with a hairline edge; focus lifts the edge to gold with
 * a soft halo rather than a hard ring.
 *
 * - Placeholders are slate-400: readable (7:1) small text, still well apart from a typed value.
 * - `focus:outline-hidden`, not `outline-none`: forced colors (Windows contrast themes) drop the
 *   gold edge and halo, and a hidden outline is what they paint in the system colour instead.
 * - `pointer-coarse:text-base`: 16px on a touch screen, whatever size the call site sets, so iOS
 *   never zooms the page when a field takes focus (variants come after the plain utilities).
 */
export const inputBaseClasses =
  'bg-slate-950/70 border border-white/10 rounded-lg text-slate-100 placeholder-slate-400 ' +
  'shadow-[inset_0_1px_2px_rgb(0_0_0/0.4)] transition-[border-color,box-shadow,background-color] duration-150 ' +
  'hover:border-white/[0.16] focus:border-amber-400/60 focus:ring-4 focus:ring-amber-400/10 focus:outline-hidden ' +
  'pointer-coarse:text-base disabled:opacity-60 disabled:cursor-not-allowed';

/**
 * Textarea variant of inputBaseClasses — adds `resize-none` so height is
 * controlled via the `rows` attribute rather than manual dragging.
 */
export const textareaBaseClasses = `${inputBaseClasses} resize-none`;

export const AiTextarea: React.FC<AiTextareaProps> = ({
  label,
  className,
  onAiGenerate,
  isGenerating = false,
  regenerateButton,
  ...props
}) => {
  const baseClasses =
    'w-full bg-slate-950/70 border border-white/10 rounded-lg px-3 py-2 text-sm leading-relaxed text-slate-200 ' +
    'shadow-[inset_0_1px_2px_rgb(0_0_0/0.4)] hover:border-white/[0.16] focus:border-amber-400/60 focus:ring-4 focus:ring-amber-400/10 ' +
    'focus:outline-hidden pointer-coarse:text-base resize-y placeholder:text-slate-400 transition-[border-color,box-shadow] duration-150';
  const mergedClasses = twMerge(baseClasses, className);

  return (
    <div>
      <div className="flex justify-between items-center mb-1.5">
        <div className="flex items-center">
          <label className={fieldLabelClasses}>{label}</label>
          {regenerateButton}
        </div>
        {onAiGenerate && (
          <button
            onClick={onAiGenerate}
            disabled={isGenerating}
            className="flex items-center gap-1.5 text-xs font-medium text-amber-300 hover:text-amber-200 disabled:opacity-50 transition-colors"
          >
            <Icons.Sparkles className={`w-3.5 h-3.5 ${isGenerating ? 'animate-pulse' : ''}`} />
            {isGenerating ? 'Generating...' : 'Generate'}
          </button>
        )}
      </div>
      <textarea className={mergedClasses} {...props} />
    </div>
  );
};
