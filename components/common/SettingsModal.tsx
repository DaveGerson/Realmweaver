import React, { useId, useRef } from 'react';
import { twMerge } from 'tailwind-merge';
import {
  countNonDefaultDeviceScalePrefs,
  DEVICE_FORM_FACTOR_LABELS,
  resetDeviceScalePrefs,
  setDeviceFormFactorOverride,
  setDeviceUiScale,
  UI_SCALE_PRESETS,
  useDeviceScaleState,
  type DeviceFormFactorChoice,
} from '@/utils/deviceScale';
import { DEFAULT_PAGE_LIGHT, savePageLight, usePageLight, type PageLightChoice } from '@/utils/pageLight';
import { useUiStyle } from '@/utils/uiStyle';
import { Button } from './Button';
import { DialogBody, DialogFooter, DialogHeader, DialogPanel } from './DialogFrame';
import { DialogShell } from './DialogShell';
import { Icons } from './Icons';

const PROFILE_OPTIONS: ReadonlyArray<{ value: DeviceFormFactorChoice; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'mobile', label: 'Mobile' },
  { value: 'foldable', label: 'Foldable' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'laptop', label: 'Laptop' },
];
const SCALE_OPTIONS = UI_SCALE_PRESETS.map((pct) => ({ value: String(pct), label: `${pct}%` }));
const LIGHT_OPTIONS: ReadonlyArray<{ value: PageLightChoice; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

interface RadioOptionItem<T extends string> {
  value: T;
  label: string;
}

interface RadioRowProps<T extends string> {
  label: string;
  help: string;
  value: T;
  options: readonly RadioOptionItem<T>[];
  onChange: (next: T) => void;
}

function RadioRow<T extends string>({
  label,
  help,
  value,
  options,
  onChange,
}: RadioRowProps<T>) {
  const labelId = useId();
  const helpId = useId();
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value),
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = options.length;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % count;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + count) % count;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = count - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      const next = options[nextIndex];
      onChange(next.value);
      optionRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div className="space-y-2 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p id={labelId} className="text-sm font-medium text-slate-100">
          {label}
        </p>
        <div
          role="radiogroup"
          aria-labelledby={labelId}
          aria-describedby={helpId}
          className="inline-flex flex-wrap rounded-xl border border-white/[0.09] bg-slate-950 p-1"
        >
          {options.map((option, index) => {
            const selected = option.value === value;
            return (
              <button
                key={option.value}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
                type="button"
                role="radio"
                aria-checked={selected}
                tabIndex={index === selectedIndex ? 0 : -1}
                onClick={() => onChange(option.value)}
                onKeyDown={(e) => handleKeyDown(e, index)}
                className={twMerge(
                  'min-h-8 cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 pointer-coarse:min-h-11',
                  selected
                    ? 'border border-amber-400/35 bg-amber-400/15 text-amber-100 shadow-xs'
                    : 'border border-transparent text-slate-300 hover:bg-white/[0.04] hover:text-slate-100',
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>
      <p id={helpId} className="text-[13px] leading-snug text-slate-400">
        {help}
      </p>
    </div>
  );
}

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** How the app looks on this device: text size, and the light of the phone and tablet pages. */
export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const state = useDeviceScaleState();
  const light = usePageLight();
  const illustrated = useUiStyle() === 'illustrated';
  const activeLabel = DEVICE_FORM_FACTOR_LABELS[state.activeFormFactor];
  const changed = countNonDefaultDeviceScalePrefs(state) > 0 || light !== DEFAULT_PAGE_LIGHT;
  const reset = () => {
    resetDeviceScalePrefs();
    savePageLight(DEFAULT_PAGE_LIGHT);
  };

  return (
    <DialogShell isOpen={isOpen} onClose={onClose} ariaLabel="Display settings">
      <DialogPanel size="md">
        <DialogHeader icon="Sliders" title="Display settings" onClose={onClose} closeLabel="Close settings" />
        <DialogBody>
          <p className="text-sm text-slate-400">Kept on this device. The layout follows the size of your screen.</p>
          <div className="mt-3 divide-y divide-white/[0.06]">
            <RadioRow
              label="Page light"
              help={illustrated
                ? 'Paper by day, or candlelight on a dark page.'
                : 'For phone and tablet pages. The desktop layout is always dark.'}
              value={light}
              options={LIGHT_OPTIONS}
              onChange={savePageLight}
            />
            <RadioRow
              label="Text and control size"
              help={`Saved separately for each kind of screen. ${activeLabel} uses ${state.effectiveScalePct}% now.`}
              value={String(state.effectiveScalePct)}
              options={SCALE_OPTIONS}
              onChange={(next) => setDeviceUiScale(Number(next), state.activeFormFactor)}
            />
            <RadioRow
              label="Screen kind"
              help={`Auto reads your screen as ${DEVICE_FORM_FACTOR_LABELS[state.detectedFormFactor]}. Choose another to use its size.`}
              value={state.formFactorOverride}
              options={PROFILE_OPTIONS}
              onChange={setDeviceFormFactorOverride}
            />
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" disabled={!changed} onClick={reset}>
            <Icons.RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </Button>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogPanel>
    </DialogShell>
  );
};
