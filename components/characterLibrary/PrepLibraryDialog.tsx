import React, { useState, useSyncExternalStore } from 'react';
import { DialogShell } from '@/components/common/DialogShell';
import { DialogBody, DialogHeader, DialogPanel } from '@/components/common/DialogFrame';
import { inputBaseClasses } from '@/components/common/Textarea';
import {
  SavedCharacterSheetDialog,
  type SavedCharacterSheetDialogProps,
} from '@/components/dialogs/SavedCharacterSheetDialog';
import { campaignService } from '@/services/campaignService';
import { CharacterLibrary } from './CharacterLibrary';

/** Browse campaign sheets from the Party without leaving the open document. */
export function PrepLibraryDialog({ onClose }: { onClose: () => void }) {
  const { campaigns } = useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  const [query, setQuery] = useState('');
  const [edit, setEdit] = useState<Omit<SavedCharacterSheetDialogProps, 'onClose'> | null>(null);
  return (
    <>
      <DialogShell isOpen onClose={onClose} ariaLabel="Character library">
        <DialogPanel size="xl">
          <DialogHeader
            title="Character library"
            icon="PlayerCharacters"
            onClose={onClose}
            description="Browse campaign versions. Each sheet saves to the campaign named on its card."
          />
          <DialogBody>
            <label className="mb-4 block text-sm text-slate-200">
              Find a character
              <input
                type="search"
                className={inputBaseClasses + ' mt-2 min-h-11 w-full px-3'}
                placeholder="Name, system, class, species or campaign"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <CharacterLibrary
              campaigns={campaigns}
              query={query}
              onEdit={(documentId, pcId, initialSection) => setEdit({ documentId, pcId, initialSection })}
            />
          </DialogBody>
        </DialogPanel>
      </DialogShell>
      {edit && <SavedCharacterSheetDialog {...edit} onClose={() => setEdit(null)} />}
    </>
  );
}
