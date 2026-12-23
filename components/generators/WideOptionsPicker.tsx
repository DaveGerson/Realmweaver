import React from 'react';
import { Button } from '@/components/common/Button';
import { Icons } from '@/components/common/Icons';

export interface WideAngleSpec {
  id: string;
  label: string;
  nudge: string;
}

export interface WideOption<T> {
  angleId: string;
  angleLabel: string;
  data: T;
}

export const WIDE_ANGLES: readonly WideAngleSpec[] = [
  {
    id: 'grounded',
    label: 'Grounded & Connected',
    nudge:
      'Creative direction: lean into grounded campaign continuity—tie directly into existing factions, locations, or unresolved threads.',
  },
  {
    id: 'twist',
    label: 'Unexpected Twist',
    nudge:
      'Creative direction: subvert the obvious trope with a surprising angle, hidden tension, or unexpected complication.',
  },
  {
    id: 'hook',
    label: 'Immediate Table Hook',
    nudge:
      'Creative direction: optimize for immediate table momentum—lead with a vivid detail and an actionable plot hook players can grab tonight.',
  },
];

export function buildWidePrompts(basePrompt: string): Array<{ id: string; label: string; prompt: string }> {
  const trimmed = basePrompt.trim();
  return WIDE_ANGLES.map((angle) => ({
    id: angle.id,
    label: angle.label,
    prompt: `${trimmed}\n\n${angle.nudge}`,
  }));
}

export async function runWideGeneration<T>(
  basePrompt: string,
  entityNoun: string,
  generate: (fullPrompt: string, signal: AbortSignal) => Promise<T>,
  signal: AbortSignal,
): Promise<WideOption<T>[]> {
  const angles = buildWidePrompts(basePrompt);
  const settled = await Promise.allSettled(
    angles.map(async (angle): Promise<WideOption<T>> => ({
      angleId: angle.id,
      angleLabel: angle.label,
      data: (await generate(angle.prompt, signal)) as T,
    })),
  );
  const fulfilled: WideOption<T>[] = [];
  let firstError: unknown;
  for (const item of settled) {
    if (item.status === 'fulfilled') {
      fulfilled.push(item.value);
    } else if (firstError === undefined) {
      firstError = item.reason;
    }
  }
  if (signal.aborted) {
    throw new DOMException('Request aborted', 'AbortError');
  }
  if (fulfilled.length > 0) return fulfilled;
  throw firstError ?? new Error(`Failed to generate ${entityNoun} options.`);
}

function firstText(record: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (Array.isArray(value)) {
      const first = value.find((item): item is string => typeof item === 'string' && item.trim().length > 0);
      if (first) return first.trim();
    }
  }
  return '';
}

export function summarizeWideOption(
  data: unknown,
  fallbackIndex: number,
): { heading: string; summary: string; detail?: string } {
  const record = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const heading = firstText(record, ['name', 'title']) || `Option ${fallbackIndex + 1}`;
  const summary = firstText(record, ['description', 'hook', 'readAloudText', 'content']);
  const detail = firstText(record, ['traits', 'goals', 'aspects', 'secrets', 'rarity', 'theme', 'category']);
  return detail && detail !== summary ? { heading, summary, detail } : { heading, summary };
}

interface WideOptionsPickerProps<T> {
  entityNoun: string;
  options: readonly WideOption<T>[];
  onSelect: (data: T) => void;
  onDismiss: () => void;
  onUpdateOption?: (index: number, updated: T) => void;
  renderOptionExtra?: (data: T, onUpdate: (updated: T) => void) => React.ReactNode;
}

export function WideOptionsPicker<T>({
  entityNoun,
  options,
  onSelect,
  onDismiss,
  onUpdateOption,
  renderOptionExtra,
}: WideOptionsPickerProps<T>): React.ReactElement | null {
  if (options.length === 0) return null;

  return (
    <div
      aria-label={`Generated ${entityNoun} options`}
      className="space-y-3 rounded-xl border border-amber-400/20 bg-slate-950/50 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-300/90">
            Choose a direction
          </p>
          <p className="text-xs text-slate-400">
            Pick the {entityNoun.toLowerCase()} option you want to save, or dismiss to refine your idea.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={onDismiss}>
          Dismiss
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {options.map((option, index) => {
          const { heading, summary, detail } = summarizeWideOption(option.data, index);
          const extra = renderOptionExtra?.(option.data, (updated) => onUpdateOption?.(index, updated));
          return (
            <article
              key={`${option.angleId}-${index}`}
              className="flex flex-col justify-between gap-3 rounded-lg border border-white/[0.08] bg-slate-900/75 p-3"
            >
              <div className="space-y-1.5">
                <span className="inline-block rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200">
                  {option.angleLabel}
                </span>
                <h3 className="font-serif text-base font-semibold text-slate-100">{heading}</h3>
                {summary && (
                  <p className="line-clamp-3 text-xs leading-relaxed text-slate-300">{summary}</p>
                )}
                {detail && (
                  <p className="line-clamp-2 text-[11px] leading-relaxed text-slate-400">{detail}</p>
                )}
                {extra}
              </div>
              <Button
                size="sm"
                onClick={() => onSelect(option.data)}
                className="w-full justify-center"
              >
                <Icons.Check className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Use This Option
              </Button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
