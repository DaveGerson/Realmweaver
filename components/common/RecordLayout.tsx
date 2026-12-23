import React, { createContext, useContext, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { useUiStyle } from '@/utils/uiStyle';

const PendingEdits = createContext<React.Dispatch<number> | null>(null);

/** Keep the current editor mounted while a prompt, request or preview belongs to it. */
export function useKeepRecordLayout(...edits: boolean[]): void {
  const active = edits.some(Boolean);
  const adjust = useContext(PendingEdits);
  useLayoutEffect(() => {
    if (!adjust || !active) return;
    adjust(1);
    return () => adjust(-1);
  }, [active, adjust]);
}

/** Follow the viewport as soon as every open suggestion in this record is resolved. */
export function RecordLayout({ classic, illustrated }: { classic: React.ReactNode; illustrated: React.ReactNode }) {
  const desired = useUiStyle();
  const [pending, adjust] = useReducer((count: number, delta: number) => count + delta, 0);
  const [current, setCurrent] = useState(desired);
  const editor = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (pending || current === desired) return;
    const field = document.activeElement;
    if (field?.matches('input, textarea, [contenteditable="true"]') && editor.current?.contains(field)) return;
    setCurrent(desired);
  }, [current, desired, pending]);

  // React dispatches the field's save on focusout, after native blur. Wait for it to bubble.
  const finishEdit = () => {
    if (!pending && current !== desired) setCurrent(desired);
  };

  return (
    <PendingEdits.Provider value={adjust}>
      <div className="contents" ref={editor} onBlur={finishEdit}>
        {current === 'classic' ? classic : illustrated}
      </div>
    </PendingEdits.Provider>
  );
}
