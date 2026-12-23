/**
 * Shown instead of any editor when a PC carries a `mechanicalBuild` that `readBuild` cannot read
 * (another version's format, or damaged). The legacy editor would show blank statistics for such a
 * PC and invite edits over the real ones, so the page says what happened, changes nothing, and
 * leaves the character deletable.
 */
import React, { useState } from 'react';
import type { PlayerCharacter } from '../../../types/index';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { UNNAMED_CHARACTER } from '@/utils/characterNames';
import { Icons } from '../../common/Icons';
import { Button } from '../../common/Button';
import { PageHeader } from '../../common/PageHeader';
import { characterNameOf } from './sheetParts';
import { ReimportSheetDialog, type ReimportSheetStore } from './ReimportSheetDialog';
import type { PdfOutcome, ReadPdfPages } from '../../generators/manifestImport/readPdfFile';

export interface UnreadableBuildNoticeProps {
  pc: PlayerCharacter;
  documentId?: string;
  onUpdate?: (id: string, updatedData: Partial<PlayerCharacter>) => void;
  onDelete: (id: string) => void;
  readPdfPages?: ReadPdfPages;
  importPdf?: (file: File, signal?: AbortSignal) => Promise<PdfOutcome>;
  reimportStore?: ReimportSheetStore;
}

export const UnreadableBuildNotice: React.FC<UnreadableBuildNoticeProps> = ({
  pc,
  documentId,
  onUpdate,
  onDelete,
  readPdfPages,
  importPdf,
  reimportStore,
}) => {
  const { confirm } = useConfirmDialog();
  const [reimportOpen, setReimportOpen] = useState(false);
  const name = characterNameOf(pc);

  const handleDelete = async () => {
    const confirmed = await confirm(
      'Delete Character',
      `Are you sure you want to delete ${name || pc.playerName || 'this character'}?`,
      { variant: 'danger' },
    );
    if (confirmed) onDelete(pc.id);
  };

  return (
    <div className="p-6 md:p-8 h-full overflow-y-auto custom-scrollbar space-y-6 animate-fade-in">
      <PageHeader
        eyebrow="Player character"
        icon="PlayerCharacters"
        title={name || UNNAMED_CHARACTER}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            {onUpdate ? (
              <Button variant="secondary" size="sm" onClick={() => setReimportOpen(true)}>
                <Icons.Advanced className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                Update / Level Up Sheet
              </Button>
            ) : null}
            <Button variant="danger" size="sm" onClick={handleDelete}>
              <Icons.Trash className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
              Delete Character
            </Button>
          </div>
        )}
      />
      <div role="alert" className="surface-card max-w-2xl rounded-xl border border-amber-300/25 p-4 md:p-5">
        <h2 className="font-serif text-lg font-semibold text-amber-100">This character&rsquo;s 5.5e sheet can&rsquo;t be read</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">
          The character is saved with a 5.5e sheet that this version of the page does not understand. It may come from a
          newer version, or it may be damaged. The sheet has not been changed or deleted, and it is not shown here so
          that nothing can overwrite it by mistake.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          You can re-import a current D&amp;D Beyond 5.5e PDF above or delete the character.
        </p>
      </div>
      {onUpdate ? (
        <ReimportSheetDialog
          isOpen={reimportOpen}
          pc={pc}
          documentId={documentId}
          onClose={() => setReimportOpen(false)}
          onUpdate={onUpdate}
          readPdfPages={readPdfPages}
          importPdf={importPdf}
          store={reimportStore}
        />
      ) : null}
    </div>
  );
};
