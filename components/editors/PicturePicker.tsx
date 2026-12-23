/** A record's picture: a small square portrait or crest, a button to choose one, and a way to remove it. */
import React, { useRef, useState } from 'react';
import { Button } from '@/components/common/Button';
import { CharacterPortraitAvatar } from '@/components/common/CharacterPortraitAvatar';
import { Icons } from '@/components/common/Icons';
import { campaignService } from '@/services/campaignService';
import { portraitFromFile } from '@/utils/portraitUrl';

interface PicturePickerProps {
  /** Whose picture it is: the initial is shown when there is none. */
  name: string;
  noun: 'portrait' | 'crest';
  url?: string;
  /** Bound to the record on screen when the file was picked, so a slow read never lands on the next one. */
  onChange: (url: string | undefined) => void;
}

export function PicturePicker({ name, noun, url, onChange }: PicturePickerProps) {
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const choose = async (file: File) => {
    setError('');
    const campaignId = campaignService.getState().activeCampaignId;
    try {
      const picture = await portraitFromFile(file);
      // Another table's copy of this campaign can hold a record with the same id.
      if (campaignService.getState().activeCampaignId === campaignId) onChange(picture);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'This picture could not be used.');
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        <CharacterPortraitAvatar name={name} portraitUrl={url} size="md" />
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label={`Choose a ${noun} picture`}
          className="hidden"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void choose(file);
          }}
        />
        <Button variant="secondary" size="sm" onClick={() => input.current?.click()}>
          <Icons.Edit className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {url ? `Change ${noun}` : `Add a ${noun}`}
        </Button>
        {url && (
          <Button variant="ghost" size="sm" onClick={() => onChange(undefined)}>
            Remove {noun}
          </Button>
        )}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
    </div>
  );
}
