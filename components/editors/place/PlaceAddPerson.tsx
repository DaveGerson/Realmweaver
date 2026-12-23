/**
 * "Add a person here": the place page's door to the AI writing an NPC who belongs in this
 * place (the form's "Generate NPC at this location"). `usePlaceAddPerson` keeps what it needs
 * and hands back the foot's link and the lines it opens under the foot: a ruled box with the
 * words the AI is given (ready to send, and the GM's to change), "Add them" and "Never mind";
 * then one line saying who was made, or that it failed.
 *
 * The person is created in the document that was open when the GM asked, whichever is open
 * when the answer arrives. A draft place that is not saved yet cannot take one: the foot says
 * so in place of the link.
 */
import React, { useEffect, useRef, useState } from 'react';
import { useKeepRecordLayout } from '@/components/common/RecordLayout';
import type { Location } from '@/types/index';
import { QuietLine, TextButton } from '@/components/common/page';
import { generateNpc } from '@/services/aiService';
import { campaignService } from '@/services/campaignService';
import { SMALL_AREA } from '../record/recordStyles';
import { composing } from '../record/RecordLine';

const DEFAULT_WORDS = 'Generate an NPC who frequents the selected location. They should feel at home there and have a reason to be there.';

interface AddPersonOptions {
  place: Location;
  isMockMode: boolean;
  campaignContext?: string;
  /** A draft that is not saved yet. */
  isDraftPreview: boolean;
}

export function usePlaceAddPerson({ place, isMockMode, campaignContext, isDraftPreview }: AddPersonOptions): { link: React.ReactNode; below: React.ReactNode } {
  const [asking, setAsking] = useState(false);
  const [words, setWords] = useState(DEFAULT_WORDS);
  const [writing, setWriting] = useState(false);
  useKeepRecordLayout(asking, writing);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const linkRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const back = useRef(false);

  // Another place in the same spot on the page: what was said here was about the last one.
  useEffect(() => {
    setAsking(false);
    setError(null);
    setMade(null);
  }, [place.id]);

  useEffect(() => {
    if (asking) boxRef.current?.querySelector<HTMLElement>('textarea')?.focus();
    else if (back.current) {
      back.current = false;
      linkRef.current?.focus();
    }
  }, [asking]);

  const close = () => {
    back.current = true;
    setAsking(false);
  };

  const write = async () => {
    const prompt = words.trim();
    if (!prompt || writing) return;
    close();
    setWriting(true);
    setError(null);
    setMade(null);
    const context = `${campaignContext || ''}\nCurrent Location: ${place.name}${place.description ? ` — ${place.description}` : ''}`.trim();
    // The answer belongs to the document open now, whichever is open when it arrives.
    const docId = campaignService.getState().activeCampaignId;
    try {
      const npc = await generateNpc(prompt, isMockMode, context, undefined);
      if (!docId) return;
      campaignService.inDocument(docId, () => campaignService.createNpc({ ...npc, factionId: undefined, relationships: [], history: [] }));
      // The new person is not linked into the place's record, so the page says where to find them.
      setMade(`Created ${npc.name} — find them in the NPCs dashboard.`);
    } catch (err) {
      console.error('Failed to generate NPC at location:', err);
      setError('Failed to generate NPC. Please try again.');
    } finally {
      setWriting(false);
    }
  };

  if (isDraftPreview) {
    return { link: <p className="rw-label">Save this location before generating NPCs here.</p>, below: null };
  }

  const link = !asking && (
    <TextButton
      ref={linkRef}
      tone="rubric"
      underline
      // Not `disabled`: the reader's focus is on it while the AI writes, and must stay there.
      aria-disabled={writing || undefined}
      className="aria-disabled:opacity-60"
      onClick={() => {
        if (writing) return;
        setWords(DEFAULT_WORDS);
        setAsking(true);
      }}
    >
      {writing ? 'The AI is writing them…' : 'Add a person here'}
    </TextButton>
  );

  const below = (
    <>
      {asking && (
        <div
          ref={boxRef}
          role="group"
          aria-label="Add a person here"
          className="flex flex-col gap-1"
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || composing(event)) return;
            event.preventDefault();
            event.stopPropagation();
            close();
          }}
        >
          <label className="flex flex-col gap-0.5">
            <span className="rw-label">Who should the AI add here? Change the words if you like.</span>
            <textarea
              rows={3}
              value={words}
              className={SMALL_AREA}
              onChange={(event) => setWords(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-x-6">
            <TextButton tone="ink" underline disabled={!words.trim()} onClick={() => void write()}>
              Add them
            </TextButton>
            <TextButton onClick={close}>Never mind</TextButton>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="rw-label text-rw-ink">
          {error}
        </p>
      )}
      {made && (
        <QuietLine>
          <span role="status">{made}</span>
        </QuietLine>
      )}
    </>
  );

  return { link, below };
}
