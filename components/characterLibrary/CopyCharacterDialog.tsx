import React, { useState } from 'react';
import { DialogShell } from '@/components/common/DialogShell';
import { DialogBody, DialogFooter, DialogHeader, DialogPanel } from '@/components/common/DialogFrame';
import { Button } from '@/components/common/Button';
import { SheetSystemPicker, SYSTEM_FIELD, type SheetSystem } from '@/components/editors/SystemSheets';
import { campaignService } from '@/services/campaignService';
import { characterCoreId, extractCharacterCoreFromPc } from '@/utils/characterCore';
import { forkPortableCharacterForCampaign } from '@/utils/characterLibrary';
import { isNativeSystem } from '@/utils/nativeSheet';
import type { CharacterVersion, EditCharacter, LibraryDocument } from './catalog';

type CopyProps = {
  source: CharacterVersion;
  campaigns: readonly LibraryDocument[];
  onClose: () => void;
  onEdit: EditCharacter;
};

function saveCopy(source: CharacterVersion, destination: string, system: SheetSystem) {
  const { campaigns } = campaignService.getState();
  const from = campaigns.find((doc) => doc.id === source.doc.id);
  const to = campaigns.find((doc) => doc.id === destination);
  const pc = from?.playerCharacters.find((row) => row.id === source.pc.id);
  if (!from || !to || !pc) throw new Error('That character or campaign is no longer here.');
  const { pc: copy } = forkPortableCharacterForCampaign(
    { sourceCampaignId: from.id, sourceCampaignTitle: from.title, sourcePc: pc, core: extractCharacterCoreFromPc(pc) },
    { campaignId: destination, gameSystemId: system },
  );
  return campaignService.inDocument(destination, () => campaignService.createPlayerCharacter(copy));
}

function otherVersions(target: LibraryDocument | undefined, source: CharacterVersion) {
  return target?.playerCharacters.filter((pc) => characterCoreId(pc) === characterCoreId(source.pc)) ?? [];
}

/** The source and destination are explicit even when another campaign is open. */
export function CopyCharacterDialog({ source, campaigns, onClose, onEdit }: CopyProps) {
  const destinations = campaigns.filter((doc) => doc.id !== source.doc.id);
  const [destination, setDestination] = useState(destinations[0]?.id ?? '');
  const [system, setSystem] = useState<SheetSystem>(() =>
    isNativeSystem(source.systems[0]) ? source.systems[0] : 'dnd5e-2024',
  );
  const [error, setError] = useState('');
  const target = destinations.find((doc) => doc.id === destination);
  const existing = otherVersions(target, source);
  const duplicate = existing.length > 0;
  const create = () => {
    try {
      onEdit(destination, saveCopy(source, destination, system));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not copy this character.');
    }
  };
  return (
    <DialogShell isOpen ariaLabel="Copy to another campaign" onClose={onClose}>
      <DialogPanel size="md">
        <DialogHeader
          icon="PlayerCharacters"
          title={'Copy ' + source.name}
          eyebrow={source.doc.title}
          onClose={onClose}
          description="Keep the portrait, identity and story. Start fresh with this campaign’s own sheet, equipment, ties and resources."
        />
        <DialogBody className="space-y-4">
          <label className="block text-sm text-slate-200">
            Destination campaign
            <select
              className={SYSTEM_FIELD}
              value={target ? destination : ''}
              onChange={(event) => {
                setDestination(event.target.value);
                setError('');
              }}
            >
              {!target && (
                <option disabled value="">
                  Choose a campaign
                </option>
              )}
              {destinations.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title}
                </option>
              ))}
            </select>
          </label>
          {duplicate ? (
            <p role="status" className="text-sm text-amber-200">
              This campaign already has a version of this character. Open an existing sheet to add another system.
            </p>
          ) : (
            <SheetSystemPicker system={system} onChange={setSystem} />
          )}
          {error && (
            <p role="alert" className="text-sm text-red-200">
              {error}
            </p>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          {duplicate ? (
            existing.length === 1 && (
              <Button onClick={() => onEdit(destination, existing[0].id)}>Open existing sheet</Button>
            )
          ) : (
            <Button onClick={create} disabled={!target}>
              Create independent sheet
            </Button>
          )}
        </DialogFooter>
      </DialogPanel>
    </DialogShell>
  );
}
