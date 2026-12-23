
import React, { useEffect, useRef } from 'react';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { inputBaseClasses } from '../common/Textarea';
import { quietChipClasses } from '../common/fieldStyles';
import type { ChatMessage } from '../../types/index';
import { LocalDraftFieldCommitContext } from '../../hooks/useDebouncedFieldCommit';
import { entityTypeLabel, useEntityDraftChat, type ChatEntityType } from './useEntityDraftChat';

interface EntityChatGeneratorProps {
  entityType: ChatEntityType;
  onEntityCreated: (data: any) => void;
  renderPreview: (data: any, onUpdate: (data: any) => void) => React.ReactNode;
  initialData: any;
  isMockMode: boolean;
  campaignContext?: string;
  promptChips?: string[];
}

/** Small caps label for the two column headers. */
const COLUMN_LABEL = 'text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400';

/** One-tap messages: the AI's own suggestions, or the generator's starting ideas. */
function PromptChips({ chips, disabled, onSend }: {
  chips?: string[]; disabled: boolean; onSend: (text: string) => void;
}) {
  if (!chips?.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {chips.map((chip, i) => (
        <button
          key={i}
          type="button"
          onClick={() => onSend(chip)}
          disabled={disabled}
          className={quietChipClasses}
        >
          {chip}
        </button>
      ))}
    </div>
  );
}

/** The other party's lines are prose on the page; the GM's are gold-tinted bubbles (design-system §7). */
function ChatLine({ msg, disabled, onSend }: {
  msg: ChatMessage; disabled: boolean; onSend: (text: string) => void;
}) {
  if (msg.role === 'user') {
    return (
      <div className="flex justify-end">
        <p className="max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-md border border-amber-300/25 bg-amber-400/[0.12] px-3.5 py-2 text-sm leading-relaxed text-amber-50">
          {msg.text}
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-2.5">
      <p className="whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-slate-200">
        {msg.text}
      </p>
      <PromptChips chips={msg.suggestions} disabled={disabled} onSend={onSend} />
    </div>
  );
}

function ThinkingRow({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="flex items-center gap-3">
      <span role="status" aria-label="Thinking" className="flex items-center gap-1.5 py-2">
        {[0, 1, 2].map(i => (
          <span
            key={i}
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-amber-300 animate-ember"
            style={{ animationDelay: `${i * 0.3}s` }}
          />
        ))}
      </span>
      <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
    </div>
  );
}

/**
 * The messages. Capped on a phone so the input below stays close; from md up
 * the list fills the column and scrolls on its own.
 */
function MessageList({ history, isLoading, onSend, onCancel }: {
  history: ChatMessage[]; isLoading: boolean; onSend: (text: string) => void; onCancel: () => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  // Scroll the message list (only it) to the newest message. Not
  // scrollIntoView: that also scrolls every scrollable ancestor, so a panel
  // that mounts below the fold dragged the whole dashboard down to it.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTo?.({ top: list.scrollHeight, behavior: 'smooth' });
  }, [history]);

  return (
    <div ref={listRef} className="custom-scrollbar max-h-[26rem] min-h-[10rem] flex-1 space-y-5 overflow-y-auto px-4 py-4 md:max-h-none md:min-h-0">
      {history.map(msg => <ChatLine key={msg.id} msg={msg} disabled={isLoading} onSend={onSend} />)}
      {isLoading && <ThinkingRow onCancel={onCancel} />}
    </div>
  );
}

/** Pinned to the bottom of the chat column. */
function Composer({ input, onInput, isLoading, promptChips, onSend }: {
  input: string; onInput: (text: string) => void; isLoading: boolean; promptChips?: string[]; onSend: (text: string) => void;
}) {
  return (
    <div className="flex-shrink-0 space-y-2.5 border-t border-white/[0.06] px-4 py-3">
      <PromptChips chips={promptChips} disabled={isLoading} onSend={onSend} />
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => onInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && onSend(input)}
          placeholder="Type a message..."
          aria-label="Message"
          data-creation-first-field="true"
          className={`${inputBaseClasses} min-h-10 min-w-0 flex-1 px-3 py-2 text-sm`}
          disabled={isLoading}
        />
        <Button
          type="button"
          variant="secondary"
          onClick={() => onSend(input)}
          disabled={isLoading || !input.trim()}
          aria-label="Send"
          title="Send"
          className="h-10 w-10 flex-shrink-0 px-0"
        >
          <Icons.Send className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

/**
 * Chat-driven creation: a conversation on the left, the live draft (the
 * entity's own editor, in preview mode) on the right.
 *
 * Frameless by design — the host supplies the box (`EntityCreationPanel`, or
 * the "Conversational Creator" dialog in `QuickGeneratorForm`). From `md` up
 * the two columns sit side by side at the host's height and each scrolls on
 * its own, with the message input pinned to the bottom of the chat column;
 * on a phone they stack and grow naturally.
 */
export const EntityChatGenerator: React.FC<EntityChatGeneratorProps> = ({
  entityType,
  onEntityCreated,
  renderPreview,
  initialData,
  isMockMode,
  campaignContext,
  promptChips,
}) => {
  const chat = useEntityDraftChat({ entityType, initialData, isMockMode, campaignContext });
  const handleSend = (text: string) => void chat.send(text);

  return (
    <div className="flex flex-col md:h-full md:flex-row">
      {/* Chat Column */}
      <div className="flex min-h-0 flex-col border-b border-white/[0.06] md:w-[38%] md:min-w-[280px] md:max-w-[420px] md:flex-shrink-0 md:border-b-0 md:border-r">
        <div className="flex flex-shrink-0 items-center gap-2 border-b border-white/[0.06] px-4 py-3">
          <Icons.Chat className="h-3.5 w-3.5 text-amber-300/90" aria-hidden="true" />
          <span className={COLUMN_LABEL}>Chat Assistant</span>
        </div>
        <MessageList history={chat.history} isLoading={chat.isLoading} onSend={handleSend} onCancel={chat.stopWaiting} />
        <Composer
          input={chat.input} onInput={chat.setInput} isLoading={chat.isLoading}
          promptChips={promptChips} onSend={handleSend}
        />
      </div>

      {/* Preview Column — one quiet column: the draft's editor, unframed */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2">
          <div className="flex items-center gap-2">
            <Icons.Sparkles className="h-3.5 w-3.5 text-amber-300/90" aria-hidden="true" />
            <span className={COLUMN_LABEL}>Draft — not saved</span>
          </div>
          <Button size="sm" onClick={() => chat.finalize(onEntityCreated)} disabled={chat.isFinalizing || chat.isLoading} className="min-h-10 sm:min-h-0">
            <Icons.CheckCircle className="w-4 h-4 mr-2" /> Create {entityTypeLabel(entityType)}
          </Button>
        </div>
        <div className="custom-scrollbar relative min-h-0 flex-1 md:overflow-y-auto">
          <LocalDraftFieldCommitContext.Provider value={true}>
            {renderPreview(chat.draftData, chat.updateDraft)}
          </LocalDraftFieldCommitContext.Provider>
        </div>
      </div>
    </div>
  );
};
