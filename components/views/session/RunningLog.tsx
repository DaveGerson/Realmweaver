
import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react';
import type { SessionLog } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { twMerge } from 'tailwind-merge';
import { campaignService } from '@/services/campaignService';
import { MentionInput } from '@/components/common/MentionInput';
import { inputBaseClasses } from '@/components/common/Textarea';
import { useToast } from '@/hooks/useToast';
import { CanonCapturePicker } from '@/components/common/CanonCapturePicker';
import { buildCanonDraft } from '@/utils/canonCapture';
import type { CanonEntityKind } from '@/utils/canonCapture';
import { resolveSceneById } from '@/utils/storyDerivations';
import { formatLogEntryTime } from '@/utils/recapNotes';

const NOTE_TAG_OPTIONS = ['Combat', 'NPC', 'Decision', 'Loot', 'Discovery'] as const;

/**
 * Automatic entries carry a 2px leading edge and a glyph in the colour of what
 * they are about — entity accents from ENTITY_TYPE_CONFIG (scene blue, NPC
 * gold, plot yellow), calm red for combat, neutral ink for the mechanical ones.
 */
const ENTRY_TYPE_STYLES: Record<string, { text: string; border: string; icon: React.ReactNode }> = {
    'scene-transition': {
        text: 'text-blue-200',
        border: 'border-l-2 border-l-blue-400/70 pl-2.5',
        icon: <Icons.Scenes className="w-3.5 h-3.5 text-blue-300 flex-shrink-0 mt-0.5" aria-hidden="true" />,
    },
    'combat': {
        text: 'text-red-200',
        border: 'border-l-2 border-l-red-400/70 pl-2.5',
        icon: <Icons.Combat className="w-3.5 h-3.5 text-red-300 flex-shrink-0 mt-0.5" aria-hidden="true" />,
    },
    'npc-created': {
        text: 'text-amber-100',
        border: 'border-l-2 border-l-amber-300/70 pl-2.5',
        icon: <Icons.NPCs className="w-3.5 h-3.5 text-amber-300 flex-shrink-0 mt-0.5" aria-hidden="true" />,
    },
    // A Location/Item/Note promoted from a note ("Make this canon") — the
    // same save glyph as the action that produced it.
    'entity-created': {
        text: 'text-slate-200',
        border: 'border-l-2 border-l-white/25 pl-2.5',
        icon: <Icons.Save className="w-3.5 h-3.5 text-slate-300 flex-shrink-0 mt-0.5" aria-hidden="true" />,
    },
    'dice-roll': {
        text: 'text-slate-200 font-mono text-[13px] tabular-nums',
        border: 'border-l-2 border-l-white/25 pl-2.5',
        icon: <Icons.Dice className="w-3.5 h-3.5 text-amber-300 flex-shrink-0 mt-0.5" aria-hidden="true" />,
    },
    'coach-used': {
        text: 'text-amber-100',
        border: 'border-l-2 border-l-amber-300/70 pl-2.5',
        icon: <Icons.Coach className="w-3.5 h-3.5 text-amber-300 flex-shrink-0 mt-0.5" aria-hidden="true" />,
    },
    // A plot clock ticked — the world moved on its own (yellow: the plot accent).
    'world-moved': {
        text: 'text-yellow-100',
        border: 'border-l-2 border-l-yellow-400/70 pl-2.5',
        icon: <Icons.Clock className="w-3.5 h-3.5 text-yellow-300 flex-shrink-0 mt-0.5" aria-hidden="true" />,
    },
    // "Party learned: <title>" from an AI game's record, whose lead the GM took back ("Mark as
    // unrevealed", the 2b fix). Kept for the history, in quiet ink, with the plain tag
    // `TAKEN_BACK_TAG` beside its words; no glyph.
    'discovery-withdrawn': {
        text: 'text-slate-400',
        border: 'border-l-2 border-l-white/15 pl-2.5',
        icon: null,
    },
};

/** The plain "taken back" tag on a `discovery-withdrawn` entry. */
const TAKEN_BACK_TAG = 'flex-shrink-0 rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-slate-400';

/**
 * A running-log row's controls: always visible on a phone (no hover there),
 * revealed by hover or keyboard focus on a desk. 32px targets, real names.
 */
const ROW_ACTION =
    'flex h-8 w-8 items-center justify-center rounded-md transition-[opacity,color,background-color] ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ' +
    'opacity-100 @min-[60rem]/runner:opacity-0 @min-[60rem]/runner:group-hover:opacity-100 @min-[60rem]/runner:group-focus-within:opacity-100 @min-[60rem]/runner:focus-visible:opacity-100';

/** Scrolls a scroll container, falling back to scrollTop where scrollTo is missing (jsdom). */
const scrollListTo = (el: HTMLElement, top: number, smooth: boolean) => {
    if (typeof el.scrollTo === 'function') el.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
    else el.scrollTop = top;
};

interface RunningLogProps {
    sessionLog: SessionLog;
    mobileTab: 'scenes' | 'active' | 'tools';
}

export const RunningLog: React.FC<RunningLogProps> = ({ sessionLog, mobileTab }) => {
    const [noteInput, setNoteInput] = useState('');
    const [noteTags, setNoteTags] = useState<string[]>([]);
    const [noteMentionedEntityIds, setNoteMentionedEntityIds] = useState<string[]>([]);
    const [showImportantOnly, setShowImportantOnly] = useState(false);
    const [isRecording, setIsRecording] = useState(false);

    // Inline editing state: tracks which note (if any) is being edited
    const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
    const [editingNoteContent, setEditingNoteContent] = useState('');

    // "Make this canon" (Monte Cook's improv-canon-capture posture): tracks
    // which MANUAL note (if any) currently has its inline picker open.
    const [canonNoteId, setCanonNoteId] = useState<string | null>(null);

    // The log's own scroll container. New entries scroll IT (never
    // scrollIntoView, which would also drag every scrollable ancestor).
    const listRef = useRef<HTMLDivElement>(null);
    const canonPickerRef = useRef<HTMLDivElement>(null);
    // Whether the DM is reading the newest entries (then new ones are
    // followed) or has scrolled back to older ones (then they are left alone).
    const nearBottomRef = useRef(true);
    // Set when this composer adds a note: the DM's own line is always shown.
    const addedHereRef = useRef(false);
    const noteCount = sessionLog.structuredNotes?.length ?? 0;
    const prevNoteCountRef = useRef(noteCount);

    const recognitionRef = useRef<SpeechRecognition | null>(null);
    const { mobileExpanded, noteInputWrapperRef, compactNoteButton, collapseNoteButton, focusNote, collapseNote } = useNoteComposerFocus();
    // Tracks whether the current recognition session is ending because the DM clicked
    // the mic button, vs. the engine stopping it on its own (timeout/error) — used to
    // decide whether onend/onerror should surface a "dictation stopped" warning.
    const manualStopRef = useRef(false);
    // Set by onerror just before onend fires for the same session, so onend can report
    // *why* recognition stopped (the spec always follows an error with an end event).
    const lastErrorRef = useRef<string | null>(null);

    const { addToast } = useToast();

    const hasSpeechRecognition = typeof window !== 'undefined' &&
        (!!window.SpeechRecognition || !!window.webkitSpeechRecognition);

    // Stop speech recognition on unmount
    useEffect(() => {
        return () => {
            if (recognitionRef.current) {
                recognitionRef.current.abort();
                recognitionRef.current = null;
            }
        };
    }, []);

    // "/" shortcut: focus the note input (suppressed when already in an input)
    useEffect(() => {
        const handleSlash = (e: KeyboardEvent) => {
            if (e.key !== '/') return;
            const target = e.target as HTMLElement;
            const tag = target.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) return;
            focusNote();
            // Claim the keystroke: preventDefault keeps "/" out of the newly
            // focused field and tells App's global shortcut handler (which
            // checks e.defaultPrevented) not to also open the command palette;
            // stopPropagation keeps it from bubbling any further.
            e.preventDefault();
            e.stopPropagation();
        };
        document.addEventListener('keydown', handleSlash);
        return () => document.removeEventListener('keydown', handleSlash);
    }, [focusNote]);

    const filteredNotes = useMemo(() => {
        const notes = sessionLog.structuredNotes || [];
        if (!showImportantOnly) return notes;
        return notes.filter(n => n.isImportant);
    }, [sessionLog.structuredNotes, showImportantOnly]);

    const scrollToNewest = useCallback((smooth: boolean) => {
        const el = listRef.current;
        if (el) scrollListTo(el, el.scrollHeight, smooth);
    }, []);

    const handleListScroll = () => {
        const el = listRef.current;
        if (!el) return;
        nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
    };

    // Open on the newest entries — and again whenever the log comes back into
    // view on a phone (a hidden panel loses its scroll position) or the
    // starred-only filter changes what is listed.
    useLayoutEffect(() => {
        scrollToNewest(false);
        nearBottomRef.current = true;
    }, [scrollToNewest, mobileTab, showImportantOnly]);

    // A new entry: follow it, unless the DM has scrolled up to read older ones.
    useEffect(() => {
        const previous = prevNoteCountRef.current;
        prevNoteCountRef.current = noteCount;
        if (noteCount > previous && (nearBottomRef.current || addedHereRef.current)) {
            scrollToNewest(true);
        }
        addedHereRef.current = false;
    }, [noteCount, scrollToNewest]);

    // "Make this canon" opens under its entry; bring the whole picker into the
    // log's view (the log also grows while it is open — see below).
    useEffect(() => {
        if (!canonNoteId) return;
        const frame = requestAnimationFrame(() => {
            const list = listRef.current;
            const picker = canonPickerRef.current;
            if (!list || !picker) return;
            const listBox = list.getBoundingClientRect();
            const pickerBox = picker.getBoundingClientRect();
            if (pickerBox.bottom > listBox.bottom) {
                scrollListTo(list, list.scrollTop + (pickerBox.bottom - listBox.bottom) + 8, true);
            } else if (pickerBox.top < listBox.top) {
                scrollListTo(list, list.scrollTop - (listBox.top - pickerBox.top) - 8, true);
            }
        });
        return () => cancelAnimationFrame(frame);
    }, [canonNoteId]);

    const handleAddNote = () => {
        if (!noteInput.trim()) return;
        addedHereRef.current = true;
        campaignService.addSessionRunnerNote(noteInput.trim(), noteMentionedEntityIds, 'manual', noteTags);
        setNoteInput('');
        setNoteTags([]);
        setNoteMentionedEntityIds([]);
        if (mobileExpanded) collapseNote();
    };

    const handleCompactEscape = (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return;
        if (!collapseNoteButton.current?.getClientRects().length) return;
        event.preventDefault();
        collapseNote();
    };

    const toggleTag = (tag: string) => {
        setNoteTags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);
    };

    const handleToggleMic = useCallback(() => {
        if (!hasSpeechRecognition) return;

        if (isRecording) {
            manualStopRef.current = true;
            recognitionRef.current?.stop();
            setIsRecording(false);
            return;
        }

        manualStopRef.current = false;
        lastErrorRef.current = null;

        const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
        const recognition = new SpeechRecognitionCtor();
        recognition.continuous = true;
        recognition.interimResults = false;
        recognition.lang = 'en-US';

        recognition.onresult = (event: SpeechRecognitionEvent) => {
            for (let i = event.resultIndex; i < event.results.length; i++) {
                if (event.results[i].isFinal) {
                    const transcript = event.results[i][0].transcript;
                    setNoteInput(prev => (prev ? prev + ' ' : '') + transcript.trim());
                }
            }
        };

        // Just remember the reason — onend always follows onerror per spec, and that's
        // where we decide whether to surface it (so a manual stop() never double-warns).
        recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
            lastErrorRef.current = event.error;
        };

        recognition.onend = () => {
            setIsRecording(false);
            recognitionRef.current = null;

            const error = lastErrorRef.current;
            const wasManual = manualStopRef.current;
            lastErrorRef.current = null;
            manualStopRef.current = false;

            // A deliberate click of the mic button, or an intentional abort (e.g. unmount),
            // needs no warning. Anything else means the engine dropped dictation on its own
            // and whatever the DM said after that point was never captured.
            if (wasManual || error === 'aborted') return;

            addToast(
                error
                    ? `Voice dictation stopped (${error}). Anything said after that wasn't captured — tap the mic to resume.`
                    : "Voice dictation stopped. Anything said after that wasn't captured — tap the mic to resume.",
                'error'
            );
        };

        recognitionRef.current = recognition;
        recognition.start();
        setIsRecording(true);
    }, [isRecording, hasSpeechRecognition, addToast]);

    const startEditing = (noteId: string, content: string) => {
        setEditingNoteId(noteId);
        setEditingNoteContent(content);
        // Editing and canon-capturing the same note at once would show two
        // overlapping inline forms — close this note's picker if it's open.
        setCanonNoteId(prev => (prev === noteId ? null : prev));
    };

    const commitEdit = () => {
        if (editingNoteId && editingNoteContent.trim()) {
            campaignService.updateSessionNoteContent(editingNoteId, editingNoteContent.trim());
        }
        setEditingNoteId(null);
        setEditingNoteContent('');
    };

    const cancelEdit = () => {
        setEditingNoteId(null);
        setEditingNoteContent('');
    };

    /**
     * Monte Cook's "improv canon capture": promotes a MANUAL running-log
     * note into a real NPC/Location/Item/Note. Reads the campaign only in
     * here, at click time — never at render — because
     * `wp-e-app-shell.session-runner-a11y` mounts the whole Session Runner
     * against a `campaignService` mock that defines neither
     * `getActiveCampaign` nor `createNpc`/`createLocation`/etc., so nothing
     * below may execute outside this handler.
     */
    const handleMakeCanon = useCallback((noteContent: string, kind: CanonEntityKind, name: string) => {
        const trimmedName = name.trim();
        if (!trimmedName) return;

        if (kind === 'npc') {
            const newNpcId = campaignService.createNpc({ ...buildCanonDraft('npc', noteContent), name: trimmedName });

            // Link to the active scene — resolved across ALL adventures,
            // the same way QuickNpcGenerator links its own quick NPCs — or,
            // with no prepped scene active, put the improvised NPC on the
            // Stage instead of leaving them unlinked in the roster.
            const campaign = campaignService.getActiveCampaign();
            const resolved = campaign ? resolveSceneById(campaign, campaign.activeSceneId) : null;
            if (resolved) {
                campaignService.updateScene(resolved.adventure.id, resolved.scene.id, {
                    npcIds: [...resolved.scene.npcIds, newNpcId],
                });
            } else {
                campaignService.addNpcToStage(newNpcId);
            }

            campaignService.addAutoEvent('npc-created', `NPC created: ${trimmedName}`);
        } else if (kind === 'location') {
            campaignService.createLocation({ ...buildCanonDraft('location', noteContent), name: trimmedName });
            campaignService.addAutoEvent('entity-created', `Location created: ${trimmedName}`);
        } else if (kind === 'item') {
            campaignService.createItem({ ...buildCanonDraft('item', noteContent), name: trimmedName });
            campaignService.addAutoEvent('entity-created', `Item created: ${trimmedName}`);
        } else {
            campaignService.createNote({ ...buildCanonDraft('note', noteContent), title: trimmedName });
            campaignService.addAutoEvent('entity-created', `Note created: ${trimmedName}`);
        }

        addToast(`${trimmedName} added to the world`, 'success');
        setCanonNoteId(null);
    }, [addToast]);

    // Full log panel — shown on desktop always, on mobile only when mobileTab === 'active'
    const fullLogVisible = mobileTab === 'active';
    const compactComposerClosed = !fullLogVisible && !mobileExpanded;
    const isCanonPickerOpen = canonNoteId !== null;

    return (
        <>
            {/* ------------------------------------------------------------------ */}
            {/* Full running-log panel (desktop: always; mobile: active tab only)  */}
            {/* ------------------------------------------------------------------ */}
            <div className={twMerge(
                "flex-shrink-0 bg-slate-950/55 border-t border-white/[0.07] flex flex-col backdrop-blur-sm",
                // While "Make this canon" is open the log makes room for it — on a
                // phone the resting strip is far too short for its chips and buttons.
                fullLogVisible && (isCanonPickerOpen ? "h-[min(32rem,78dvh)]" : "h-52"),
                isCanonPickerOpen ? "@min-[60rem]/runner:h-96" : "@min-[60rem]/runner:h-64 @6xl/runner:h-72"
            )}>
                <div className={twMerge("flex items-center justify-between gap-3 px-4 py-1.5 border-b border-white/[0.06]", !fullLogVisible && "hidden @min-[60rem]/runner:flex")}>
                    <h2 className="text-[11px] font-semibold text-slate-400 uppercase tracking-[0.18em]">Running Log</h2>
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => setShowImportantOnly(prev => !prev)}
                            aria-pressed={showImportantOnly}
                            className={twMerge(
                                "flex h-8 @min-[60rem]/runner:h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors",
                                "focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70",
                                showImportantOnly
                                    ? "border-amber-300/40 bg-white/[0.06] text-amber-100"
                                    : "border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]"
                            )}
                        >
                            <Icons.Star className={twMerge("w-3.5 h-3.5", showImportantOnly && "fill-amber-300 text-amber-300")} aria-hidden="true" />
                            Important only
                        </button>
                        <span className="text-xs text-slate-500 tabular-nums">{sessionLog.structuredNotes?.length || 0} {(sessionLog.structuredNotes?.length || 0) === 1 ? 'entry' : 'entries'}</span>
                    </div>
                </div>
                <div
                    ref={listRef}
                    onScroll={handleListScroll}
                    className={twMerge("custom-scrollbar flex-1 min-h-0 overflow-y-auto px-4 py-2 space-y-1", !fullLogVisible && "hidden @min-[60rem]/runner:block")}
                >
                    {filteredNotes.map(note => {
                        const typeStyle = note.type && note.type !== 'manual' ? ENTRY_TYPE_STYLES[note.type] : null;
                        const isEditing = editingNoteId === note.id;
                        // Canon capture is for what the DM typed. Only the composer
                        // (addSessionRunnerNote) stamps `type: 'manual'`; an entry
                        // with no type at all is the automatic "Session started"
                        // line goLive writes (or a legacy row), never offered.
                        const isManualNote = note.type === 'manual';
                        const timeLabel = formatLogEntryTime(note.timestamp, { hour: '2-digit', minute: '2-digit' });
                        return (
                            <React.Fragment key={note.id}>
                            {/* Phone: the words take the full width, time + controls sit under
                                them. Desk: one line — time, words, tags, hover controls. */}
                            <div
                                className={twMerge(
                                    "group flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md py-1 text-sm @min-[60rem]/runner:flex-nowrap @min-[60rem]/runner:items-start @min-[60rem]/runner:py-0.5",
                                    typeStyle?.border
                                )}
                            >
                                <span className="order-2 text-slate-500 text-[11px] font-mono tabular-nums flex-shrink-0 @min-[60rem]/runner:order-none @min-[60rem]/runner:mt-1">
                                    {timeLabel}
                                </span>
                                {isEditing ? (
                                    <div className="order-1 basis-full flex items-center gap-1 min-w-0 @min-[60rem]/runner:order-none @min-[60rem]/runner:basis-auto @min-[60rem]/runner:flex-1">
                                        <input
                                            type="text"
                                            value={editingNoteContent}
                                            onChange={e => setEditingNoteContent(e.target.value)}
                                            onKeyDown={e => {
                                                if (e.key === 'Enter') commitEdit();
                                                if (e.key === 'Escape') cancelEdit();
                                            }}
                                            aria-label="Edit this entry"
                                            autoFocus
                                            className={twMerge(inputBaseClasses, 'flex-1 min-w-0 h-9 px-2.5 text-sm')}
                                        />
                                        <button
                                            type="button"
                                            onClick={commitEdit}
                                            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-green-300 hover:bg-green-500/10 hover:text-green-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                                            title="Save (Enter)"
                                            aria-label="Save edit"
                                        >
                                            <Icons.Check className="w-4 h-4" aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={cancelEdit}
                                            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-white/[0.06] hover:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                                            title="Cancel (Escape)"
                                            aria-label="Cancel edit"
                                        >
                                            <Icons.X className="w-4 h-4" aria-hidden="true" />
                                        </button>
                                    </div>
                                ) : (
                                    <div className="order-1 basis-full flex items-start gap-2 min-w-0 @min-[60rem]/runner:order-none @min-[60rem]/runner:basis-auto @min-[60rem]/runner:flex-1">
                                        {typeStyle?.icon}
                                        <span className={twMerge("flex-1 min-w-0 leading-relaxed break-words", typeStyle?.text || "text-slate-100")}>
                                            {note.content}
                                        </span>
                                        {note.type === 'discovery-withdrawn' && <span className={twMerge(TAKEN_BACK_TAG, 'mt-0.5')}>taken back</span>}
                                    </div>
                                )}
                                {note.tags && note.tags.length > 0 && !isEditing && (
                                    <div className="order-3 flex flex-wrap gap-1 flex-shrink-0 @min-[60rem]/runner:order-none @min-[60rem]/runner:mt-0.5">
                                        {note.tags.map(tag => (
                                            <span key={tag} className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-slate-300">{tag}</span>
                                        ))}
                                    </div>
                                )}
                                {/* Row controls: always visible on touch, hover / focus reveal on a desk */}
                                <div className={twMerge("order-4 ml-auto flex-shrink-0 flex items-center gap-0.5 @min-[60rem]/runner:order-none @min-[60rem]/runner:ml-0 @min-[60rem]/runner:-my-1", isEditing && "hidden")}>
                                    <button
                                        type="button"
                                        onClick={() => startEditing(note.id, note.content)}
                                        className={twMerge(ROW_ACTION, "text-slate-400 hover:text-amber-200 hover:bg-white/[0.06]")}
                                        title="Edit note"
                                        aria-label="Edit note"
                                    >
                                        <Icons.Edit className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                    {/* Star/importance toggle */}
                                    <button
                                        type="button"
                                        onClick={() => campaignService.toggleNoteImportance(note.id)}
                                        className={twMerge(
                                            ROW_ACTION,
                                            "hover:bg-white/[0.06]",
                                            // A starred entry keeps its star in view.
                                            note.isImportant && "@min-[60rem]/runner:opacity-100"
                                        )}
                                        title={note.isImportant ? 'Unmark important' : 'Mark important'}
                                        aria-label={note.isImportant ? 'Unmark important' : 'Mark important'}
                                    >
                                        <Icons.Star
                                            className={twMerge(
                                                "w-3.5 h-3.5 transition-colors",
                                                note.isImportant
                                                    ? "text-amber-300 fill-amber-300"
                                                    : "text-slate-400 hover:text-slate-200"
                                            )}
                                            aria-hidden="true"
                                        />
                                    </button>
                                    {/* Make this canon — Monte Cook's improv-canon-capture posture: promote a MANUAL note into a real entity at near-zero cost */}
                                    {isManualNote && (
                                        <button
                                            type="button"
                                            onClick={() => setCanonNoteId(prev => (prev === note.id ? null : note.id))}
                                            aria-expanded={canonNoteId === note.id}
                                            className={twMerge(ROW_ACTION, "text-slate-400 hover:text-amber-200 hover:bg-white/[0.06]")}
                                            aria-label="Make this canon"
                                            title="Make this canon"
                                        >
                                            <Icons.Save className="w-3.5 h-3.5" aria-hidden="true" />
                                        </button>
                                    )}
                                    {/* Delete button */}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            campaignService.deleteSessionNote(note.id);
                                            setCanonNoteId(prev => (prev === note.id ? null : prev));
                                        }}
                                        className={twMerge(ROW_ACTION, "text-slate-400 hover:text-red-300 hover:bg-red-500/10")}
                                        title="Delete note"
                                        aria-label="Delete note"
                                    >
                                        <Icons.Trash className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                </div>
                            </div>
                            {canonNoteId === note.id && (
                                <div ref={canonPickerRef} className="pb-2 pt-1 @min-[60rem]/runner:pl-16">
                                    <CanonCapturePicker
                                        content={note.content}
                                        onCancel={() => setCanonNoteId(null)}
                                        onSave={(kind, name) => handleMakeCanon(note.content, kind, name)}
                                    />
                                </div>
                            )}
                            </React.Fragment>
                        );
                    })}
                    {filteredNotes.length === 0 && (
                        <p className="py-1 text-xs text-slate-400 italic">
                            {showImportantOnly ? 'No important notes. Star a note to mark it important.' : 'No notes yet. Add notes below.'}
                        </p>
                    )}
                </div>
                {/* A single mounted composer retains its text, mentions, tags and selection across postures. */}
                <div
                    className={twMerge("space-y-2 border-t border-white/[0.06] px-4 py-2", compactComposerClosed && "hidden @min-[60rem]/runner:block")}
                    onKeyDown={handleCompactEscape}
                >
                    {/* On a phone the tags wait until there is a note to tag — the resting
                        log keeps its few lines for the entries themselves. */}
                    <div
                        className={twMerge(
                            "flex flex-wrap gap-1",
                            !noteInput.trim() && noteTags.length === 0 && "hidden @min-[60rem]/runner:flex"
                        )}
                        role="group"
                        aria-label="Tags for the next note"
                    >
                        {NOTE_TAG_OPTIONS.map(tag => (
                            <button
                                key={tag}
                                type="button"
                                onClick={() => toggleTag(tag)}
                                aria-pressed={noteTags.includes(tag)}
                                className={twMerge(
                                    "h-8 @min-[60rem]/runner:h-7 rounded-full border px-2.5 text-xs transition-colors",
                                    "focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70",
                                    noteTags.includes(tag)
                                        ? "border-amber-300/40 bg-white/[0.06] text-amber-100"
                                        : "border-white/[0.08] bg-white/[0.03] text-slate-400 hover:border-white/[0.16] hover:text-slate-200"
                                )}
                            >
                                {tag}
                            </button>
                        ))}
                    </div>
                    <div className="flex gap-2">
                        <div ref={noteInputWrapperRef} className="flex-1 min-w-0">
                        <MentionInput
                            value={noteInput}
                            onChange={setNoteInput}
                            onMentionedIdsChange={setNoteMentionedEntityIds}
                            onEnterSubmit={handleAddNote}
                            placeholder="Add a quick note... (/ to focus, @ to mention)"
                            singleLine
                            className="w-full"
                            aria-label="Session note input"
                        />
                        </div>
                        {hasSpeechRecognition && <VoiceCaptureButton recording={isRecording} onToggle={handleToggleMic} />}
                        <Button
                            variant="primary"
                            size="sm"
                            onClick={handleAddNote}
                            disabled={!noteInput.trim()}
                            className="h-11 flex-shrink-0 px-4"
                        >
                            Add
                        </Button>
                        {!fullLogVisible && (
                            <Button ref={collapseNoteButton} variant="icon" onClick={collapseNote} aria-label="Collapse note input" className="h-11 w-11 shrink-0 @min-[60rem]/runner:hidden">
                                <Icons.X className="h-4 w-4" aria-hidden="true" />
                            </Button>
                        )}
                    </div>
                </div>
                {compactComposerClosed && (
                    <button
                        ref={compactNoteButton}
                        type="button"
                        onClick={focusNote}
                        className="flex min-h-[44px] w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-slate-400 hover:bg-white/[0.04] hover:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70 @min-[60rem]/runner:hidden"
                        aria-label="Add session note"
                    >
                        <Icons.Plus className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                        <span className="truncate">{noteInput || 'Add note...'}</span>
                        <span className="ml-auto shrink-0 text-xs tabular-nums text-slate-500">{noteCount} notes</span>
                    </button>
                )}
            </div>
        </>
    );
};

function useNoteComposerFocus() {
    const [mobileExpanded, setMobileExpanded] = useState(false);
    const noteInputWrapperRef = useRef<HTMLDivElement>(null);
    const compactNoteButton = useRef<HTMLButtonElement>(null);
    const collapseNoteButton = useRef<HTMLButtonElement>(null);
    const focusNote = useCallback(() => {
        const field = noteInputWrapperRef.current?.querySelector<HTMLElement>('input, textarea');
        if (field?.getClientRects().length) field.focus();
        else setMobileExpanded(true);
    }, []);

    // Focus once after an explicit expansion. Resizing or switching tabs must not steal focus.
    useLayoutEffect(() => {
        if (mobileExpanded) focusNote();
    }, [mobileExpanded, focusNote]);

    const collapseNote = () => {
        setMobileExpanded(false);
        requestAnimationFrame(() => compactNoteButton.current?.focus());
    };

    return { mobileExpanded, noteInputWrapperRef, compactNoteButton, collapseNoteButton, focusNote, collapseNote };
}

function VoiceCaptureButton({ recording, onToggle }: { recording: boolean; onToggle: () => void }) {
    const label = recording ? 'Stop recording' : 'Start voice capture';
    return (
        <button
            type="button"
            onClick={onToggle}
            title={label}
            aria-label={label}
            aria-pressed={recording}
            className={twMerge(
                "flex-shrink-0 flex items-center justify-center w-11 h-11 rounded-lg border transition-colors",
                "focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70",
                recording
                    ? "border-red-400/50 bg-red-500/20 text-red-100 hover:bg-red-500/30"
                    : "border-white/10 bg-white/[0.06] text-slate-300 hover:border-white/[0.16] hover:bg-white/[0.1]"
            )}
        >
            {recording
                ? <span className="relative flex items-center justify-center w-full h-full">
                    <Icons.MicOff className="w-4 h-4" aria-hidden="true" />
                    <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" aria-hidden="true" />
                  </span>
                : <Icons.Mic className="w-4 h-4" aria-hidden="true" />
            }
        </button>
    );
}
