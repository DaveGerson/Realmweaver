import React, { createContext, useContext } from 'react';
import { Button } from './Button';
import { Icons } from './Icons';

export interface DashboardCreationWorkspaceValue {
  openWorkspace: () => void;
  reportBusy: (busy: boolean) => void;
  isBusy: boolean;
  /** The creator stays mounted while its collection is visible. */
  isOpen?: boolean;
}

export const DashboardCreationWorkspaceContext = createContext<DashboardCreationWorkspaceValue | null>(null);

export const useDashboardCreationWorkspace = (): DashboardCreationWorkspaceValue | null =>
  useContext(DashboardCreationWorkspaceContext);

/** A direct first-create route used inside empty collection states. */
export const DashboardCreateShortcut: React.FC<{ label: string }> = ({ label }) => {
  const workspace = useDashboardCreationWorkspace();
  if (!workspace) return null;

  return (
    <Button variant="secondary" size="sm" onClick={workspace.openWorkspace} className="mt-4">
      <Icons.Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
      {label}
    </Button>
  );
};
