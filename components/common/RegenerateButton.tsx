
import React, { useState, useRef, useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { useKeepRecordLayout } from '@/components/common/RecordLayout';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { inputBaseClasses } from '@/components/common/Textarea';
import { generateEnhancedText } from '@/services/aiService';
import { campaignService } from '@/services/campaignService';
import { useAiRequest } from '@/hooks/useAiRequest';

interface RegenerateButtonProps {
  /**
   * The record whose field this regenerates. An editor is not remounted
   * between two records of one type, so when this changes the panel closes, the preview is
   * cleared and an answer still on its way is dropped. Accept can never write one record's
   * preview into another.
   */
  entityId: string;
  fieldName: string;
  currentValue: string;
  entityType: string;
  entityContext: string;
  onRegenerate: (newValue: string) => void;
  isMockMode: boolean;
  campaignContext?: string;
}

type PanelState = 'closed' | 'expanded' | 'loading' | 'preview';

const mockRegenerate = (fieldName: string, currentValue: string): string => {
  return `[Regenerated ${fieldName}] ${currentValue.split(' ').reverse().join(' ')}`;
};

/** What one regeneration is asked: the field, its record, and the reader's optional tweak. */
export interface RegenerateFieldRequest {
  fieldName: string;
  currentValue: string;
  entityType: string;
  entityContext: string;
  isMockMode: boolean;
  campaignContext?: string;
  /** The optional tweak ("Make more sinister"). */
  instruction?: string;
  /** Optional abort signal from `useAiRequest`: stops the call itself. */
  signal?: AbortSignal;
}

/** One field's regenerated text, for this button and for a page's own lines. Run it through `useAiRequest`; it changes nothing by itself. */
export async function regenerateField(req: RegenerateFieldRequest): Promise<string> {
  const { fieldName, currentValue, entityType, entityContext, isMockMode, campaignContext, signal } = req;
  const instruction = (req.instruction ?? '').trim();
  if (isMockMode) {
    await new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Request aborted', 'AbortError'));
        return;
      }
      const onAbort = () => {
        clearTimeout(timer);
        reject(new DOMException('Request aborted', 'AbortError'));
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, 400);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
    return mockRegenerate(fieldName, currentValue);
  }
  const tweakPart = instruction ? ` Additional instruction: ${instruction}.` : '';
  const prompt = `Regenerate the "${fieldName}" for this ${entityType}.\n\nCurrent value: ${currentValue}\n\nContext:\n${entityContext}${tweakPart}\n\nProvide only the regenerated text for the "${fieldName}" field, no labels or preamble.`;
  return generateEnhancedText(prompt, campaignContext, false, signal);
}

/** Space kept between the options panel and the edge of the screen. */
const VIEWPORT_GUTTER = 12;

/** Keep a live preview within reach if the editor changes width while it is open. */
function usePanelPosition(panelState: PanelState) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Horizontal nudge (px, ≤ 0) that keeps the panel inside the viewport.
  const [panelShift, setPanelShift] = useState(0);

  useLayoutEffect(() => {
    if (panelState === 'closed') {
      setPanelShift(0);
      return;
    }
    const wrapper = wrapperRef.current;
    const panel = panelRef.current;
    if (!wrapper || !panel) return;
    const measure = () => {
      const anchorLeft = wrapper.getBoundingClientRect().left;
      const overflow = anchorLeft + panel.offsetWidth - (window.innerWidth - VIEWPORT_GUTTER);
      setPanelShift(-Math.min(Math.max(0, overflow), Math.max(0, anchorLeft - VIEWPORT_GUTTER)));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [panelState]);
  return { wrapperRef, panelRef, panelShift };
}

function panelTitle(panelState: PanelState, fieldName: string): string {
  if (panelState === 'loading') return `Regenerating ${fieldName}...`;
  if (panelState === 'preview') return 'Preview — accept or reject?';
  return `Regenerate ${fieldName}`;
}

function PanelHeader({ panelState, fieldName, onClose }: {
  panelState: PanelState; fieldName: string; onClose: () => void;
}) {
  const isLoading = panelState === 'loading';
  return (
    <div className="flex items-center gap-2">
      {isLoading ? (
        <Icons.Loader className="w-3.5 h-3.5 text-amber-300 animate-spin flex-shrink-0" />
      ) : (
        <Icons.Sparkles className="w-3.5 h-3.5 text-amber-300 flex-shrink-0" />
      )}
      <span className="text-xs font-semibold text-slate-100">
        {panelTitle(panelState, fieldName)}
      </span>
      {!isLoading && (
        <Button
          type="button"
          variant="icon"
          onClick={onClose}
          className="ml-auto -my-1 -mr-1"
          aria-label="Close"
        >
          <Icons.X className="w-3.5 h-3.5" />
        </Button>
      )}
    </div>
  );
}

function WaitingRow({ fieldName, onCancel }: { fieldName: string; onCancel: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span role="status" className="text-xs text-slate-400">
        Waiting for AI response…
      </span>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={onCancel}
        aria-label={`Cancel ${fieldName} regeneration`}
      >
        Cancel
      </Button>
    </div>
  );
}

function TweakForm({ fieldName, value, onChange, onSubmit, onClose }: {
  fieldName: string; value: string; onChange: (value: string) => void; onSubmit: () => void; onClose: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  // The form mounts when the panel opens (and again after Cancel or an error): start in the field.
  useEffect(() => inputRef.current?.focus(), []);
  return (
    <div className="flex flex-col sm:flex-row gap-2">
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={(e) => {
          // A repeat is the Enter still held down that opened this form, or cancelled the last request.
          if (e.key === 'Enter' && !e.repeat) onSubmit();
          else if (e.key === 'Escape') onClose();
        }}
        placeholder="Optional tweak (e.g. Make more sinister)"
        aria-label={`Tweak for ${fieldName}`}
        className={`${inputBaseClasses} min-w-0 flex-grow px-2.5 py-1.5 text-xs`}
      />
      <Button
        type="button"
        variant="primary"
        size="sm"
        onClick={onSubmit}
        className="whitespace-nowrap"
      >
        <Icons.Sparkles className="w-3 h-3 mr-1.5" />
        Regenerate
      </Button>
    </div>
  );
}

function PreviewReview({ value, onAccept, onReject }: { value: string; onAccept: () => void; onReject: () => void }) {
  return (
    <>
      <p className="surface-inset rounded-lg p-2.5 font-serif text-[13px] text-slate-200 whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto custom-scrollbar">
        {value}
      </p>
      <div className="flex items-center gap-2">
        <Button type="button" variant="primary" size="sm" onClick={onAccept}>
          <Icons.CheckCircle className="w-3 h-3 mr-1.5" />
          Accept
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={onReject}>
          <Icons.X className="w-3 h-3 mr-1.5" />
          Reject
        </Button>
      </div>
    </>
  );
}

function TriggerButton({ fieldName, panelState, onClick }: {
  fieldName: string; panelState: PanelState; onClick: () => void;
}) {
  const isActive = panelState !== 'closed';
  return (
    <button
      type="button"
      onClick={onClick}
      title={`Regenerate ${fieldName} with AI`}
      aria-label={`Regenerate ${fieldName} with AI`}
      aria-expanded={isActive}
      className={[
        'relative inline-flex items-center gap-1 text-xs transition-colors ml-2 flex-shrink-0 rounded-md px-1 py-0.5',
        // Invisible ~40px hit area around the small sparkle, for fingers.
        'before:absolute before:-inset-2.5',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70',
        isActive
          ? 'text-amber-200 bg-amber-400/[0.12]'
          : 'text-amber-300 hover:text-amber-200 hover:bg-amber-400/[0.08]',
      ].join(' ')}
    >
      {panelState === 'loading' ? (
        <Icons.Loader className="w-3.5 h-3.5 animate-spin" />
      ) : (
        <Icons.Sparkles className="w-3.5 h-3.5" />
      )}
    </button>
  );
}

/**
 * A per-field AI regeneration button with a preview/accept/reject workflow.
 *
 * Renders as a small gold sparkle button inline with the field label.
 * When clicked, a panel appears below the button (absolute positioned, z-50)
 * with an optional tweak input, regenerate trigger, and accept/reject preview.
 *
 * Layout: the trigger button is inline in the label row; the panel overlays
 * the content below using absolute positioning to avoid disrupting layout.
 * The panel is never wider than the screen, and when the trigger sits near
 * the right edge (a phone) it slides left so it never overflows the viewport
 * — an overflowing absolute panel widens the scroll area and shifts the
 * whole editor sideways.
 */
export const RegenerateButton: React.FC<RegenerateButtonProps> = ({
  entityId,
  fieldName,
  currentValue,
  entityType,
  entityContext,
  onRegenerate,
  isMockMode,
  campaignContext,
}) => {
  const [panelState, setPanelState] = useState<PanelState>('closed');
  const [tweakInstruction, setTweakInstruction] = useState('');
  const [previewValue, setPreviewValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { wrapperRef, panelRef, panelShift } = usePanelPosition(panelState);
  // One request at a time: closing the panel, a new regeneration, another record or unmount
  // aborts the one in flight, and its late answer resolves as `cancelled` (never applied).
  const request = useAiRequest<string>();
  const { cancel } = request;

  // Close panel on outside click
  useEffect(() => {
    if (panelState === 'closed') return;
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        handleClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [panelState]);

  const handleClose = () => {
    cancel();
    setPanelState('closed');
    setTweakInstruction('');
    setPreviewValue('');
    setError(null);
  };

  const handleTriggerClick = () => {
    if (panelState !== 'closed') {
      handleClose();
    } else {
      setPanelState('expanded');
      setError(null);
    }
  };

  const activeCampaignId = useSyncExternalStore(
    campaignService.subscribe,
    () => campaignService.getState().activeCampaignId,
  );
  const recordKey = `${activeCampaignId ?? ''}:${entityId}`;

  // Another record, or a campaign copy holding the same id: whatever the panel holds is the
  // previous record's.
  const shownRecordRef = useRef(recordKey);
  useLayoutEffect(() => {
    if (shownRecordRef.current === recordKey) return;
    shownRecordRef.current = recordKey;
    cancel();
    setPanelState('closed');
    setTweakInstruction('');
    setPreviewValue('');
    setError(null);
  }, [recordKey, cancel]);

  const handleCancelLoading = () => {
    cancel();
    setPanelState('expanded');
  };

  const handleRegenerate = async () => {
    setPanelState('loading');
    setError(null);

    const outcome = await request.run((signal) =>
      regenerateField({
        fieldName, currentValue, entityType, entityContext, isMockMode, campaignContext,
        instruction: tweakInstruction,
        signal,
      }));

    // The panel was closed, another regeneration started, the record changed or the button
    // unmounted while awaiting: the answer is stale.
    if (outcome.status === 'cancelled') return;
    if (outcome.status === 'error') {
      console.error('[RegenerateButton] Generation failed:', outcome.error);
      setError('Generation failed. Please try again.');
      setPanelState('expanded');
      return;
    }
    setPreviewValue(outcome.data);
    setPanelState('preview');
  };

  const handleAccept = () => {
    onRegenerate(previewValue);
    handleClose();
  };

  const isActive = panelState !== 'closed';
  useKeepRecordLayout(isActive);

  return (
    <div ref={wrapperRef} className="relative inline-flex">
      {/* Trigger button — always visible inline with field label */}
      <TriggerButton fieldName={fieldName} panelState={panelState} onClick={handleTriggerClick} />

      {/* Expanded panel — absolute positioned below the trigger, overlays content */}
      {isActive && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={`Regenerate ${fieldName} options`}
          aria-modal="false"
          className="absolute left-0 top-full mt-1.5 z-50 w-[min(24rem,calc(100vw-1.5rem))] rounded-xl border border-white/10 bg-slate-900 p-3 shadow-float space-y-2.5"
          style={{ transform: panelShift ? `translateX(${panelShift}px)` : undefined }}
          onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              handleClose();
            }
          }}
        >
          <PanelHeader panelState={panelState} fieldName={fieldName} onClose={handleClose} />

          {/* Error message */}
          {error && (
            <p role="alert" className="text-xs text-red-200 bg-red-500/10 border border-red-400/30 rounded-lg px-2.5 py-1.5">
              {error}
            </p>
          )}

          {/* Loading: visible Cancel action */}
          {panelState === 'loading' && (
            <WaitingRow fieldName={fieldName} onCancel={handleCancelLoading} />
          )}
          {panelState === 'expanded' && (
            <TweakForm
              fieldName={fieldName}
              value={tweakInstruction}
              onChange={setTweakInstruction}
              onSubmit={() => void handleRegenerate()}
              onClose={handleClose}
            />
          )}
          {panelState === 'preview' && (
            <PreviewReview value={previewValue} onAccept={handleAccept} onReject={handleClose} />
          )}
        </div>
      )}
    </div>
  );
};
