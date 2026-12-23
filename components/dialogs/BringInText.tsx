import React from 'react';
import { twMerge } from 'tailwind-merge';
import { readTextFile } from '../../utils/readTextFile';
import { Button } from '../common/Button';
import { Icons } from '../common/Icons';
import { textareaBaseClasses } from '../common/Textarea';
import { firstWords } from './keepAsNote';

/** The text the wizard reads, and the file it came from until the GM types over it. */
export interface SourceText {
  text: string;
  fileName?: string;
}

/** The note that keeps a GM's own text beside the records made from it. */
export interface SourceNote {
  title: string;
  content: string;
}

/** The text's first written line, without its Markdown marks. */
const firstLine = (text: string): string =>
  text.split('\n').map((row) => row.replace(/^[\s#>*-]+/, '').trim()).find(Boolean) ?? '';

/** The note for `source`: its words exactly as they were, under its file's name or its first line. */
export function sourceNote({ text, fileName }: SourceText, when = new Date()): SourceNote {
  const name = fileName?.replace(/\.[^.]+$/, '').trim() || firstWords(firstLine(text)) || 'My text';
  const date = when.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  return { title: `${name} (as imported ${date})`, content: text };
}

/** Where the GM pastes an adventure or notes, or opens a text file. */
export function BringInTextView({ source, onChange }: { source: SourceText; onChange: (source: SourceText) => void }) {
  const fileInput = React.useRef<HTMLInputElement>(null);
  const [unread, setUnread] = React.useState<string>();
  const openFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    // The same file can be opened again after the text was changed.
    event.target.value = '';
    setUnread(undefined);
    try {
      onChange({ text: await readTextFile(file), fileName: file.name });
    } catch {
      setUnread(file.name);
    }
  };
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold text-slate-50">Bring in your own text</h3>
      <p className="text-sm leading-relaxed text-slate-400">
        Paste an adventure or your notes, or open a text file (.txt, .md, .json). You’ll check everything it finds
        before it’s added. Have a PDF? Copy its text and paste it here.
      </p>
      <textarea
        value={source.text}
        onChange={(event) => onChange({ text: event.target.value })}
        placeholder="Paste your adventure or notes here…"
        rows={12}
        aria-label="Your text"
        className={twMerge(textareaBaseClasses, 'w-full resize-y px-3 py-2 text-sm leading-relaxed')}
      />
      <input type="file" ref={fileInput} onChange={openFile} accept=".txt,.md,.json" className="hidden" />
      <Button onClick={() => fileInput.current?.click()} variant="secondary" className="w-full">
        <Icons.FileUp className="mr-2 h-4 w-4" />Upload File
      </Button>
      {unread && (
        <p role="alert" className="text-sm leading-relaxed text-red-300">
          Couldn’t read “{unread}”. Check that the file is still there, then try again, or paste its text above.
        </p>
      )}
    </div>
  );
}

/** The wizard's own-text mode: what is in the box, and the text the batch under review was read from. */
export function useSourceText() {
  const [source, setSource] = React.useState<SourceText>({ text: '' });
  const [readFrom, setReadFrom] = React.useState<SourceNote>();
  const [keeps, setKeeps] = React.useState(true);
  return {
    source,
    setSource,
    /** Records whether a new batch came from the text as it was sent, or from another mode. */
    markRead: (fromText: boolean) => setReadFrom(fromText ? sourceNote(source) : undefined),
    choice: { title: readFrom?.title, checked: keeps, onChange: setKeeps },
    kept: keeps ? readFrom : undefined,
  };
}

/** Whether the text goes into the campaign's notes with the records made from it; nothing without a text to keep. */
export function KeepTextChoice({ title, checked, onChange }: {
  title?: string;
  checked: boolean;
  onChange: (keep: boolean) => void;
}) {
  const hint = React.useId();
  if (title === undefined) return null;
  return (
    <div className="mb-3">
      <label className="flex min-h-10 cursor-pointer select-none items-center gap-3 text-sm font-medium text-slate-200">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-describedby={hint}
          className="h-4 w-4 flex-shrink-0"
        />
        Keep my text as a campaign note
      </label>
      <p id={hint} className="pl-7 text-xs leading-relaxed text-slate-400">
        Saved word for word as “{title}”, so you can search and quote it.
      </p>
    </div>
  );
}
