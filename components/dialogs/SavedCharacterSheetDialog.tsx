import type { SheetSection } from '@/components/characterLibrary/catalog';
import React, { useCallback, useSyncExternalStore } from 'react';
import { DialogShell } from '@/components/common/DialogShell';
import { DialogBody, DialogFooter, DialogHeader, DialogPanel } from '@/components/common/DialogFrame';
import { Button } from '@/components/common/Button';
import { ReimportSheetDialog } from '@/components/editors/characterSheet/ReimportSheetDialog';
import { PlayerCharacterEditor } from '@/components/editors/PlayerCharacterEditor';
import { campaignService } from '@/services/campaignService';
import type { PlayerCharacter } from '@/types/index';
import { characterName } from '@/utils/characterNames';

export type SavedCharacterStore = Pick<typeof campaignService,
  'subscribe' | 'getState' | 'inDocument' | 'updatePlayerCharacter'>;

export interface SavedCharacterSheetDialogProps {
  documentId: string;
  pcId: string;
  initialSection?: SheetSection;
  onClose: () => void;
  store?: SavedCharacterStore;
}

/** Edit one saved character without changing which campaign is open. */
export const SavedCharacterSheetDialog: React.FC<SavedCharacterSheetDialogProps> = ({
  documentId, pcId, initialSection, onClose, store = campaignService,
}) => {
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const campaign = state.campaigns.find(document => document.id === documentId);
  const pc = campaign?.playerCharacters.find(character => character.id === pcId);
  const update = useCallback((id: string, patch: Partial<PlayerCharacter>) => {
    store.inDocument(documentId, () => store.updatePlayerCharacter(id, patch));
  }, [store, documentId]);
  const close = () => {
    // Blur-backed story/legacy fields commit before the sheet's draft flushes on unmount.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    onClose();
  };
  if (pc && initialSection === 'audit') {
    return <ReimportSheetDialog isOpen compareOnly pc={pc} documentId={documentId} onUpdate={update} onClose={close} store={store} />;
  }
  return (
    <DialogShell isOpen onClose={close} ariaLabel={pc ? `Edit sheet: ${characterName(pc)}` : 'Character sheet unavailable'}>
      <DialogPanel size="xl">
        <DialogHeader icon="PlayerCharacters" eyebrow={campaign?.title || 'Saved character'}
          title={pc ? characterName(pc) : 'Character sheet unavailable'} onClose={close}
          closeLabel="Close character sheet" description="Changes save to this character. The open campaign stays open." />
        <DialogBody className="p-0 sm:p-0">
          {pc ? <PlayerCharacterEditor key={`${documentId}:${pcId}`} pc={pc} documentId={documentId} initialSection={initialSection}
            embedded onUpdate={update} onDelete={() => {}} />
            : <p role="status" className="p-5 text-sm text-slate-300">This character is no longer available in the selected campaign.</p>}
        </DialogBody>
        <DialogFooter>
          <p className="mr-auto text-xs text-slate-400">Edits save automatically.</p>
          <Button onClick={close}>Done</Button>
        </DialogFooter>
      </DialogPanel>
    </DialogShell>
  );
};
