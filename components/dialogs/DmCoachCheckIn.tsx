
import React, { useEffect, useRef, useState } from 'react';
import type { Campaign } from '../../types/index';
import { generateCheckInQuestions } from '../../services/aiService';
import { buildCampaignContext } from '../../services/contextBuilder';
import { useAiRequest } from '../../hooks/useAiRequest';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { CancelRequestButton } from './CancelRequestButton';

/**
 * Table Pulse (lazy-dm-research.md §4.3) — the "Ask the Table" tab body for
 * `DmCoach.tsx`. Split into its own file rather than grown inline so
 * `DmCoach.tsx` stays a thin tab host (tab wiring only) and this panel can be
 * rendered and tested on its own.
 *
 * Zero-prompt by construction (docs/design/lazy-dm-lens.md §5 — no crafted
 * prompt as the entry point): there is no text box here, typed or otherwise.
 * One button produces 4-5 short between-session questions the DM can copy
 * and send to their players. When the roster has any recorded
 * `PlayerCharacter.playerFlags` (Table Pulse's own editor field),
 * `generateCheckInQuestions` reads them straight off `campaign` and folds
 * them into the prompt — this component only has to hand the campaign over.
 *
 * Matches the rest of `DmCoach.tsx` today: results are copy-only. Nothing
 * here calls `campaignService.addAutoEvent` — the dialog's other tools don't
 * auto-log their output either (see `App.tsx`'s comment on `onSendToNotes`),
 * so this tool doesn't invent a new precedent.
 */

interface CheckInPanelProps {
  campaign: Campaign;
  isMockMode: boolean;
}

export const CheckInPanel: React.FC<CheckInPanelProps> = ({ campaign, isMockMode }) => {
  const [questions, setQuestions] = useState<string[] | null>(null);
  const request = useAiRequest<string[]>();
  const generateRef = useRef<HTMLButtonElement>(null);
  const error = request.error ? 'Failed to get a response from the AI. Please try again.' : null;

  const handleGenerate = async () => {
    const campaignContext = buildCampaignContext({
      variant: 'coach',
      campaign,
      activeSceneId: campaign.activeSceneId,
      activeSessionId: campaign.activeSessionId,
      maxTokenEstimate: 2000,
    });

    const outcome = await request.run((signal) =>
      generateCheckInQuestions({ campaign, campaignContext }, isMockMode, signal),
    );
    if (outcome.status === 'success') {
      setQuestions(outcome.data);
    } else if (outcome.status === 'error') {
      console.error(outcome.error);
    }
  };

  return (
    <div className="custom-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4">
      <div className="space-y-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-50">Ask the Table</h3>
          <p className="mt-0.5 text-sm leading-relaxed text-slate-400">Get a few warm questions worth sending your players between sessions — you don't have to come up with your own.</p>
        </div>

        {error && (
          <div className="flex items-start gap-3 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-red-200">
            <Icons.AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm leading-snug">{error}</p>
            </div>
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={handleGenerate}
              disabled={request.isLoading}
              className="flex-shrink-0 text-xs"
            >
              Try Again
            </Button>
          </div>
        )}

        <div className="flex items-center gap-2">
          <Button ref={generateRef} onClick={handleGenerate} disabled={request.isLoading} className="flex-1">
            {request.isLoading ? (
              <><Icons.Coach className="mr-2 h-4 w-4 animate-ember" /> Generating...</>
            ) : (
              <><Icons.Chat className="mr-2 h-4 w-4" /> Generate</>
            )}
          </Button>
          {request.isLoading && (
            <CancelRequestButton onCancel={request.cancel} focusAfter={generateRef} className="flex-shrink-0" />
          )}
        </div>
      </div>

      {questions && questions.length > 0 && (
        <div className="mt-6">
          <CheckInQuestionsList questions={questions} />
        </div>
      )}
    </div>
  );
};

const CheckInQuestionsList: React.FC<{ questions: string[] }> = ({ questions }) => {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [hasCopiedAll, setHasCopiedAll] = useState(false);

  // A "Copied" mark clears after 2 s; a list that goes first (the dialog closed, the tab
  // switched) takes its timers with it, so none fires on a list that is gone.
  const clearTimers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const listMounted = useRef(false);
  useEffect(() => {
    listMounted.current = true;
    const pending = clearTimers.current;
    return () => {
      listMounted.current = false;
      pending.forEach((id) => clearTimeout(id));
      pending.clear();
    };
  }, []);
  const clearAfter = (clear: () => void) => {
    if (!listMounted.current) return;
    const id = setTimeout(() => {
      clearTimers.current.delete(id);
      clear();
    }, 2000);
    clearTimers.current.add(id);
  };

  const handleCopyLine = (line: string, index: number) => {
    if (!navigator.clipboard?.writeText) return;
    navigator.clipboard.writeText(line)
      .then(() => {
        setCopiedIndex(index);
        clearAfter(() => setCopiedIndex(current => (current === index ? null : current)));
      })
      .catch(() => { /* copy failed silently; no success state shown */ });
  };

  const handleCopyAll = () => {
    if (!navigator.clipboard?.writeText) return;
    navigator.clipboard.writeText(questions.join('\n'))
      .then(() => {
        setHasCopiedAll(true);
        clearAfter(() => setHasCopiedAll(false));
      })
      .catch(() => { /* copy failed silently; no success state shown */ });
  };

  return (
    <div className="surface-inset space-y-3 rounded-xl p-4">
      <ul className="divide-y divide-white/[0.05]">
        {questions.map((question, index) => (
          <li key={index} className="flex items-start justify-between gap-2 py-2 first:pt-0 last:pb-0">
            <span className="flex-1 font-serif text-[15px] leading-relaxed text-slate-100">{question}</span>
            <Button
              variant="icon"
              onClick={() => handleCopyLine(question, index)}
              className="h-9 w-9 flex-shrink-0 rounded-lg p-0 text-slate-400 hover:bg-white/[0.07] hover:text-slate-100"
              aria-label={`Copy question: ${question}`}
            >
              {copiedIndex === index ? <Icons.Check className="h-4 w-4 text-emerald-300" /> : <Icons.Clipboard className="h-4 w-4" />}
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" size="sm" onClick={handleCopyAll} className="w-full">
        {hasCopiedAll ? (
          <><Icons.Check className="mr-1.5 h-3.5 w-3.5 text-emerald-300" /> Copied All</>
        ) : (
          <><Icons.Clipboard className="mr-1.5 h-3.5 w-3.5" /> Copy All</>
        )}
      </Button>
    </div>
  );
};
