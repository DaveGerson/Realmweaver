/**
 * The picture at the head of a person's page, with "Add a portrait" under it: a picture from this device. The page's
 * foot puts back the picture it replaced or took away.
 */
import React, { useId, useRef } from 'react';
import { PictureUpload } from '@/components/common/PictureUpload';
import { TextButton } from '@/components/common/page';
import type { NPC, PlacePlateDrawing } from '@/types/index';
import { useRecordPicture } from '@/components/common/useRecordPicture';
import { RecordPlate } from '../record/RecordPlate';
import { usePutBackScope } from '../record/RecordPutBack';
import type { RecordDraft } from '../record/useRecordDraft';

interface NpcPortraitProps {
  draft: RecordDraft<NPC>;
  drawing?: PlacePlateDrawing;
  /** An unsaved draft has no record for a picture to belong to. */
  isDraftPreview: boolean;
}

/** A person's picture and how to change it. */
export const NpcPortrait: React.FC<NpcPortraitProps> = ({ draft, drawing, isDraftPreview }) => {
  const npc = draft.form;
  const offerKey = useId();
  const scope = usePutBackScope();
  const doors = useRef<HTMLDivElement>(null);
  const { url, missing, onError } = useRecordPicture(npc.portraitUrl);
  const image = url ? { src: url, alt: `${npc.name || 'Unnamed NPC'} portrait`, onError } : undefined;
  const hasPicture = Boolean(npc.portraitUrl);

  const change = (url: string | undefined) => {
    const { portraitUrl } = npc;
    draft.writeNow({ portraitUrl: url });
    if (hasPicture) {
      const restore = () => draft.writeNow({ portraitUrl });
      scope?.make({ key: offerKey, label: 'the last portrait', restore, inFoot: true });
    } else {
      scope?.withdraw(offerKey);
    }
  };
  const remove = () => {
    doors.current?.querySelector('button')?.focus(); // this button goes with the picture
    change(undefined);
  };

  return (
    <>
      <RecordPlate kind="person" name={npc.name} drawing={drawing} image={image} />
      {!isDraftPreview && (
        <div ref={doors} className="flex flex-wrap items-start gap-x-6 px-5 @min-[42rem]:px-8 @min-[52rem]:px-10 @min-[60rem]:px-0">
          <PictureUpload look="page" recordId={npc.id} label={hasPicture ? 'Change the portrait' : 'Add a portrait'} onSaved={change} />
          {hasPicture && <TextButton onClick={remove}>Remove the portrait</TextButton>}
          {missing && !url && <p role="status" className="rw-label basis-full">This picture is missing or can’t be read.</p>}
        </div>
      )}
    </>
  );
};
