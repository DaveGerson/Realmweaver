/**
 * RealmChat's conversations, one for each campaign. They outlive the widget, so changing campaign or visiting the
 * library loses nothing, and a late reply joins the conversation that asked. The talk and the unapproved drafts are
 * also saved for this browser tab, so a reload keeps them.
 *
 */
import { useMemo, useSyncExternalStore, type SetStateAction } from 'react';
import type { ChatMessage, DraftEntity } from '../../types/index';

interface Conversation {
  history: ChatMessage[];
  drafts: DraftEntity[];
  approvedLog: string[];
  /** What the last reply did to each draft it changed, by draft id. */
  draftNotes: Record<string, string>;
  /** The draft open for editing. */
  selectedDraftId: string | null;
  /** The message being typed. */
  input: string;
  /** The question being answered, if any: aborting it drops the reply. */
  request: AbortController | null;
}

const conversations = new Map<string, Conversation>();
const listeners = new Set<() => void>();
const talkKey = (campaignId: string) => `realmchat-history-${campaignId}`;
const workKey = (campaignId: string) => `realmchat-work-${campaignId}`;

function saved<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') as T | null ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // sessionStorage quota exceeded: it stays in memory
  }
}

/** Saves what a reload should keep, when `field` is part of it. */
function saveField(campaignId: string, field: keyof Conversation, { history, drafts, approvedLog }: Conversation): void {
  if (field === 'history') save(talkKey(campaignId), history);
  if (field === 'drafts' || field === 'approvedLog') save(workKey(campaignId), { drafts, approvedLog });
}

function read(campaignId: string): Conversation {
  let conversation = conversations.get(campaignId);
  if (!conversation) {
    conversation = {
      history: saved<ChatMessage[]>(talkKey(campaignId), []),
      drafts: [], approvedLog: [], draftNotes: {}, selectedDraftId: null, input: '', request: null,
      ...saved<Partial<Conversation>>(workKey(campaignId), {}),
    };
    conversations.set(campaignId, conversation);
  }
  return conversation;
}

function setterFor<K extends keyof Conversation>(campaignId: string, field: K) {
  return (next: SetStateAction<Conversation[K]>) => {
    const before = read(campaignId);
    const value = typeof next === 'function' ? (next as (prev: Conversation[K]) => Conversation[K])(before[field]) : next;
    const conversation = { ...before, [field]: value };
    conversations.set(campaignId, conversation);
    saveField(campaignId, field, conversation);
    listeners.forEach((listener) => listener());
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** One campaign's conversation. Its setters keep writing to that campaign, whichever is open when they run. */
export function useConversation(campaignId: string) {
  const conversation = useSyncExternalStore(subscribe, () => read(campaignId));
  const setters = useMemo(() => ({
    setHistory: setterFor(campaignId, 'history'),
    setDrafts: setterFor(campaignId, 'drafts'),
    setApprovedLog: setterFor(campaignId, 'approvedLog'),
    setDraftNotes: setterFor(campaignId, 'draftNotes'),
    setSelectedDraftId: setterFor(campaignId, 'selectedDraftId'),
    setInput: setterFor(campaignId, 'input'),
    setRequest: setterFor(campaignId, 'request'),
    /** The drafts now, for code that has waited since it was rendered. */
    currentDrafts: () => read(campaignId).drafts,
  }), [campaignId]);
  return { ...conversation, ...setters };
}

/** Forgets a deleted campaign's conversation, and drops an answer still on its way. */
export function forgetConversation(campaignId: string): void {
  conversations.get(campaignId)?.request?.abort();
  conversations.delete(campaignId);
  try {
    sessionStorage.removeItem(talkKey(campaignId));
    sessionStorage.removeItem(workKey(campaignId));
  } catch {
    // Without session storage nothing was kept.
  }
}

/** Forgets every conversation, as a page load does. */
export function resetConversationsForTests(): void {
  conversations.clear();
}
