/**
 * What the live session's twist tools (Complicate This, GM Intrusion and the dormant shelf) show: the wait, what went
 * wrong, and the twist itself. The card also keeps what the GM does with it: Use It logs it, and "Party learned this"
 * records the lead it spent. A tool holds only its own twist, says how to ask for another, and drops it on Close.
 */
import React from 'react';
import { twMerge } from 'tailwind-merge';
import { Button } from '@/components/common/Button';
import { Icons } from '@/components/common/Icons';
import { LoadingState } from '@/components/common/LoadingState';
import { CancelRequestButton } from '@/components/dialogs/CancelRequestButton';
import { RECORD_REFUSED_TOAST } from '@/components/tools/SecretsTracker';
import { useOptionalToast } from '@/hooks/useToast';
import { campaignService } from '@/services/campaignService';

const KINDS = {
  complication: { heading: 'Complication', Icon: Icons.Zap },
  intrusion: { heading: 'GM Intrusion', Icon: Icons.Sparkles },
};

/** A twist on screen, and what the GM has done with it. */
export interface Twist {
  words: string;
  /** The campaign it was made for: what the GM does with it is saved there, whichever campaign is open by then. */
  documentId: string;
  /** The lead it spent, when it spent one. */
  leadId?: string;
  /** The session whose running log took it. Set only once the line is there. */
  usedSessionId?: string;
  /** The party's learning of that lead is saved. */
  leadRecorded?: boolean;
}

/** The open campaign's session logs, or null when a row in them cannot be read: no write goes near those. */
function readableLogs() {
  const logs = campaignService.getActiveCampaign()?.sessionLogs;
  return Array.isArray(logs) && logs.every(log => log != null) ? logs : null;
}

/** Writes a twist to the live session's running log. Gives that session's id, or undefined when nothing was written. */
function logTwist({ documentId, words }: Twist, heading: string): string | undefined {
  return campaignService.inDocument(documentId, () => {
    const liveId = campaignService.getActiveCampaign()?.activeSessionId;
    const session = readableLogs()?.find(log => log.id === liveId);
    if (!session || (session.structuredNotes != null && !Array.isArray(session.structuredNotes))) return undefined;
    return campaignService.addAutoEvent('coach-used', `${heading}: ${words}`) ? session.id : undefined;
  });
}

/** Records the spent lead as learned in the session that used the twist. False when that session cannot take it. */
function recordLead({ documentId, leadId, usedSessionId }: Twist): boolean {
  if (!leadId || !usedSessionId) return false;
  return campaignService.inDocument(documentId, () => {
    // A deleted session must not turn this into something learned outside a session.
    if (!readableLogs()?.some(log => log.id === usedSessionId)) return false;
    return campaignService.recordPartyLearned(leadId, usedSessionId);
  });
}

interface TwistCardProps {
  kind: keyof typeof KINDS;
  twist: Twist;
  /** The twist once a press of Use It or "Party learned this" is saved. */
  onChange: (twist: Twist) => void;
  /** Use It's full name. Two tools' cards can be on screen at once. */
  useItName: string;
  another?: { name: string; onPress: () => void };
  /** Drops the card. What was logged stays logged. `focusAfter` finds the control of its tool that takes the focus. */
  close: { name: string; onPress: () => void; focusAfter: () => HTMLElement | null };
  /** What the twist was made from. */
  children?: React.ReactNode;
}

/**
 * Close waits until Enter is let go. Its tool takes the focus, and would read a held Enter as a new press: another paid
 * request.
 */
const closeOnEnterUp = {
  onKeyDown: (event: React.KeyboardEvent) => { if (event.key === 'Enter') event.preventDefault(); },
  onKeyUp: (event: React.KeyboardEvent<HTMLButtonElement>) => { if (event.key === 'Enter') event.currentTarget.click(); },
};

/** A twist to read out, with Close beside its heading, Use It under it and, where they apply, Another and "Party learned this". */
export const TwistCard: React.FC<TwistCardProps> = ({
  kind, twist, onChange, useItName, another, close, children,
}) => {
  const toast = useOptionalToast();
  const { heading, Icon } = KINDS[kind];

  const handleUseIt = () => {
    if (twist.usedSessionId) return;
    const usedSessionId = logTwist(twist, heading);
    if (usedSessionId) onChange({ ...twist, usedSessionId });
    else toast?.addToast(`Couldn't add this ${kind}: its session log is unavailable or unreadable.`, 'error');
  };

  const handleRecordLead = () => {
    if (twist.leadRecorded) return;
    if (recordLead(twist)) onChange({ ...twist, leadRecorded: true });
    else toast?.addToast(RECORD_REFUSED_TOAST, 'error');
  };

  const handleClose = (event: React.MouseEvent) => {
    // A key (detail 0) shows where the focus went. A pointer scrolls nothing: the tools would move under it.
    close.focusAfter()?.focus({ preventScroll: event.detail > 0 });
    close.onPress();
  };

  return (
    <div className="surface-page w-full rounded-xl p-3.5 space-y-2.5">
      <div className="flex items-center justify-between">
        <h4 className="text-[11px] font-semibold text-amber-300/90 uppercase tracking-[0.16em] flex items-center gap-1.5">
          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
          {heading}
        </h4>
        {/* A full-sized target that adds no height to the heading's line. */}
        <Button
          variant="icon"
          onClick={handleClose}
          {...closeOnEnterUp}
          aria-label={close.name}
          className="-my-3 -mr-2.5 h-10 w-10"
        >
          <Icons.X className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>
      <p className="font-serif text-[15px] text-slate-100 leading-relaxed">{twist.words}</p>
      {children}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <Button variant="secondary" size="sm" onClick={handleUseIt} aria-label={useItName} className="h-9">
          <Icons.Check className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
          Use It
        </Button>
        {another && (
          <Button variant="ghost" size="sm" onClick={another.onPress} aria-label={another.name} className="h-9">
            <Icons.RefreshCw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            Another
          </Button>
        )}
        {/* The tap records the experience without changing prepared text. */}
        {twist.leadId && twist.usedSessionId && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleRecordLead}
            disabled={twist.leadRecorded}
            title="Records in tonight's session log that the party learned this lead"
            className="h-9"
          >
            <Icons.Eye className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            {twist.leadRecorded ? 'Recorded as learned' : 'Party learned this'}
          </Button>
        )}
      </div>
      {twist.usedSessionId && <p className="text-[11px] text-green-300">Logged to the running log.</p>}
    </div>
  );
};

/** Why no twist came. */
export const TwistProblem: React.FC<{ message: string }> = ({ message }) => (
  <p role="alert" className="text-xs text-red-300 flex items-start gap-2">
    <Icons.AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" aria-hidden="true" />
    {message}
  </p>
);

interface TwistWaitProps {
  /** The tool that is working: two can be at once. */
  tool: string;
  label: string;
  onCancel: () => void;
  /** Takes the focus when Cancel goes away. */
  focusAfter: React.RefObject<HTMLButtonElement | null>;
  className?: string;
}

/** A twist on its way, with Cancel beside the words. */
export const TwistWait: React.FC<TwistWaitProps> = ({ tool, label, onCancel, focusAfter, className }) => (
  <div role="group" aria-label={tool}>
    <LoadingState
      size="inline"
      label={label}
      action={<CancelRequestButton onCancel={onCancel} focusAfter={focusAfter} />}
      // The words wrap in what the mark and Cancel leave: in this narrow column each would take a line of its own.
      className={twMerge('[&>span:nth-child(2)]:flex-1', className)}
    />
  </div>
);
