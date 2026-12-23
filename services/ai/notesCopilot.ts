import type { Note, SessionLog } from '../../types/index';
import { sessionDateWords } from '../../utils/sessionDates';
import { openEndLines } from '../../utils/sessionFacts';
import { generateWithSchema } from './core';

export type CampaignNotesDigestScope = 'recent' | 'all';

export type CampaignNotesCitationSource = 'session-recap' | 'auto-note' | 'campaign-note';

export interface CampaignNotesCitation {
  source: CampaignNotesCitationSource;
  label: string;
  sessionDate?: string;
  snippet: string;
}

export interface CampaignNotesDigestResult {
  scope: CampaignNotesDigestScope;
  summary: string;
  highlights: string[];
  activeThreads: string[];
  mode: 'ai' | 'local';
}

export interface CampaignNotesAskResult {
  answer: string;
  citations: CampaignNotesCitation[];
  mode: 'ai' | 'local';
}

export interface NotesCopilotOptions {
  signal?: AbortSignal;
  isMockMode?: boolean;
  campaignContext?: string;
}

export const campaignNotesDigestSchema = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Concise 2-4 sentence digest of the campaign notes and session logs.',
    },
    highlights: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 5 concrete highlights from recaps, auto-generated log entries, and notes.',
    },
    activeThreads: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 5 unresolved leads, promises, or plot threads surfaced in the notes and logs.',
    },
  },
  required: ['summary', 'highlights', 'activeThreads'],
};

export const campaignNotesAskSchema = {
  type: 'object',
  properties: {
    answer: {
      type: 'string',
      description: 'Direct answer grounded strictly in the provided session logs, auto-notes, and campaign notes.',
    },
    citations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          source: {
            type: 'string',
            enum: ['session-recap', 'auto-note', 'campaign-note'],
          },
          label: { type: 'string' },
          sessionDate: { type: 'string' },
          snippet: { type: 'string' },
        },
        required: ['source', 'label', 'snippet'],
      },
    },
  },
  required: ['answer', 'citations'],
};

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'what',
  'when',
  'where',
  'which',
  'who',
  'whom',
  'whose',
  'why',
  'how',
  'have',
  'has',
  'had',
  'were',
  'was',
  'are',
  'our',
  'about',
  'into',
  'they',
  'them',
  'their',
  'there',
  'been',
  'did',
  'does',
  'any',
  'all',
  'can',
  'will',
  'tell',
  'know',
  'notes',
  'note',
  'session',
  'log',
  'logs',
]);

function isAbortSignal(value: unknown): value is AbortSignal {
  return (
    typeof value === 'object' &&
    value !== null &&
    'aborted' in value &&
    typeof (value as AbortSignal).aborted === 'boolean'
  );
}

/** Resolves the optional `AbortSignal` and options object from either trailing argument form. */
export function resolveNotesCopilotOptions(
  signalOrOptions?: AbortSignal | NotesCopilotOptions,
  maybeOptions?: NotesCopilotOptions,
): { signal?: AbortSignal; isMockMode: boolean; campaignContext?: string } {
  if (isAbortSignal(signalOrOptions)) {
    return {
      signal: signalOrOptions,
      isMockMode: Boolean(maybeOptions?.isMockMode),
      campaignContext: maybeOptions?.campaignContext,
    };
  }
  return {
    signal: signalOrOptions?.signal ?? maybeOptions?.signal,
    isMockMode: Boolean(signalOrOptions?.isMockMode ?? maybeOptions?.isMockMode),
    campaignContext: signalOrOptions?.campaignContext ?? maybeOptions?.campaignContext,
  };
}

/** A session's date as an answer writes it: the day in words, or the text itself when no day can be read from it. */
const dayWritten = (stored: string): string => sessionDateWords(stored) ?? stored;

function clip(text: string, maxChars = 320): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, maxChars - 1).trimEnd()}…`;
}

function sortedSessions(sessionLogs: SessionLog[]): SessionLog[] {
  return [...sessionLogs].sort((a, b) => {
    const aTime = Date.parse(a.sessionDate || '') || 0;
    const bTime = Date.parse(b.sessionDate || '') || 0;
    return bTime - aTime;
  });
}

function sortedNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => {
    const aTime = Date.parse(a.lastModified || a.createdAt || '') || 0;
    const bTime = Date.parse(b.lastModified || b.createdAt || '') || 0;
    return bTime - aTime;
  });
}

function selectScopeItems(
  notes: Note[],
  sessionLogs: SessionLog[],
  scope: CampaignNotesDigestScope,
): { notes: Note[]; sessions: SessionLog[]; open: string[] } {
  const orderedSessions = sortedSessions(sessionLogs);
  const orderedNotes = sortedNotes(notes);
  const open = openEndLines(sessionLogs);
  if (scope === 'recent') {
    return {
      sessions: orderedSessions.slice(0, 3),
      notes: orderedNotes.slice(0, 12),
      open,
    };
  }
  return {
    sessions: orderedSessions.slice(0, 20),
    notes: orderedNotes.slice(0, 40),
    open,
  };
}

interface IndexedSnippet {
  source: CampaignNotesCitationSource;
  label: string;
  sessionDate?: string;
  text: string;
}

function buildIndexedSnippets(notes: Note[], sessions: SessionLog[]): IndexedSnippet[] {
  const items: IndexedSnippet[] = [];

  for (const session of sessions) {
    const title = session.title?.trim() || 'Untitled Session';
    const date = session.sessionDate?.trim() || undefined;
    const recapParts = [
      session.recap?.trim(),
      session.playerRecap?.trim() ? `Player recap: ${session.playerRecap.trim()}` : '',
      session.notableEvents?.trim() ? `Notable events: ${session.notableEvents.trim()}` : '',
      session.looseEnds?.trim() ? `Left open at the time: ${session.looseEnds.trim()}` : '',
      session.runningNotes?.trim() ? `Running notes: ${session.runningNotes.trim()}` : '',
    ].filter(Boolean);

    if (recapParts.length > 0) {
      items.push({
        source: 'session-recap',
        label: title,
        ...(date ? { sessionDate: date } : {}),
        text: recapParts.join(' | '),
      });
    }

    for (const entry of session.structuredNotes || []) {
      if (!entry?.content?.trim() || entry.type === 'discovery-withdrawn') continue;
      const typeTag = entry.type ? ` (${entry.type})` : '';
      items.push({
        source: 'auto-note',
        label: `${title}${typeTag}`,
        ...(date ? { sessionDate: date } : {}),
        text: entry.content.trim(),
      });
    }
  }

  for (const note of notes) {
    const title = note.title?.trim() || 'Untitled Note';
    const tagLine = note.tags?.filter(Boolean).join(', ');
    const body = [note.content?.trim(), tagLine ? `Tags: ${tagLine}` : '']
      .filter(Boolean)
      .join(' | ');
    items.push({
      source: 'campaign-note',
      label: title,
      text: body || title,
    });
  }

  return items;
}

function buildPromptCorpus(notes: Note[], sessions: SessionLog[], open: string[]): string {
  const blocks: string[] = [];

  if (sessions.length > 0) {
    const sessionLines = sessions.map((session) => {
      const header = `[Session: ${session.title || 'Untitled'}${session.sessionDate ? ` | ${dayWritten(session.sessionDate)}` : ''} | ${session.status}]`;
      const parts: string[] = [header];
      if (session.recap?.trim()) parts.push(`Recap: ${clip(session.recap, 500)}`);
      if (session.playerRecap?.trim()) parts.push(`Player recap: ${clip(session.playerRecap, 400)}`);
      if (session.notableEvents?.trim()) parts.push(`Notable events: ${clip(session.notableEvents, 300)}`);
      if (session.looseEnds?.trim()) parts.push(`Left open at the time: ${clip(session.looseEnds, 300)}`);
      if (session.runningNotes?.trim()) parts.push(`Running notes: ${clip(session.runningNotes, 300)}`);
      const autoEntries = (session.structuredNotes || [])
        .filter((entry) => entry?.content?.trim() && entry.type !== 'discovery-withdrawn')
        .slice(0, 15)
        .map((entry) => {
          const kind = entry.type ? `[${entry.type}] ` : '';
          return `  - ${kind}${clip(entry.content, 220)}`;
        });
      if (autoEntries.length > 0) {
        parts.push(`Structured & auto-generated log entries:\n${autoEntries.join('\n')}`);
      }
      return parts.join('\n');
    });
    blocks.push(`=== SESSION LOGS ===\n${sessionLines.join('\n\n')}`);
  }

  if (open.length > 0) {
    blocks.push(`=== STILL OPEN (the GM's list) ===\n${open.map(line => `- ${line}`).join('\n')}`);
  }

  if (notes.length > 0) {
    const noteLines = notes.map((note) => {
      const tags = note.tags?.filter(Boolean).length ? ` [${note.tags.filter(Boolean).join(', ')}]` : '';
      return `[Note: ${note.title || 'Untitled'}${tags}]\n${clip(note.content || '(empty note)', 450)}`;
    });
    blocks.push(`=== CAMPAIGN NOTES ===\n${noteLines.join('\n\n')}`);
  }

  return blocks.join('\n\n');
}

function buildLocalDigest(
  { notes, sessions, open }: { notes: Note[]; sessions: SessionLog[]; open: string[] },
  scope: CampaignNotesDigestScope,
): CampaignNotesDigestResult {
  if (notes.length === 0 && sessions.length === 0) {
    return {
      scope,
      summary: 'No campaign notes or session logs have been recorded yet.',
      highlights: [],
      activeThreads: [],
      mode: 'local',
    };
  }

  const summaryParts: string[] = [];
  if (sessions.length > 0) {
    const latest = sessions[0];
    const leadRecap = latest.recap?.trim() || latest.playerRecap?.trim() || latest.runningNotes?.trim();
    summaryParts.push(
      leadRecap
        ? `${latest.title || 'Latest session'}: ${clip(leadRecap, 220)}`
        : `${sessions.length} ${sessions.length === 1 ? 'session log' : 'session logs'} recorded, led by ${latest.title || 'Untitled Session'}.`,
    );
  }
  if (notes.length > 0) {
    const topTitles = notes
      .slice(0, 3)
      .map((n) => n.title?.trim())
      .filter(Boolean)
      .join(', ');
    summaryParts.push(
      `${notes.length} ${notes.length === 1 ? 'campaign note' : 'campaign notes'} on file${topTitles ? ` (${topTitles})` : ''}.`,
    );
  }

  const highlights: string[] = [];
  for (const session of sessions.slice(0, 3)) {
    const recapText = session.recap?.trim() || session.playerRecap?.trim();
    if (recapText) {
      highlights.push(`${session.title}: ${clip(recapText, 160)}`);
    }
    for (const entry of (session.structuredNotes || []).slice(0, 2)) {
      if (entry?.content?.trim() && entry.type !== 'discovery-withdrawn' && highlights.length < 5) {
        highlights.push(`${session.title}: ${clip(entry.content, 150)}`);
      }
    }
  }
  for (const note of notes.slice(0, 3)) {
    if (highlights.length >= 5) break;
    highlights.push(
      `${note.title}: ${clip(note.content || 'Saved note without body text.', 150)}`,
    );
  }

  const activeThreads = open.slice(0, 5).map(line => clip(line, 160));
  for (const note of notes) {
    if (activeThreads.length >= 5) break;
    const lowerTags = (note.tags || []).map((t) => t.toLowerCase());
    if (
      lowerTags.some((t) => t.includes('plot') || t.includes('lead') || t.includes('todo') || t.includes('thread')) &&
      note.title?.trim()
    ) {
      activeThreads.push(note.title.trim());
    }
  }

  return {
    scope,
    summary: summaryParts.join(' '),
    highlights: highlights.slice(0, 5),
    activeThreads: activeThreads.slice(0, 5),
    mode: 'local',
  };
}

function tokenizeQuestion(question: string): string[] {
  const matches = question.toLowerCase().match(/[a-z0-9]{3,}/g) || [];
  return Array.from(new Set(matches.filter((token) => !STOPWORDS.has(token))));
}

function buildLocalAsk(
  question: string,
  notes: Note[],
  sessions: SessionLog[],
): CampaignNotesAskResult {
  const snippets = buildIndexedSnippets(notes, sessions);
  if (snippets.length === 0) {
    return {
      answer: 'There are no campaign notes or session logs recorded yet to answer this question.',
      citations: [],
      mode: 'local',
    };
  }

  const terms = tokenizeQuestion(question);
  const scored = snippets
    .map((item, idx) => {
      const hay = `${item.label} ${item.text}`.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (item.label.toLowerCase().includes(term)) score += 3;
        else if (hay.includes(term)) score += 2;
      }
      return { item, score, idx };
    })
    .filter((row) => (terms.length > 0 ? row.score > 0 : row.idx < 3))
    .sort((a, b) => b.score - a.score || a.idx - b.idx);

  if (scored.length === 0) {
    return {
      answer: `No mention matching "${clip(question, 90)}" appeared in your session logs or campaign notes yet.`,
      citations: [],
      mode: 'local',
    };
  }

  const top = scored.slice(0, 4).map((row) => row.item);
  const citations: CampaignNotesCitation[] = top.map((entry) => ({
    source: entry.source,
    label: entry.label,
    ...(entry.sessionDate ? { sessionDate: entry.sessionDate } : {}),
    snippet: clip(entry.text, 200),
  }));

  const summaryLines = citations
    .slice(0, 3)
    .map((c) => `${c.label}${c.sessionDate ? ` (${dayWritten(c.sessionDate)})` : ''}: ${c.snippet}`);

  return {
    answer: summaryLines.join(' '),
    citations,
    mode: 'local',
  };
}

/** Builds a deterministic offline story digest over the scoped notes and session logs. */
export function buildLocalCampaignNotesDigest(
  notes: Note[],
  sessionLogs: SessionLog[],
  scope: CampaignNotesDigestScope = 'recent',
): CampaignNotesDigestResult {
  const selected = selectScopeItems(notes, sessionLogs, scope);
  return buildLocalDigest(selected, scope);
}

/** Answers a question deterministically against all campaign notes and session logs. */
export function buildLocalCampaignNotesAsk(
  question: string,
  notes: Note[],
  sessionLogs: SessionLog[],
): CampaignNotesAskResult {
  const trimmed = question.trim();
  if (!trimmed) {
    throw new Error('Enter a question about your campaign notes or session logs.');
  }
  const selected = selectScopeItems(notes, sessionLogs, 'all');
  return buildLocalAsk(trimmed, selected.notes, selected.sessions);
}

export async function summarizeCampaignNotesAndLogs(
  notes: Note[],
  sessionLogs: SessionLog[],
  scope: CampaignNotesDigestScope = 'recent',
  signalOrOptions?: AbortSignal | NotesCopilotOptions,
  maybeOptions?: NotesCopilotOptions,
): Promise<CampaignNotesDigestResult> {
  const { signal, isMockMode, campaignContext } = resolveNotesCopilotOptions(signalOrOptions, maybeOptions);
  const selected = selectScopeItems(notes, sessionLogs, scope);

  if (isMockMode || (selected.notes.length === 0 && selected.sessions.length === 0)) {
    return buildLocalDigest(selected, scope);
  }

  const corpus = buildPromptCorpus(selected.notes, selected.sessions, selected.open);
  const instructions =
    'You are RealmWeaver’s Campaign Notes & Session Log Copilot. Summarize ONLY what appears in ' +
    'the provided session logs, auto-generated session entries, and campaign notes. Do not invent ' +
    'facts, NPCs, or events. Highlight concrete events and unresolved story threads.';
  const prompt =
    `Create a ${scope === 'recent' ? 'recent sessions & notes' : 'full campaign'} story digest from ` +
    `the records below.\n\n${corpus}`;

  const raw = await generateWithSchema(
    prompt,
    campaignNotesDigestSchema,
    instructions,
    {},
    'lite',
    campaignContext,
    signal,
  );

  const summary =
    typeof raw?.summary === 'string' && raw.summary.trim()
      ? raw.summary.trim()
      : buildLocalDigest(selected, scope).summary;
  const highlights = Array.isArray(raw?.highlights)
    ? raw.highlights.filter((v: unknown): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, 6)
    : [];
  const activeThreads = Array.isArray(raw?.activeThreads)
    ? raw.activeThreads.filter((v: unknown): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, 6)
    : [];

  return {
    scope,
    summary,
    highlights,
    activeThreads,
    mode: 'ai',
  };
}

export async function askCampaignNotesAndLogs(
  question: string,
  notes: Note[],
  sessionLogs: SessionLog[],
  signalOrOptions?: AbortSignal | NotesCopilotOptions,
  maybeOptions?: NotesCopilotOptions,
): Promise<CampaignNotesAskResult> {
  const trimmed = question.trim();
  if (!trimmed) {
    throw new Error('Enter a question about your campaign notes or session logs.');
  }

  const { signal, isMockMode, campaignContext } = resolveNotesCopilotOptions(signalOrOptions, maybeOptions);
  const selected = selectScopeItems(notes, sessionLogs, 'all');

  if (isMockMode || (selected.notes.length === 0 && selected.sessions.length === 0)) {
    return buildLocalAsk(trimmed, selected.notes, selected.sessions);
  }

  const corpus = buildPromptCorpus(selected.notes, selected.sessions, selected.open);
  const instructions =
    'You are RealmWeaver’s Campaign Notes & Session Log Q&A assistant. Answer the question ONLY ' +
    'using the provided session logs, structured auto-notes, and campaign notes. State clearly ' +
    'which session or note a detail comes from, or state if it has not appeared in the logs/notes yet.';
  const prompt = `Question: ${trimmed}\n\nRecords:\n${corpus}`;

  const raw = await generateWithSchema(
    prompt,
    campaignNotesAskSchema,
    instructions,
    {},
    'lite',
    campaignContext,
    signal,
  );

  const answer =
    typeof raw?.answer === 'string' && raw.answer.trim()
      ? raw.answer.trim()
      : buildLocalAsk(trimmed, selected.notes, selected.sessions).answer;

  const validSources = new Set<CampaignNotesCitationSource>([
    'session-recap',
    'auto-note',
    'campaign-note',
  ]);
  const citations: CampaignNotesCitation[] = Array.isArray(raw?.citations)
    ? raw.citations
        .filter(
          (item: unknown): item is Record<string, unknown> =>
            typeof item === 'object' && item !== null,
        )
        .map((item: Record<string, unknown>): CampaignNotesCitation | null => {
          const label = typeof item.label === 'string' ? item.label.trim() : '';
          const snippet = typeof item.snippet === 'string' ? item.snippet.trim() : '';
          if (!label && !snippet) return null;
          const rawSource = typeof item.source === 'string' ? item.source : 'campaign-note';
          const source: CampaignNotesCitationSource = validSources.has(
            rawSource as CampaignNotesCitationSource,
          )
            ? (rawSource as CampaignNotesCitationSource)
            : 'campaign-note';
          const sessionDate =
            typeof item.sessionDate === 'string' && item.sessionDate.trim()
              ? item.sessionDate.trim()
              : undefined;
          return {
            source,
            label: label || 'Campaign record',
            ...(sessionDate ? { sessionDate } : {}),
            snippet,
          };
        })
        .filter((item: CampaignNotesCitation | null): item is CampaignNotesCitation => item !== null)
        .slice(0, 6)
    : [];

  return {
    answer,
    citations,
    mode: 'ai',
  };
}
