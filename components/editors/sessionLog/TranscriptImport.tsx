import React, { useRef, useState } from 'react';
import { useToast } from '../../../hooks/useToast';
import { readTextFile } from '../../../utils/readTextFile';
import { vttToText } from '../../../utils/transcript';
import { Button } from '../../common/Button';
import { Icons } from '../../common/Icons';
import type { useSessionLogDrafts } from '../useSessionLogDrafts';

interface TranscriptImportProps {
  campaignId: string;
  logId: string;
  /** Files changes in the log they were asked for, whichever is open by then. Answers whether it is. */
  onKeep: ReturnType<typeof useSessionLogDrafts>['keep'];
  /** The transcript is in the Scratchpad of the session on screen. */
  onImported: () => void;
}

const readTranscript = async (file: File) => {
  const text = await readTextFile(file);
  return file.name.toLowerCase().endsWith('.vtt') ? vttToText(text) : text;
};

/** Adds a recorded night's transcript below what the session's Scratchpad holds. */
export function TranscriptImport({ campaignId, logId, onKeep, onImported }: TranscriptImportProps) {
  const { addToast } = useToast();
  const [isReading, setIsReading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const importFile = async (file: File) => {
    if (file.name.toLowerCase().endsWith('.docx')) {
      addToast('Word files are not supported. Save it as .txt or .vtt and try again.', 'error');
      return;
    }
    setIsReading(true);
    try {
      const text = await readTranscript(file);
      if (!text.trim()) return;
      const isShown = onKeep(campaignId, logId, (current) => ({
        runningNotes: `${current?.runningNotes ? `${current.runningNotes}\n\n` : ''}[Imported transcript — ${file.name}]:\n${text}`,
      }));
      addToast('Transcript added to the Scratchpad', 'success');
      if (isShown) onImported();
    } catch (err) {
      console.error('Transcript import failed', err);
      addToast('Failed to read the transcript file. See console for details.', 'error');
    } finally {
      setIsReading(false);
    }
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Cleared, so the same file can be chosen again.
    event.target.value = '';
    if (file) void importFile(file);
  };

  const Icon = isReading ? Icons.Loader : Icons.FileUp;
  return (
    <>
      <input ref={inputRef} type="file" accept=".txt,.vtt" className="hidden" onChange={handleChange} />
      <Button
        size="sm" variant="secondary" disabled={isReading} title="Import a transcript (.txt or .vtt)"
        onClick={() => inputRef.current?.click()} className="min-h-10 md:min-h-0"
      >
        <Icon className={`mr-2 h-4 w-4${isReading ? ' animate-spin' : ''}`} aria-hidden="true" />
        Import transcript
      </Button>
    </>
  );
}
