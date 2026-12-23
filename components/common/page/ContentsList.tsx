import React from 'react';
import { twMerge } from 'tailwind-merge';

export interface ContentsEntry {
  /** What `onSelect` is given, and what `currentId` is matched against. */
  id: string;
  label: string;
  /** The entries under this one (the NPCs under "NPCs"). Shown while one of them is the page being read. */
  entries?: ContentsEntry[];
}

interface ContentsListProps {
  entries: ContentsEntry[];
  /** The page being read. */
  currentId?: string;
  onSelect: (id: string) => void;
  /** The list's italic heading, and its name for a screen reader. */
  label?: string;
  className?: string;
}

const ENTRY = 'flex h-8 w-full items-center text-left hover:underline pointer-coarse:min-h-10';
const ENTRY_CURRENT = 'font-semibold rw-accent';
const SUB_ENTRY = 'flex h-[1.875rem] w-full items-center text-left hover:underline pointer-coarse:min-h-10';
const SUB_ENTRY_CURRENT = 'italic';
const SUB_ENTRY_OTHER = 'text-rw-soft';

/**
 * The contents list: a book's contents as plain words down the side of a page, in place of
 * a sidebar of icons. The page being read is in the rubric; while a page under an entry is
 * being read, that entry's pages are listed beneath it.
 */
export const ContentsList: React.FC<ContentsListProps> = ({ entries, currentId, onSelect, label = 'Contents', className }) => (
  <nav aria-label={label} className={twMerge('flex flex-col gap-[3px] text-[0.9375rem]', className)}>
    <p aria-hidden="true" className="rw-label mb-2">
      {label}
    </p>
    <ul className="flex flex-col gap-[3px]">
      {entries.map((entry) => {
        const isCurrent = entry.id === currentId;
        const holdsCurrent = !isCurrent && (entry.entries ?? []).some((sub) => sub.id === currentId);
        return (
          <li key={entry.id} className="flex flex-col gap-[3px]">
            <button
              type="button"
              aria-current={isCurrent ? 'page' : holdsCurrent ? 'true' : undefined}
              className={isCurrent || holdsCurrent ? `${ENTRY} ${ENTRY_CURRENT}` : ENTRY}
              onClick={() => onSelect(entry.id)}
            >
              {entry.label}
            </button>
            {holdsCurrent && (
              <ul className="flex flex-col border-l border-rw-rule pl-4">
                {(entry.entries ?? []).map((sub) => (
                  <li key={sub.id}>
                    <button
                      type="button"
                      aria-current={sub.id === currentId ? 'page' : undefined}
                      className={`${SUB_ENTRY} ${sub.id === currentId ? SUB_ENTRY_CURRENT : SUB_ENTRY_OTHER}`}
                      onClick={() => onSelect(sub.id)}
                    >
                      {sub.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  </nav>
);
