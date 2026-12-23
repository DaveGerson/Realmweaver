/**
 * The debounced field commit for editors: a keystroke shows at once, and the store write waits, then lands on the
 * record and document it was typed in. Open it when typed text is lost or lands on the wrong record.
 *
 */

import { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import { campaignService } from '../services/campaignService';

/**
 * Unsaved creation previews update a local draft immediately. Create must see the latest
 * keystroke; this scope neither debounces nor writes through the persisted document store.
 */
export const LocalDraftFieldCommitContext = createContext(false);

/** What the hook needs of the store: the open document, and a write against a named one. */
export interface DocumentScope {
    getState(): { activeCampaignId: string | null };
    inDocument<R>(docId: string, write: () => R): R;
}

/**
 * Debounced per-field store commits for editors whose fields write through
 * `onUpdate(entityId, updates)` on every keystroke (MentionInput-backed
 * fields). Local component state stays immediate; the store write coalesces.
 *
 * Editors are NOT remounted when the user navigates between entities of the
 * same type (the same mounted editor receives a new entity prop), so a naive
 * field-keyed debounce loses or misdirects edits across that transition:
 * a pending write can fire with the OLD entity's id closed over, or be
 * cancelled by the first keystroke into the NEW entity. This hook owns both
 * hazards:
 *   - pending edits are committed to the id they were typed against,
 *     flushed synchronously when `entityId` changes;
 *   - unmount flushes against the id current at unmount, not mount time;
 *   - every commit goes to the DOCUMENT the edit was typed in: the open document is
 *     recorded with the pending edits and the write runs through `inDocument`, because an
 *     unmount flush runs after the store has switched documents, and a game copy keeps its
 *     campaign's record ids, so the same entity id can be open in both. A keystroke in another
 *     document first commits what is pending for the previous one;
 *   - a tab that is being hidden or closed flushes too (window `pagehide`,
 *     and `visibilitychange` to hidden), because the 400ms timer of a closing
 *     tab never gets to run and the text would be lost. These are capture
 *     listeners on `window`, so they run BEFORE the store's own teardown
 *     flush (campaignService.init: window `pagehide`, document
 *     `visibilitychange`), which then saves the change this flush just made.
 */
export function useDebouncedFieldCommit<T>(
    entityId: string,
    onUpdate: (id: string, updates: Partial<T>) => void,
    delayMs = 400,
    documents: DocumentScope = campaignService,
) {
    const localDraft = useContext(LocalDraftFieldCommitContext);
    const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
    const pendingRef = useRef<Record<string, unknown>>({});
    const idRef = useRef(entityId);
    /** The document the pending edits were typed in (null: none was open). */
    const docRef = useRef<string | null>(null);
    const onUpdateRef = useRef(onUpdate);
    onUpdateRef.current = onUpdate;
    const documentsRef = useRef(documents);
    documentsRef.current = documents;

    /** One store write, against the document the edit was typed in. */
    const write = useCallback((updates: Partial<T>) => {
        const docId = docRef.current;
        if (docId) documentsRef.current.inDocument(docId, () => onUpdateRef.current(idRef.current, updates));
        else onUpdateRef.current(idRef.current, updates);
    }, []);

    const flush = useCallback(() => {
        Object.values(timersRef.current).forEach(clearTimeout);
        timersRef.current = {};
        const fields = Object.entries(pendingRef.current);
        pendingRef.current = {};
        if (fields.length > 0) write(Object.fromEntries(fields) as Partial<T>);
    }, [write]);

    // Entity switched under the same mounted editor: commit the previous
    // entity's pending edits before any keystroke lands on the new one.
    useEffect(() => {
        if (idRef.current !== entityId) {
            flush();
            idRef.current = entityId;
        }
    }, [entityId, flush]);

    // Real unmount: flush whatever is still pending for the current entity.
    useEffect(() => () => flush(), [flush]);

    // The tab is being closed or hidden: commit now, ahead of the store's handlers (capture on
    // window runs before the bubble listeners the store has on window and on document).
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const onPageHide = () => flush();
        const onVisibilityChange = () => {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') flush();
        };
        window.addEventListener('pagehide', onPageHide, true);
        window.addEventListener('visibilitychange', onVisibilityChange, true);
        return () => {
            window.removeEventListener('pagehide', onPageHide, true);
            window.removeEventListener('visibilitychange', onVisibilityChange, true);
        };
    }, [flush]);

    const commit = useCallback((field: string, value: unknown) => {
        if (localDraft) {
            onUpdateRef.current(entityId, { [field]: value } as Partial<T>);
            return;
        }
        // Another document is open now: what is pending belongs to the previous one.
        const docId = documentsRef.current.getState().activeCampaignId;
        if (docId !== docRef.current) {
            flush();
            docRef.current = docId;
        }
        pendingRef.current[field] = value;
        const timers = timersRef.current;
        if (timers[field]) clearTimeout(timers[field]);
        timers[field] = setTimeout(() => {
            delete timers[field];
            if (field in pendingRef.current) {
                delete pendingRef.current[field];
                write({ [field]: value } as Partial<T>);
            }
        }, delayMs);
    }, [localDraft, entityId, delayMs, flush, write]);

    return { commit, flush };
}
