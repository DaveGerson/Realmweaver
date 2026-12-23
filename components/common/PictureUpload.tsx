/**
 * PictureUpload: one button that picks a picture on this device and keeps it (`services/pictureClient.ts`). The caller
 * saves the link it answers.
 *
 * An upload belongs to the record and the campaign open when the picture was picked: opening another record or campaign
 * meanwhile drops it, and nothing is saved.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAiRequest } from '@/hooks/useAiRequest';
import { campaignService } from '@/services/campaignService';
import { pictures } from '@/services/pictureClient';
import { pictureWasKept } from '@/utils/picturesKept';
import { Button } from './Button';
import { Icons } from './Icons';
import { TextButton } from './page';
import { useKeepRecordLayout } from './RecordLayout';

interface PictureUploadProps {
  /** The record the picture is for: editors are not remounted when another one opens. */
  recordId: string;
  /** What the button says ("Upload a portrait"). */
  label: string;
  /** What it is for, where a page has several of these buttons: read out after the words on it. */
  about?: string;
  /** Saves the picture's link on the record. */
  onSaved: (url: string) => void;
  /** `page` on the illustrated page: words, no box and no icon. */
  look?: 'classic' | 'page';
  /** The picture is a place's, which may be a map: it is kept larger. */
  forPlace?: boolean;
  /** The button is a list's "add" control, where the keyboard lands when a row goes (`useRows`). */
  addsRow?: boolean;
  disabled?: boolean;
}

const ACCEPT = 'image/png,image/jpeg,image/webp';
const NOT_SAVED = 'The picture could not be saved. Try again.';
const openDocument = () => campaignService.getState().activeCampaignId;

function usePictureUpload({ recordId, onSaved, forPlace }: Pick<PictureUploadProps, 'recordId' | 'onSaved' | 'forPlace'>) {
  const { run, cancel, isLoading } = useAiRequest<string>();
  const [problem, setProblem] = useState('');
  useKeepRecordLayout(isLoading);

  // The record may have changed while the picture was on its way: save with the newest callback.
  const save = useRef(onSaved);
  useLayoutEffect(() => {
    save.current = onSaved;
  });
  useEffect(() => {
    cancel();
    setProblem('');
  }, [recordId, cancel]);

  const upload = async (file: File | undefined) => {
    if (!file || isLoading) return;
    setProblem('');
    const docId = openDocument();
    const outcome = await run((signal) => (forPlace ? pictures.keepPlacePicture(file, signal) : pictures.keepPortrait(file)));
    // Two groups on the same campaign can share record ids, so the same id can now be another campaign's record.
    if (outcome.status === 'cancelled' || openDocument() !== docId) return;
    if (outcome.status === 'error') {
      setProblem(outcome.error instanceof Error ? outcome.error.message : NOT_SAVED);
    } else {
      pictureWasKept();
      save.current(outcome.data);
    }
  };

  return { upload, saving: isLoading, problem };
}

/** A button that uploads one picture, and what went wrong beside it. */
export const PictureUpload: React.FC<PictureUploadProps> = ({
  recordId, label, about, onSaved, look = 'classic', forPlace, addsRow, disabled,
}) => {
  const input = useRef<HTMLInputElement>(null);
  const { upload, saving, problem } = usePictureUpload({ recordId, onSaved, forPlace });
  const pick = () => input.current?.click();
  const words = saving ? 'Saving the picture…' : label;
  const blocked = disabled || saving;
  const named = (text: string) => (about ? `${text}: ${about}` : text);
  return (
    <div>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        aria-label={`${named(label)}: picture file`}
        hidden
        disabled={blocked}
        onChange={(event) => {
          void upload(event.target.files?.[0]);
          event.target.value = ''; // the same file can be picked again
        }}
      />
      {look === 'page' ? (
        <TextButton underline aria-label={about && named(words)} aria-disabled={blocked} data-row-add={addsRow} onClick={pick}>{words}</TextButton>
      ) : (
        <Button type="button" size="sm" variant="secondary" aria-label={about && named(words)} disabled={blocked} data-row-add={addsRow} onClick={pick}>
          <Icons.FileUp className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {words}
        </Button>
      )}
      {problem && (
        <p role="alert" className={look === 'page' ? 'rw-label text-rw-ink' : 'mt-1.5 text-xs text-rose-200'}>{problem}</p>
      )}
    </div>
  );
};
