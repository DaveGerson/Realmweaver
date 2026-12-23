
import React, { createContext, useContext, useState } from 'react';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { useDashboardCreationWorkspace } from './DashboardCreationWorkspace';

interface EntityCreationPanelProps {
  /** Entity type label used in the draft and quick-generation guidance. */
  entityLabel: string;
  /** The AI chat-based creation panel (EntityChatGenerator) */
  chatPanel: React.ReactNode;
  /** The form-based generator component */
  formPanel: React.ReactNode;
  /** Initial mode; defaults to 'chat' */
  defaultMode?: 'chat' | 'form';
}

/**
 * True for anything rendered inside an `EntityCreationPanel`. The panel owns
 * the mode heading and switch, so a `QuickGeneratorForm` renders without a
 * second header or an inner chat button.
 */
const CreationPanelContext = createContext(false);

/** Whether the caller is rendered inside an `EntityCreationPanel`. */
export const useInCreationPanel = (): boolean => useContext(CreationPanelContext);

/**
 * Shared chat-vs-form creation mode toggle used by entity dashboards.
 *
 * Chat mode is a fixed-height box from `md` up — the chat column and the draft
 * preview scroll inside it, so the message input stays pinned in view — and a
 * naturally growing stack on a phone.
 *
 * Usage:
 *   <EntityCreationPanel
 *     entityLabel="NPC"
 *     chatPanel={<EntityChatGenerator ... />}
 *     formPanel={<NpcGenerator ... />}
 *   />
 */
export const EntityCreationPanel: React.FC<EntityCreationPanelProps> = ({
  entityLabel,
  chatPanel,
  formPanel,
  defaultMode = 'chat',
}) => {
  const [creationMode, setCreationMode] = useState<'chat' | 'form'>(defaultMode);
  const workspace = useDashboardCreationWorkspace();
  const isBusy = workspace?.isBusy ?? false;

  return (
    <CreationPanelContext.Provider value={true}>
      <div className="space-y-5">
        {/* Mode toggle header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.07] pb-4">
          <div className="min-w-0 space-y-1">
            <h2 className="font-serif text-lg font-semibold text-slate-50">
              {creationMode === 'chat' ? 'Chat draft' : 'Quick generation'}
            </h2>
            {creationMode === 'chat' && (
              <p className="max-w-2xl text-sm leading-relaxed text-slate-400">
                Draft — not saved. Create the {entityLabel.toLowerCase()} when you are ready.
              </p>
            )}
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="min-h-10 sm:min-h-0"
            disabled={isBusy}
            onClick={() => setCreationMode(creationMode === 'chat' ? 'form' : 'chat')}
          >
            {creationMode === 'chat' ? (
              <>
                <Icons.FileText className="w-4 h-4 mr-2" />
                Use quick generation
              </>
            ) : (
              <>
                <Icons.Chat className="w-4 h-4 mr-2" />
                Use chat draft
              </>
            )}
          </Button>
        </div>

        {/* Keep both idle modes mounted so switching or returning preserves the draft and prompt. */}
        <div
          hidden={creationMode !== 'chat'}
          data-creation-active-panel={creationMode === 'chat' ? 'true' : undefined}
          aria-label={`${entityLabel} chat draft`}
          className="overflow-hidden rounded-xl border border-white/[0.07] bg-slate-950/30 md:h-[min(72vh,720px)]"
        >
          {chatPanel}
        </div>
        <div
          hidden={creationMode !== 'form'}
          data-creation-active-panel={creationMode === 'form' ? 'true' : undefined}
          aria-label={`${entityLabel} quick generation`}
          className="relative"
        >
          {formPanel}
        </div>
      </div>
    </CreationPanelContext.Provider>
  );
};
