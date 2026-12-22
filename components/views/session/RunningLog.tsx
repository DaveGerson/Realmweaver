
import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import type { SessionLog } from '@/types';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { twMerge } from 'tailwind-merge';
import { campaignService } from '@/services/campaignService';
import { MentionInput } from '@/components/common/MentionInput';
import { useToast } from '@/hooks/useToast';
import { CanonCapturePicker } from '@/components/common/CanonCapturePicker';
import { buildCanonDraft } from '@/utils/canonCapture';
import type { CanonEntityKind } from '@/utils/canonCapture';
import { resolveSceneById } from '@/utils/storyDerivations';

const NOTE_TAG_OPTIONS = ['Combat', 'NPC', 'Decision', 'Loot', 'Discovery'] as const;

const DISCOVERY_STYLE = {
    text: 'text-fuchsia-300',
    border: 'border-l-2 border-l-fuchsia-500 pl-2',
    icon: <Icons.Eye className="w-3.5 h-3.5 text-fuchsia-400 flex-shrink-0" />,
};

const ENTRY_TYPE_STYLES: Record<string, { text: string; border: string; icon: React.ReactNode }> = {
    'scene-transition': {
        text: 'text-blue-300',
        border: 'border-l-2 border-l-blue-500 pl-2',
        icon: <Icons.Scenes className="w-3.5 h-3.5 text-blue-400 flex-shrink-0" />,
    },
    'combat': {
        text: 'text-red-300',
        border: 'border-l-2 border-l-red-500 pl-2',
        icon: <Icons.Combat className="w-3.5 h-3.5 text-red-400 flex-shrink-0" />,
    },
    'npc-created': {
        text: 'text-green-300',
        border: 'border-l-2 border-l-green-500 pl-2',
        icon: <Icons.NPCs className="w-3.5 h-3.5 text-green-400 flex-shrink-0" />,
    },
    // A Location/Item/Note promoted from a note ("Make this canon") — the
    // same save glyph as the action that produced it.
    'entity-created': {
        text: 'text-emerald-300',
        border: 'border-l-2 border-l-emerald-500 pl-2',
        icon: <Icons.Save className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />,
    },
    'dice-roll': {
        text: 'text-amber-300',
        border: 'border-l-2 border-l-amber-500 pl-2',
        icon: <Icons.Dice className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />,
    },
    'coach-used': {
        text: 'text-amber-300',
        border: 'border-l-2 border-l-amber-500 pl-2',
        icon: <Icons.Coach className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />,
    },
    // A plot clock ticked — the world moved on its own (yellow: the plot accent).
    'world-moved': {
        text: 'text-yellow-300',
        border: 'border-l-2 border-l-yellow-500 pl-2',
        icon: <Icons.Clock className="w-3.5 h-3.5 text-yellow-400 flex-shrink-0" />,
    },
    // What the party, or one character, learned (fuchsia: the secret accent).
    'discovery': DISCOVERY_STYLE,
    'discovery-alone': DISCOVERY_STYLE,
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

    // Mobile-only: quick-add bar is collapsed by default, expands on focus
    const [mobileExpanded, setMobileExpanded] = useState(false);

    // Inline editing state: tracks which note (if any) is being edited
    const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
    const [editingNoteContent, setEditingNoteContent] = useState('');

    // "Make this canon" (Monte Cook's improv-canon-capture posture): tracks
    // which MANUAL note (if any) currently has its inline picker open.
    const [canonNoteId, setCanonNoteId] = useState<string | null>(null);

    const recognitionRef = useRef<SpeechRecognition | null>(null);
    const noteInputWrapperRef = useRef<HTMLDivElement>(null);
    const mobileInputRef = useRef<HTMLInputElement>(null);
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
            const inputEl = noteInputWrapperRef.current?.querySelector<HTMLElement>('input, textarea');
            inputEl?.focus();
            // Claim the keystroke: preventDefault keeps "/" out of the newly
            // focused field and tells App's global shortcut handler (which
            // checks e.defaultPrevented) not to also open the command palette;
            // stopPropagation keeps it from bubbling any further.
            e.preventDefault();
            e.stopPropagation();
        };
        document.addEventListener('keydown', handleSlash);
        return () => document.removeEventListener('keydown', handleSlash);
    }, []);

    const filteredNotes = useMemo(() => {
        const notes = sessionLog.structuredNotes || [];
        if (!showImportantOnly) return notes;
        return notes.filter(n => n.isImportant);
    }, [sessionLog.structuredNotes, showImportantOnly]);

    const handleAddNote = () => {
        if (!noteInput.trim()) return;
        campaignService.addSessionRunnerNote(noteInput.trim(), noteMentionedEntityIds, 'manual', noteTags);
        setNoteInput('');
        setNoteTags([]);
        setNoteMentionedEntityIds([]);
    };

    const handleMobileQuickAdd = (value: string) => {
        if (!value.trim()) return;
        campaignService.addSessionRunnerNote(value.trim(), [], 'manual', []);
        setMobileExpanded(false);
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

    return (
        <>
            {/* ------------------------------------------------------------------ */}
            {/* Full running-log panel (desktop: always; mobile: active tab only)  */}
            {/* ------------------------------------------------------------------ */}
            <div className={twMerge(
                "flex-shrink-0 bg-slate-900 border-t border-slate-700 flex flex-col",
                "h-48 md:h-64 lg:h-72",
                fullLogVisible ? "flex" : "hidden md:flex"
            )}>
                <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800">
                    <h2 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Running Log</h2>
                    <div className="flex items-center gap-3">
                        <button
                            onClick={() => setShowImportantOnly(prev => !prev)}
                            className={twMerge(
                                "flex items-center gap-1 text-xs px-2 py-0.5 rounded-md transition-colors",
                                showImportantOnly
                                    ? "bg-amber-900/40 text-amber-400 border border-amber-700/50"
                                    : "text-slate-500 hover:text-slate-400"
                            )}
                        >
                            <Icons.Star className="w-3 h-3" />
                            {showImportantOnly ? 'Important Only' : 'Show All'}
                        </button>
                        <span className="text-xs text-slate-600">{sessionLog.structuredNotes?.length || 0} entries</span>
                    </div>
                </div>
                <div className="flex-1 overflow-y-auto px-4 py-2 space-y-1">
                    {filteredNotes.map(note => {
                        const typeStyle = note.type && note.type !== 'manual' ? ENTRY_TYPE_STYLES[note.type] : null;
                        const isEditing = editingNoteId === note.id;
                        const isManualNote = !note.type || note.type === 'manual';
                        return (
                            <React.Fragment key={note.id}>
                            <div
                                className={twMerge(
                                    "flex items-start gap-2 text-sm py-0.5 group",
                                    typeStyle?.border
                                )}
                            >
                                <span className="text-slate-600 text-xs font-mono flex-shrink-0 mt-0.5">
                                    {new Date(note.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                                {typeStyle?.icon}
                                {isEditing ? (
                                    <div className="flex-1 flex items-center gap-1 min-w-0">
                                        <input
                                            type="text"
                                            value={editingNoteContent}
                                            onChange={e => setEditingNoteContent(e.target.value)}
                                            onKeyDown={e => {
                                                if (e.key === 'Enter') commitEdit();
                                                if (e.key === 'Escape') cancelEdit();
                                            }}
                                            autoFocus
                                            className="flex-1 min-w-0 bg-slate-800 border border-amber-500/50 rounded px-2 py-0.5 text-sm text-slate-200 focus:outline-none focus:ring-1 focus:ring-amber-500"
                                        />
                                        <button
                                            onClick={commitEdit}
                                            className="flex-shrink-0 p-0.5 rounded text-green-400 hover:text-green-300"
                                            title="Save (Enter)"
                                        >
                                            <Icons.Check className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                            onClick={cancelEdit}
                                            className="flex-shrink-0 p-0.5 rounded text-slate-500 hover:text-slate-300"
                                            title="Cancel (Escape)"
                                        >
                                            <Icons.X className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                ) : (
                                    <span className={twMerge("flex-1 min-w-0", typeStyle?.text || "text-slate-300")}>
                                        {note.content}
                                    </span>
                                )}
                                {note.tags && note.tags.length > 0 && !isEditing && (
                                    <div className="flex gap-1 flex-shrink-0">
                                        {note.tags.map(tag => (
                                            <span key={tag} className="text-xs px-1.5 py-0.5 rounded bg-slate-700 text-slate-400">{tag}</span>
                                        ))}
                                    </div>
                                )}
                                {/* Action buttons: always visible on mobile (touch-first), hover-reveal on desktop */}
                                <div className={twMerge("flex-shrink-0 flex items-center gap-1", isEditing && "hidden")}>
                                    {/* Edit button */}
                                    <button
                                        onClick={() => startEditing(note.id, note.content)}
                                        className="opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity text-slate-600 hover:text-amber-400"
                                        title="Edit note"
                                    >
                                        <Icons.Edit className="w-3.5 h-3.5" />
                                    </button>
                                    {/* Star/importance toggle */}
                                    <button
                                        onClick={() => campaignService.toggleNoteImportance(note.id)}
                                        className="opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
                                        title={note.isImportant ? 'Unmark important' : 'Mark important'}
                                    >
                                        <Icons.Star
                                            className={twMerge(
                                                "w-3.5 h-3.5 transition-colors",
                                                note.isImportant
                                                    ? "text-amber-400 fill-amber-400"
                                                    : "text-slate-600 hover:text-slate-400"
                                            )}
                                        />
                                    </button>
                                    {/* Make this canon — Monte Cook's improv-canon-capture posture: promote a MANUAL note into a real entity at near-zero cost */}
                                    {isManualNote && (
                                        <button
                                            onClick={() => setCanonNoteId(prev => (prev === note.id ? null : note.id))}
                                            className="opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity text-slate-600 hover:text-emerald-400"
                                            aria-label="Make this canon"
                                            title="Make this canon"
                                        >
                                            <Icons.Save className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                    {/* Delete button */}
                                    <button
                                        onClick={() => {
                                            campaignService.deleteSessionNote(note.id);
                                            setCanonNoteId(prev => (prev === note.id ? null : prev));
                                        }}
                                        className="opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity text-slate-600 hover:text-red-400"
                                        title="Delete note"
                                    >
                                        <Icons.Trash className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>
                            {canonNoteId === note.id && (
                                <div className="pl-6 pb-2">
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
                        <p className="text-xs text-slate-600 italic">
                            {showImportantOnly ? 'No important notes. Star a note to mark it important.' : 'No notes yet. Add notes below.'}
                        </p>
                    )}
                </div>
                <div className="px-4 py-2 border-t border-slate-800 space-y-2">
                    <div className="flex gap-1">
                        {NOTE_TAG_OPTIONS.map(tag => (
                            <button
                                key={tag}
                                onClick={() => toggleTag(tag)}
                                className={twMerge(
                                    "text-xs px-2 py-0.5 rounded-md transition-colors border",
                                    noteTags.includes(tag)
                                        ? "bg-amber-900/40 text-amber-300 border-amber-600/50"
                                        : "bg-slate-800 text-slate-500 border-slate-700 hover:text-slate-400 hover:border-slate-600"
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
                            textareaClassName="bg-slate-800 border-slate-700 placeholder-slate-500 focus:border-amber-500 focus:ring-amber-500/30 py-1.5"
                            aria-label="Session note input"
                        />
                        </div>
                        {hasSpeechRecognition && (
                            <button
                                onClick={handleToggleMic}
                                title={isRecording ? 'Stop recording' : 'Start voice capture'}
                                className={twMerge(
                                    "flex-shrink-0 flex items-center justify-center w-9 rounded-lg transition-colors",
                                    isRecording
                                        ? "bg-red-600 hover:bg-red-500 text-white"
                                        : "bg-slate-700 hover:bg-slate-600 text-slate-300"
                                )}
                            >
                                {isRecording
                                    ? <span className="relative flex items-center justify-center w-full h-full">
                                        <Icons.MicOff className="w-4 h-4" />
                                        <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
                                      </span>
                                    : <Icons.Mic className="w-4 h-4" />
                                }
                            </button>
                        )}
                        <Button
                            variant="primary"
                            size="sm"
                            onClick={handleAddNote}
                            disabled={!noteInput.trim()}
                            className="flex-shrink-0"
                        >
                            Add
                        </Button>
                    </div>
                </div>
            </div>

            {/* ------------------------------------------------------------------ */}
            {/* Mobile persistent note bar — shown on Scenes and Tools tabs only   */}
            {/* Allows DMs to add notes from any tab without switching to Active.  */}
            {/* ------------------------------------------------------------------ */}
            {(mobileTab === 'scenes' || mobileTab === 'tools') && (
                <div className="md:hidden flex-shrink-0 bg-slate-900 border-t border-slate-700">
                    {mobileExpanded ? (
                        <div className="flex items-center gap-2 px-3 py-2">
                            <input
                                ref={mobileInputRef}
                                type="text"
                                placeholder="Add note..."
                                autoFocus
                                className="flex-1 min-w-0 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                                onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                        handleMobileQuickAdd((e.target as HTMLInputElement).value);
                                        (e.target as HTMLInputElement).value = '';
                                    }
                                    if (e.key === 'Escape') setMobileExpanded(false);
                                }}
                            />
                            <Button
                                variant="primary"
                                size="sm"
                                onClick={() => {
                                    const val = mobileInputRef.current?.value ?? '';
                                    handleMobileQuickAdd(val);
                                    if (mobileInputRef.current) mobileInputRef.current.value = '';
                                }}
                                className="flex-shrink-0"
                            >
                                Add
                            </Button>
                            <Button
                                variant="icon"
                                onClick={() => setMobileExpanded(false)}
                                aria-label="Collapse note input"
                                className="flex-shrink-0"
                            >
                                <Icons.X className="w-4 h-4" />
                            </Button>
                        </div>
                    ) : (
                        <button
                            onClick={() => setMobileExpanded(true)}
                            className="w-full flex items-center gap-2 px-4 py-2.5 text-left text-sm text-slate-500 hover:text-slate-300 transition-colors min-h-[44px]"
                            aria-label="Add session note"
                        >
                            <Icons.Plus className="w-4 h-4 flex-shrink-0 text-amber-600" />
                            <span>Add note...</span>
                            <span className="ml-auto text-xs text-slate-600">{sessionLog.structuredNotes?.length || 0} notes</span>
                        </button>
                    )}
                </div>
            )}
        </>
    );
};
