import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { PageHeader } from '@/components/common/PageHeader';
import { DashboardCreationWorkspaceContext } from '@/components/common/DashboardCreationWorkspace';

interface DashboardFrameProps {
  /** Small caps above the title — the part of the campaign this lives in. */
  eyebrow: string;
  icon: keyof typeof Icons;
  title: string;
  description: string;
  /** Header action that opens the creation workspace, e.g. "Create an NPC". */
  createLabel: string;
  /** Optional writer-specific guidance, such as the party importer's paths. */
  createDescription?: string;
  /** Busy status for an operation that cannot be cancelled by its consumer. */
  busyMessage?: string;
  /** The searchable entity grid. It stays mounted while the workspace is open. */
  list: React.ReactNode;
  /** The `EntityCreationPanel` (chat ↔ form), mounted the first time Create is opened. */
  create: React.ReactNode;
}

/**
 * Shared collection and creation frame for the six AI-backed dashboards, the
 * party importer, and manual Plot/Note creators. The collection stays mounted so its query,
 * incremental-list window, and scroll position survive a writing visit.
 */
export const DashboardFrame: React.FC<DashboardFrameProps> = ({
  eyebrow,
  icon,
  title,
  description,
  createLabel,
  createDescription = 'Start a chat draft or switch to quick generation.',
  busyMessage = 'A request is running. Cancel it below before returning to the collection.',
  list,
  create,
}) => {
  const [isWorkspaceOpen, setIsWorkspaceOpen] = useState(false);
  const [hasOpenedWorkspace, setHasOpenedWorkspace] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const createButtonRef = useRef<HTMLButtonElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const collectionScrollTopRef = useRef(0);
  const wasWorkspaceOpenRef = useRef(false);

  const openWorkspace = useCallback(() => {
    collectionScrollTopRef.current = scrollContainerRef.current?.scrollTop ?? 0;
    setHasOpenedWorkspace(true);
    setIsWorkspaceOpen(true);
  }, []);
  const reportBusy = useCallback((busy: boolean) => setIsBusy(busy), []);
  const workspaceContext = useMemo(
    () => ({ openWorkspace, reportBusy, isBusy, isOpen: isWorkspaceOpen }),
    [openWorkspace, reportBusy, isBusy, isWorkspaceOpen],
  );

  const returnToCollection = useCallback(() => {
    if (isBusy) return;
    setIsWorkspaceOpen(false);
  }, [isBusy]);

  useEffect(() => {
    if (isWorkspaceOpen) {
      const timer = window.setTimeout(() => {
        if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
        scrollContainerRef.current
          ?.querySelector<HTMLElement>('[data-creation-active-panel="true"] [data-creation-first-field]')
          ?.focus({ preventScroll: true });
      }, 0);
      wasWorkspaceOpenRef.current = true;
      return () => window.clearTimeout(timer);
    }

    if (!wasWorkspaceOpenRef.current) return;
    const timer = window.setTimeout(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = collectionScrollTopRef.current;
      }
      createButtonRef.current?.focus({ preventScroll: true });
    }, 0);
    wasWorkspaceOpenRef.current = false;
    return () => window.clearTimeout(timer);
  }, [isWorkspaceOpen, hasOpenedWorkspace]);

  return (
    <DashboardCreationWorkspaceContext.Provider value={workspaceContext}>
      <div ref={scrollContainerRef} data-dashboard-scroll-container="true" className="h-full overflow-y-auto custom-scrollbar p-4 animate-fade-in sm:p-6 md:p-10">
        <div hidden={isWorkspaceOpen}>
          <div className="mx-auto max-w-[1400px] space-y-8 sm:space-y-10">
            <PageHeader
              eyebrow={eyebrow}
              icon={icon}
              title={title}
              description={description}
              actions={
                <Button ref={createButtonRef} onClick={openWorkspace}>
                  <Icons.Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  {createLabel}
                </Button>
              }
            />
            {list}
          </div>
        </div>

        <div hidden={!isWorkspaceOpen}>
          {hasOpenedWorkspace && (
            <section aria-label={`${createLabel} workspace`} className="mx-auto max-w-[1400px] space-y-6 sm:space-y-8">
              <PageHeader
                eyebrow={title}
                icon={icon}
                title={createLabel}
                description={createDescription}
                actions={
                  <Button variant="secondary" onClick={returnToCollection} disabled={isBusy}>
                    <Icons.ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    Back to {title}
                  </Button>
                }
              />
              {isBusy && (
                <p role="status" className="text-sm text-slate-400">{busyMessage}</p>
              )}
              <div>
                {create}
              </div>
            </section>
          )}
        </div>
      </div>
    </DashboardCreationWorkspaceContext.Provider>
  );
};
