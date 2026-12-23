
// components/common/DmStylePanel.tsx
// "Prep tools": which prep features show (DM Style and per-feature overrides).

import React, { useId, useRef, useState } from 'react';
import { Icons } from './Icons';
import { Button } from './Button';
import { Switch } from './Switch';
import { DialogShell } from './DialogShell';
import { DialogPanel, DialogHeader, DialogBody } from './DialogFrame';
import type { DmStyle } from '../../types/index';
import { isFeatureVisible, OVERRIDEABLE_FEATURES, FEATURE_LABELS, GUIDED_HIDDEN } from '../../utils/dmStyleUtils';

export interface PrepToolsBodyProps {
  dmStyle: DmStyle;
  featureOverrides: Record<string, boolean>;
  onSetDmStyle?: (style: DmStyle) => void;
  onSetFeatureOverride?: (feature: string, visible: boolean) => void;
  onClearFeatureOverride?: (feature: string) => void;
  /** Expand the per-feature `<Switch>` list immediately (e.g. inside Campaign Settings). */
  defaultExpandOverrides?: boolean;
}

export interface DmStylePanelProps extends Required<Omit<PrepToolsBodyProps, 'defaultExpandOverrides'>> {
  onClose: () => void;
}

const DM_STYLE_OPTIONS: Array<{ value: DmStyle; label: string; shortDesc: string }> = [
  { value: 'guided', label: 'Guided', shortDesc: 'Essentials only' },
  { value: 'standard', label: 'Standard', shortDesc: 'Balanced' },
  { value: 'power', label: 'Power', shortDesc: 'Everything' },
];

export const PrepToolsBody: React.FC<PrepToolsBodyProps> = ({
  dmStyle,
  featureOverrides,
  onSetDmStyle,
  onSetFeatureOverride,
  onClearFeatureOverride,
  defaultExpandOverrides = false,
}) => {
  const [showOverrides, setShowOverrides] = useState(defaultExpandOverrides);
  const uid = useId();
  const overridesId = `${uid}-overrides`;
  const overrideCount = Object.keys(featureOverrides).length;
  // The reset controls remove themselves when they succeed; hand focus to a
  // control that stays, or it drops to <body> — outside the dialog, where
  // Escape and the focus trap no longer reach.
  const overridesToggleRef = useRef<HTMLButtonElement>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());

  const toggleFeature = (feature: string, hasOverride: boolean, currentVisible: boolean) => {
    if (hasOverride) {
      // Toggling an overridden feature back lands on the style default — clear it.
      onClearFeatureOverride?.(feature);
    } else {
      // Set override to opposite of current
      onSetFeatureOverride?.(feature, !currentVisible);
    }
  };

  return (
    <div className="space-y-4">
      {/* DM Style selector */}
      <div role="group" aria-label="DM style" className="grid grid-cols-3 gap-2">
        {DM_STYLE_OPTIONS.map((opt) => {
          const isSelected = dmStyle === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSetDmStyle?.(opt.value)}
              className={[
                'flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-3 text-center transition-colors duration-150',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70',
                isSelected
                  ? 'border-amber-300/40 bg-amber-400/[0.08] text-amber-100'
                  : 'border-white/[0.08] bg-white/[0.025] text-slate-200 hover:border-white/[0.16] hover:bg-white/[0.045]',
              ].join(' ')}
            >
              <span className="text-xs font-semibold uppercase tracking-[0.12em]">{opt.label}</span>
              <span className="text-[11px] leading-tight text-slate-400">{opt.shortDesc}</span>
            </button>
          );
        })}
      </div>

      {/* Effective visibility summary */}
      <p className="text-xs leading-relaxed text-slate-400" aria-live="polite">
        {/* Derived from the real gate set so this copy can't drift from
            what guided mode actually hides (it previously still listed
            the removed 'backlinks-panel' entry). */}
        {dmStyle === 'guided' && `Hides: ${[...GUIDED_HIDDEN].map(k => FEATURE_LABELS[k] ?? k).join(', ')}.`}
        {dmStyle === 'standard' && 'Shows all core tools. Advanced analysis tools are available.'}
        {dmStyle === 'power' && 'All features visible. Nothing is hidden by default.'}
      </p>

      {/* Per-feature overrides */}
      <div className="border-t border-white/[0.06] pt-3">
        <Button
          ref={overridesToggleRef}
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setShowOverrides(p => !p)}
          aria-expanded={showOverrides}
          aria-controls={showOverrides ? overridesId : undefined}
          className="-mx-2.5 min-h-10 w-[calc(100%+1.25rem)] justify-start text-slate-300 hover:text-slate-50"
        >
          <Icons.ChevronDown
            className={`mr-1.5 h-3.5 w-3.5 transition-transform ${showOverrides ? '' : '-rotate-90'}`}
            aria-hidden="true"
          />
          Custom feature overrides
          {overrideCount > 0 && (
            <span className="ml-auto rounded-full border border-amber-300/25 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-amber-200">
              {overrideCount}
            </span>
          )}
        </Button>

        {showOverrides && (
          <div id={overridesId} className="mt-1 animate-in fade-in duration-150">
            <ul className="divide-y divide-white/[0.05]">
              {OVERRIDEABLE_FEATURES.map((feature) => {
                const defaultVisible = isFeatureVisible(feature, dmStyle, {});
                const hasOverride = feature in featureOverrides;
                const currentVisible = isFeatureVisible(feature, dmStyle, featureOverrides);
                const label = FEATURE_LABELS[feature] ?? feature;

                return (
                  <li
                    key={feature}
                    ref={(node) => {
                      if (node) rowRefs.current.set(feature, node);
                      else rowRefs.current.delete(feature);
                    }}
                    className="flex min-h-11 items-center gap-2"
                  >
                    {/* The caption widens the tap target while Switch owns role="switch" + aria-label. */}
                    <span
                      aria-hidden="true"
                      onClick={() => toggleFeature(feature, hasOverride, currentVisible)}
                      className={`flex min-w-0 flex-1 cursor-pointer select-none flex-wrap items-center gap-x-2 gap-y-0.5 py-2 text-sm ${
                        hasOverride ? 'text-amber-100' : 'text-slate-300'
                      }`}
                    >
                      {label}
                      {hasOverride && (
                        <span className="rounded-full bg-white/[0.06] px-1.5 py-px text-[10px] font-medium text-slate-300">
                          override
                        </span>
                      )}
                    </span>
                    {/* Reset sits before the switch so the switches stay in one column. */}
                    {hasOverride && (
                      <Button
                        type="button"
                        variant="icon"
                        onClick={() => {
                          onClearFeatureOverride?.(feature);
                          rowRefs.current.get(feature)?.querySelector<HTMLElement>('[role="switch"]')?.focus();
                        }}
                        aria-label={`Reset ${label} to the style default`}
                        title="Reset to style default"
                        className="min-h-10 min-w-10 flex-shrink-0"
                      >
                        <Icons.X className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    )}
                    <Switch
                      checked={currentVisible}
                      onChange={() => toggleFeature(feature, hasOverride, currentVisible)}
                      label={label}
                      showLabel={false}
                      touch
                      title={hasOverride ? 'Click to remove override' : `Click to override (default: ${defaultVisible ? 'visible' : 'hidden'})`}
                    />
                  </li>
                );
              })}
            </ul>
            {overrideCount > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  OVERRIDEABLE_FEATURES.forEach(f => onClearFeatureOverride?.(f));
                  overridesToggleRef.current?.focus();
                }}
                className="mt-2 min-h-10 w-full text-slate-400 hover:text-amber-200"
              >
                Reset all overrides to style defaults
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const DmStylePanel: React.FC<DmStylePanelProps> = ({
  dmStyle,
  featureOverrides,
  onSetDmStyle,
  onSetFeatureOverride,
  onClearFeatureOverride,
  onClose,
}) => (
  // Finding #73 residual: DialogShell centers the panel at every breakpoint,
  // so the panel fades/zooms in (DialogPanel) rather than sliding up like the
  // old mobile bottom sheet did.
  <DialogShell isOpen onClose={onClose} ariaLabel="Prep tools">
    <DialogPanel size="sm">
      <DialogHeader
        icon="Sliders"
        title="Prep tools"
        description="Choose which features are visible by default."
        onClose={onClose}
        closeLabel="Close"
      />
      <DialogBody className="space-y-4">
        <PrepToolsBody
          dmStyle={dmStyle}
          featureOverrides={featureOverrides}
          onSetDmStyle={onSetDmStyle}
          onSetFeatureOverride={onSetFeatureOverride}
          onClearFeatureOverride={onClearFeatureOverride}
        />
      </DialogBody>
    </DialogPanel>
  </DialogShell>
);
