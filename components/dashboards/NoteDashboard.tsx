
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Note, SessionLog } from '../../types/index';
import { useEntitySearch } from '@/hooks/useEntitySearch';
import { useRovingTabIndex } from '@/hooks/useRovingTabIndex';
import { useIncrementalList } from '@/hooks/useIncrementalList';
import { IncrementalListFooter } from '@/components/common/IncrementalListFooter';
import {
  askCampaignNotesAndLogs,
  summarizeCampaignNotesAndLogs,
  type CampaignNotesAskResult,
  type CampaignNotesCitationSource,
  type CampaignNotesDigestResult,
  type CampaignNotesDigestScope,
} from '@/services/aiService';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { EntityLink } from '../common/EntityLink';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { inputBaseClasses } from '../common/Textarea';
import { citationTarget } from '../../utils/citationTarget';
import { sessionDateWords } from '../../utils/sessionDates';
import { DashboardFrame } from './DashboardFrame';

type Navigate = (entityType: QuickCardEntityType, entityId: string) => void;

interface NoteDashboardProps {
  notes: Note[];
  sessionLogs?: SessionLog[];
  onNoteCreated: (data: Omit<Note, 'id' | 'createdAt' | 'lastModified'>) => void;
  onSelectNote: (id: string) => void;
  /** Given, the session or note an answer cites opens from its name. */
  onNavigate?: Navigate;
  isMockMode?: boolean;
  campaignContext?: string;
}

/**
 * The title-only creator. Compact and below the list (DashboardFrame's create
 * slot); the workspace focuses the title field when it opens.
 */
const NoteCreator: React.FC<{ onNoteCreated: (data: Omit<Note, 'id' | 'createdAt' | 'lastModified'>) => void; }> = ({ onNoteCreated }) => {
    const [title, setTitle] = React.useState('');
    const inputId = useId();

    const handleCreate = (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!title.trim()) return;
        onNoteCreated({
            title,
            content: '',
            tags: [],
        });
        setTitle('');
    };

    return (
        <form onSubmit={handleCreate} data-creation-active-panel="true" className="space-y-3">
            <div>
                <h2 className="font-serif text-lg font-semibold text-slate-100">New note</h2>
                <p className="mt-0.5 text-sm text-slate-400">
                    Quickly jot down a new idea, plot point, or to-do item.
                </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
                <label htmlFor={inputId} className="sr-only">Note title</label>
                <input
                    id={inputId}
                    type="text"
                    data-creation-first-field="true"
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    placeholder="e.g., The villain's secret plan..."
                    className={`${inputBaseClasses} min-h-10 min-w-0 flex-1 px-3 py-2 text-sm`}
                />
                <Button type="submit" disabled={!title.trim()} className="min-h-10 sm:flex-shrink-0">
                    <Icons.Plus className="w-4 h-4 mr-1.5" aria-hidden="true" />
                    Create Note
                </Button>
            </div>
        </form>
    );
};

/** Returns a color class for the completeness dot based on percentage 0-100. */
function completenessColor(pct: number): string {
  if (pct >= 67) return 'bg-green-500';
  if (pct >= 33) return 'bg-amber-500';
  return 'bg-red-500';
}

/** Completeness for a Note: title + content are the two key fields. */
function noteCompleteness(note: Note): number {
  const fields = [note.title, note.content];
  const filled = fields.filter(f => f && f.trim().length > 0).length;
  return Math.round((filled / fields.length) * 100);
}

const COPILOT_SOURCE_LABEL: Record<CampaignNotesCitationSource, string> = {
  'session-recap': 'Session recap',
  'auto-note': 'Auto-generated log',
  'campaign-note': 'Campaign note',
};

const COPILOT_QUICK_QUESTIONS: ReadonlyArray<string> = [
  'What loose ends are still open?',
  'What happened in our latest session?',
  'Which NPCs or discoveries were logged?',
];

type Citation = CampaignNotesAskResult['citations'][number];

/** The records an answer can cite. */
interface CitedRecords {
  notes: Note[];
  sessionLogs: SessionLog[];
  onNavigate?: Navigate;
}

/** The day of the session an answer cites, in words. Text that cannot be read as a date is shown as it was written. */
const citedDay = ({ sessionDate }: Citation) => sessionDate && (sessionDateWords(sessionDate) ?? sessionDate);

/** One place an answer came from. Its name opens it when it fits one session or note. */
function CitationItem({ citation, sessionLogs, notes, onNavigate }: { citation: Citation } & CitedRecords) {
  const day = citedDay(citation);
  const target = onNavigate && citationTarget(citation, sessionLogs, notes);
  return (
    <li className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 font-medium text-amber-100">
          {target ? (
            <EntityLink
              entityType={target.type}
              entityId={target.id}
              label={citation.label}
              onNavigate={onNavigate}
              className="text-inherit hover:text-amber-50"
            />
          ) : citation.label}
        </span>
        <span className="text-slate-400">
          {COPILOT_SOURCE_LABEL[citation.source] ?? citation.source}
        </span>
        {day && <span className="text-slate-400">· {day}</span>}
      </div>
      {citation.snippet && <p className="mt-1 text-slate-300 leading-relaxed">“{citation.snippet}”</p>}
    </li>
  );
}

/** An answer to the GM's question, with where each part of it came from. */
function Answer({ result, onSave, ...cited }: { result: CampaignNotesAskResult; onSave: () => void } & CitedRecords) {
  return (
    <div className="space-y-2.5 rounded-lg border border-white/10 bg-slate-950/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>Answer &amp; citations</span>
        <Button variant="secondary" size="sm" onClick={onSave}>
          <Icons.Save className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          Save as Note
        </Button>
      </div>
      <p className="text-sm leading-relaxed text-slate-100">{result.answer}</p>
      {result.citations.length > 0 ? (
        <ul className="space-y-1.5 pt-1">
          {result.citations.map((citation, idx) => (
            <CitationItem key={`qa-cit-${idx}`} citation={citation} {...cited} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const StoryDigestAndQaPanel: React.FC<{
  isMockMode: boolean;
  campaignContext?: string;
  onNoteCreated: (data: Omit<Note, 'id' | 'createdAt' | 'lastModified'>) => void;
} & CitedRecords> = ({ notes, sessionLogs, isMockMode, campaignContext, onNoteCreated, onNavigate }) => {
  const panelBodyId = useId();
  const questionInputId = useId();

  const [isOpen, setIsOpen] = useState(() => sessionLogs.length > 0);
  const [scope, setScope] = useState<CampaignNotesDigestScope>('recent');
  const [digestBusy, setDigestBusy] = useState(false);
  const [digestError, setDigestError] = useState<string | null>(null);
  const [digestResult, setDigestResult] = useState<CampaignNotesDigestResult | null>(null);
  const [digestSaved, setDigestSaved] = useState(false);

  const [question, setQuestion] = useState('');
  const [askBusy, setAskBusy] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [askResult, setAskResult] = useState<CampaignNotesAskResult | null>(null);
  const [askSavedQuestion, setAskSavedQuestion] = useState<string | null>(null);

  const digestAbortRef = useRef<AbortController | null>(null);
  const askAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      digestAbortRef.current?.abort();
      askAbortRef.current?.abort();
    };
  }, []);

  const autoNoteCount = useMemo(
    () =>
      sessionLogs.reduce(
        (sum, log) =>
          sum +
          (log.structuredNotes || []).filter(
            (entry) => entry?.content?.trim() && entry.type !== 'discovery-withdrawn',
          ).length,
        0,
      ),
    [sessionLogs],
  );

  const runDigest = async (selectedScope: CampaignNotesDigestScope = scope) => {
    digestAbortRef.current?.abort();
    const controller = new AbortController();
    digestAbortRef.current = controller;
    setDigestBusy(true);
    setDigestError(null);
    setDigestSaved(false);
    try {
      const result = await summarizeCampaignNotesAndLogs(
        notes,
        sessionLogs,
        selectedScope,
        controller.signal,
        { isMockMode, campaignContext },
      );
      if (controller.signal.aborted) return;
      setDigestResult(result);
    } catch (err) {
      if (controller.signal.aborted) return;
      setDigestError(err instanceof Error ? err.message : 'Unable to summarize notes and logs.');
    } finally {
      if (!controller.signal.aborted) setDigestBusy(false);
    }
  };

  const runAsk = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed) {
      setAskError('Enter a question about your campaign notes or session logs.');
      return;
    }
    askAbortRef.current?.abort();
    const controller = new AbortController();
    askAbortRef.current = controller;
    setAskBusy(true);
    setAskError(null);
    try {
      const result = await askCampaignNotesAndLogs(
        trimmed,
        notes,
        sessionLogs,
        controller.signal,
        { isMockMode, campaignContext },
      );
      if (controller.signal.aborted) return;
      setAskResult(result);
      setAskSavedQuestion(trimmed);
    } catch (err) {
      if (controller.signal.aborted) return;
      setAskError(err instanceof Error ? err.message : 'Unable to search notes and session logs.');
    } finally {
      if (!controller.signal.aborted) setAskBusy(false);
    }
  };

  const handleSaveDigestAsNote = () => {
    if (!digestResult) return;
    const title =
      digestResult.scope === 'recent'
        ? 'Story Digest — Recent Sessions & Notes'
        : 'Story Digest — Full Campaign';
    const blocks: string[] = [digestResult.summary];
    if (digestResult.highlights.length > 0) {
      blocks.push(`Highlights:\n${digestResult.highlights.map((h) => `- ${h}`).join('\n')}`);
    }
    if (digestResult.activeThreads.length > 0) {
      blocks.push(
        `Open Threads:\n${digestResult.activeThreads.map((t) => `- ${t}`).join('\n')}`,
      );
    }
    onNoteCreated({
      title,
      content: blocks.join('\n\n'),
      tags: ['Summary', 'Copilot'],
    });
    setDigestSaved(true);
  };

  const handleSaveAnswerAsNote = () => {
    if (!askResult) return;
    const q = askSavedQuestion || question.trim() || 'Campaign Log Question';
    const title = q.length > 64 ? `Log Q&A: ${q.slice(0, 61).trimEnd()}…` : `Log Q&A: ${q}`;
    const blocks: string[] = [`Question: ${q}`, `Answer: ${askResult.answer}`];
    if (askResult.citations.length > 0) {
      blocks.push(
        `Citations:\n${askResult.citations
          .map(
            (c) =>
              `- [${[c.label, citedDay(c)].filter(Boolean).join(' · ')}] ${c.snippet}`,
          )
          .join('\n')}`,
      );
    }
    onNoteCreated({
      title,
      content: blocks.join('\n\n'),
      tags: ['Log Q&A', 'Copilot'],
    });
  };

  return (
    <section
      aria-label="Story Digest and Log Q&A"
      className="mb-6 rounded-xl border border-white/[0.08] bg-white/[0.025] shadow-card"
    >
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelBodyId}
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3.5 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-300/25 bg-amber-300/10 text-amber-200">
            <Icons.Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <span className="block font-serif text-base font-semibold text-slate-100">
              Story Digest &amp; Log Q&amp;A
            </span>
            <span className="block text-xs text-slate-400">
              {sessionLogs.length} {sessionLogs.length === 1 ? 'session log' : 'session logs'} ·{' '}
              {autoNoteCount} auto-notes · {notes.length} {notes.length === 1 ? 'note' : 'notes'}
            </span>
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-300">
          {isOpen ? 'Hide' : 'Open'}
          {isOpen ? (
            <Icons.ChevronUp className="h-4 w-4 text-slate-400" aria-hidden="true" />
          ) : (
            <Icons.ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
          )}
        </span>
      </button>

      {isOpen ? (
        <div
          id={panelBodyId}
          className="grid grid-cols-1 gap-4 border-t border-white/[0.07] p-4 lg:grid-cols-2"
        >
          {/* Digest Column */}
          <div className="space-y-3 rounded-xl border border-white/[0.07] bg-slate-950/45 p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-serif text-base font-semibold text-slate-100">
                  Campaign story digest
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Summarize session recaps, auto-generated log entries, and campaign notes.
                </p>
              </div>
              <Button
                size="sm"
                disabled={digestBusy}
                onClick={() => void runDigest(scope)}
              >
                <Icons.Sparkles className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {digestBusy ? 'Summarizing…' : 'Summarize'}
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Digest scope">
              {(
                [
                  { id: 'recent', label: 'Recent logs & notes' },
                  { id: 'all', label: 'All campaign logs & notes' },
                ] as const
              ).map((opt) => {
                const active = scope === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setScope(opt.id)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
                      active
                        ? 'border-amber-300/60 bg-amber-300/15 text-amber-100'
                        : 'border-white/10 bg-slate-950/60 text-slate-300 hover:border-white/20 hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {digestError ? (
              <p
                role="alert"
                className="rounded-lg border border-red-400/20 bg-red-500/[0.08] p-2.5 text-xs text-red-100"
              >
                {digestError}
              </p>
            ) : null}

            {digestResult ? (
              <div className="space-y-2.5 rounded-lg border border-white/10 bg-slate-950/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <span>
                    {digestResult.mode === 'ai' ? 'AI digest' : 'Offline digest'}
                  </span>
                  <Button variant="secondary" size="sm" onClick={handleSaveDigestAsNote}>
                    <Icons.Save className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    Save as Note
                  </Button>
                </div>
                <p className="text-sm leading-relaxed text-slate-100">{digestResult.summary}</p>
                {digestResult.highlights.length > 0 ? (
                  <ul className="list-disc space-y-1 pl-5 text-xs text-slate-300">
                    {digestResult.highlights.map((item, idx) => (
                      <li key={`digest-hl-${idx}`}>{item}</li>
                    ))}
                  </ul>
                ) : null}
                {digestResult.activeThreads.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] uppercase tracking-wider text-slate-400">
                      Open threads:
                    </span>
                    {digestResult.activeThreads.map((thread, idx) => (
                      <span
                        key={`digest-th-${idx}`}
                        className="rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-xs text-amber-100"
                      >
                        {thread}
                      </span>
                    ))}
                  </div>
                ) : null}
                {digestSaved ? (
                  <p role="status" className="text-xs text-amber-200">
                    Saved digest as a campaign note.
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Q&A Column */}
          <div className="space-y-3 rounded-xl border border-white/[0.07] bg-slate-950/45 p-3.5">
            <div>
              <h3 className="font-serif text-base font-semibold text-slate-100">
                Ask session logs &amp; notes
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Query across session recaps, auto-generated discoveries/creations, and notes with citations.
              </p>
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void runAsk(question);
              }}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <label htmlFor={questionInputId} className="sr-only">
                Ask session logs and notes
              </label>
              <input
                id={questionInputId}
                type="text"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="Ask who we met, when a clue came up, or what’s unresolved…"
                className={`${inputBaseClasses} min-h-10 min-w-0 flex-1 px-3 py-2 text-sm`}
              />
              <Button type="submit" size="sm" disabled={askBusy} className="min-h-10 sm:shrink-0">
                <Icons.Search className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {askBusy ? 'Asking…' : 'Ask'}
              </Button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {COPILOT_QUICK_QUESTIONS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={askBusy}
                  onClick={() => {
                    setQuestion(chip);
                    void runAsk(chip);
                  }}
                  className="rounded-full border border-white/10 bg-slate-950/60 px-2.5 py-1 text-left text-xs text-slate-300 transition-colors hover:border-amber-300/40 hover:text-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 disabled:opacity-50"
                >
                  {chip}
                </button>
              ))}
            </div>

            {askError ? (
              <p
                role="alert"
                className="rounded-lg border border-red-400/20 bg-red-500/[0.08] p-2.5 text-xs text-red-100"
              >
                {askError}
              </p>
            ) : null}

            {askResult ? (
              <Answer result={askResult} onSave={handleSaveAnswerAsNote} notes={notes} sessionLogs={sessionLogs} onNavigate={onNavigate} />
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
};

export const NoteDashboard: React.FC<NoteDashboardProps> = ({
  notes,
  sessionLogs = [],
  onNoteCreated,
  onSelectNote,
  onNavigate,
  isMockMode = false,
  campaignContext,
}) => {
  // Sort by most-recently modified, then normalize title->name for the hook
  const normalizedNotes = useMemo(
    () => [...notes]
      .sort((a, b) => new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime())
      .map(n => ({ ...n, name: n.title })),
    [notes],
  );

  const { filteredEntities: filteredNormalized, searchTerm, setSearchTerm } = useEntitySearch(
    normalizedNotes,
    ['name', 'content'],
  );

  // Re-associate back to originals to preserve type safety
  const filteredNotes = useMemo(() => {
    const ids = new Set(filteredNormalized.map(n => n.id));
    return normalizedNotes.filter(n => ids.has(n.id));
  }, [filteredNormalized, normalizedNotes]);
  const incremental = useIncrementalList(filteredNotes, { resetKey: searchTerm });
  const { getRovingProps } = useRovingTabIndex({
    direction: 'both', columns: { base: 1, sm: 2, xl: 3 },
    // N4: above ~100 cards the grid renders a growing prefix; let arrow /
    // End navigation reach past it (the window grows, then focus lands).
    itemCount: filteredNotes.length,
    onRequestIndex: incremental.ensureIndexVisible,
  });

  const list = (
    <div>
      <StoryDigestAndQaPanel
        notes={notes}
        sessionLogs={sessionLogs}
        isMockMode={isMockMode}
        campaignContext={campaignContext}
        onNoteCreated={onNoteCreated}
        onNavigate={onNavigate}
      />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <h2 className="text-2xl font-semibold font-serif text-slate-100">All notes ({notes.length})</h2>
        <div className="relative w-full sm:max-w-xs">
          <Icons.Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" aria-hidden="true" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Search notes..."
            aria-label="Search notes"
            className={`${inputBaseClasses} w-full pl-9 pr-3 py-2 text-sm`}
          />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {incremental.visibleItems.map((note, index) => {
          const pct = noteCompleteness(note);
          return (
            <button
              key={note.id}
              onClick={() => onSelectNote(note.id)}
              {...getRovingProps(index)}
              className="card-parchment relative flex h-40 flex-col rounded-xl border border-white/[0.07] border-l-2 border-l-slate-400/60 p-4 text-left shadow-card transition-all hover:-translate-y-0.5 hover:border-white/[0.12] hover:border-l-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 group"
            >
              {/* Completeness dot */}
              <span
                className={`absolute top-2 right-2 w-1.5 h-1.5 rounded-full ${completenessColor(pct)}`}
                title={`${pct}% complete`}
              />
              <div className="flex justify-between items-start w-full mb-2 pr-4">
                <h3 className="font-serif text-[17px] font-semibold text-slate-100 truncate pr-2">{note.title}</h3>
                <Icons.Notes className="w-4 h-4 text-slate-500 flex-shrink-0" aria-hidden="true" />
              </div>
              <p className="text-sm text-slate-400 line-clamp-3 flex-grow">{note.content || <span className="italic text-slate-500">Empty note…</span>}</p>
              <div className="mt-2 flex items-end justify-between gap-2">
                <div className="flex min-w-0 gap-1.5 overflow-hidden">
                    {/* Dedupe + drop empty entries at render time: notes persisted
                        before the NoteEditor commit-time cleanup (or created via
                        import/AI, which doesn't clean tags) can still carry
                        duplicate/empty tags, which would otherwise produce a
                        duplicate React key and an empty pill (finding #108). */}
                    {Array.from(new Set(note.tags.filter(Boolean))).map((tag, i) => (
                        <span key={`${tag}-${i}`} className="flex-shrink-0 rounded-full border border-white/[0.08] bg-white/[0.05] px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-slate-300">{tag}</span>
                    ))}
                </div>
                <time dateTime={note.lastModified} className="flex-shrink-0 text-[10px] tabular-nums text-slate-500">
                  {new Date(note.lastModified).toLocaleDateString()}
                </time>
              </div>
            </button>
          );
        })}
        {filteredNotes.length === 0 && notes.length > 0 && (
            <div className="sm:col-span-2 xl:col-span-3 text-center py-8">
                <Icons.Search className="w-8 h-8 mx-auto mb-2 text-slate-700" aria-hidden="true" />
                <p className="text-slate-400">No notes match "{searchTerm}"</p>
            </div>
        )}
        {notes.length === 0 && (
            <div className="sm:col-span-2 xl:col-span-3 text-center py-10">
                <Icons.Notes className="w-12 h-12 mx-auto mb-3 text-slate-700" aria-hidden="true" />
                <p className="text-sm italic text-slate-400">No notes yet. Start scribbling — jot the first one below.</p>
            </div>
        )}
      </div>
      <IncrementalListFooter
        hasMore={incremental.hasMore}
        remaining={incremental.remaining}
        visibleCount={incremental.visibleCount}
        totalCount={incremental.totalCount}
        showMore={incremental.showMore}
        sentinelRef={incremental.sentinelRef}
        noun="notes"
      />
    </div>
  );

  return (
    <DashboardFrame
      eyebrow="World"
      icon="Notes"
      title="Campaign Notes"
      description="Loose thoughts, rulings and reminders — everything that doesn't have a home yet."
      createLabel="Jot down a note"
      createDescription="Capture a thought, ruling, reminder, or to-do. You can add details after creating the note."
      list={list}
      create={<NoteCreator onNoteCreated={onNoteCreated} />}
    />
  );
};
