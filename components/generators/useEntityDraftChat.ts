/**
 * The conversation behind "Create via Chat": its messages, the unsaved draft beside it, and how a reply reaches that
 * draft. Open it when a reply lands in the wrong draft or overwrites what the GM typed.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useAiRequest } from '@/hooks/useAiRequest';
import { useDashboardCreationWorkspace } from '@/components/common/DashboardCreationWorkspace';
import { chatWithRealmWeaver } from '@/services/aiService';
import { campaignService } from '@/services/campaignService';
import type { ChatMessage, DraftEntity, RealmChatResponse } from '@/types/index';
import { newId } from '@/utils/newId';

/** The kinds of record "Create via Chat" can draft. */
export type ChatEntityType = 'npc' | 'location' | 'faction' | 'item' | 'adventure' | 'article' | 'scene';

type DraftData = Record<string, unknown>;

const TYPE_LABELS: Record<ChatEntityType, string> = {
  npc: 'NPC', location: 'Location', faction: 'Faction', item: 'Item', adventure: 'Adventure', article: 'Article', scene: 'Scene',
};

/** The record kind in the GM's words, e.g. "NPC". */
export function entityTypeLabel(entityType: ChatEntityType): string {
  return TYPE_LABELS[entityType] ?? 'Entity';
}

function message(role: ChatMessage['role'], text: string, suggestions?: string[]): ChatMessage {
  return { id: newId(), role, text, suggestions, timestamp: Date.now() };
}

function greeting(entityType: ChatEntityType): ChatMessage {
  const label = entityTypeLabel(entityType);
  return {
    ...message(
      'model',
      `Hi! I'm ready to help you create a new ${label}. Tell me what you have in mind, or I can suggest some ideas.`,
      [`Random ${label}`, `Suggest a unique ${label}`, 'I have a specific idea'],
    ),
    id: 'init',
  };
}

/**
 * The reply's version of this draft. The model sometimes answers with a placeholder ID ("entity-1"), so a lone draft
 * of the same kind counts. Several of them are ideas to talk about, and none replaces the preview.
 */
function draftInReply(drafts: DraftEntity[], draftId: string, entityType: ChatEntityType): DraftEntity | undefined {
  const sameKind = drafts.filter(draft => draft.type === entityType);
  return sameKind.find(draft => draft.id === draftId) ?? (sameKind.length === 1 ? sameKind[0] : undefined);
}

function sameValue(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** Lays the reply over the draft, keeping every field the GM changed after `sent` went to the AI. */
function mergeReply(current: DraftData, sent: DraftData, reply: DraftData): DraftData {
  const untouched = Object.entries(reply).filter(([field]) => sameValue(current[field], sent[field]));
  return { ...current, ...Object.fromEntries(untouched) };
}

interface EntityDraftChatOptions {
  entityType: ChatEntityType;
  initialData: DraftData;
  isMockMode: boolean;
  campaignContext?: string;
}

/** Runs one chat about one unsaved draft. Opening another document starts both afresh. */
export function useEntityDraftChat({ entityType, initialData, isMockMode, campaignContext }: EntityDraftChatOptions) {
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [draftData, setDraftData] = useState<DraftData>(initialData);
  const [draftId, setDraftId] = useState<string>(newId()); // Local session ID for the draft
  const [isFinalizing, setIsFinalizing] = useState(false);
  const { run, cancel, isLoading } = useAiRequest<RealmChatResponse>();
  const workspace = useDashboardCreationWorkspace();
  const requestSerialRef = useRef(0);
  const activeCampaignId = useSyncExternalStore(
    campaignService.subscribe,
    () => campaignService.getState().activeCampaignId,
  );
  const shownDocumentRef = useRef<string | null>(activeCampaignId);

  function stopWaiting() {
    requestSerialRef.current += 1;
    cancel();
    workspace?.reportBusy(false);
  }

  // Reset the chat session and abort any in-flight request if the open
  // document changes so an unsaved draft can never cross campaigns.
  useLayoutEffect(() => {
    if (shownDocumentRef.current === activeCampaignId) return;
    shownDocumentRef.current = activeCampaignId;
    stopWaiting();
    setDraftId(newId());
    setDraftData(initialData);
    setHistory([greeting(entityType)]);
    setInput('');
    setIsFinalizing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a document switch starts afresh
  }, [activeCampaignId]);

  // Initial greeting
  useEffect(() => {
    setHistory(prev => prev.length === 0 ? [greeting(entityType)] : prev);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only by design
  }, []);

  function applyReply(response: RealmChatResponse, sent: DraftData) {
    setHistory(prev => [...prev, message('model', response.message, response.suggestions)]);
    const updated = draftInReply(response.draftEntities, draftId, entityType);
    if (updated) setDraftData(prev => mergeReply(prev, sent, updated.data as DraftData));
  }

  async function send(text: string) {
    if (!text.trim()) return;
    const requestSerial = ++requestSerialRef.current;
    const sendDocumentId = campaignService.getState().activeCampaignId;
    workspace?.reportBusy(true);
    const conversation = [...history, message('user', text)];
    setHistory(conversation);
    setInput('');

    // The draft goes along so the AI knows its current state.
    const currentDraft = { id: draftId, type: entityType, status: 'draft', data: draftData } as DraftEntity;
    const context = `${campaignContext || ''}\nUser is using the "Create via Chat" tool for a specific ${entityType}.`;

    // useAiRequest aborts this on unmount (and on Cancel), and reports a
    // response that lands afterwards as 'cancelled' so it is never applied.
    const outcome = await run(signal => chatWithRealmWeaver(
      conversation,
      [currentDraft],
      [], // No approved log needed for focused session
      context,
      'standard', // balanced speed/quality tier
      isMockMode,
      entityType,
      signal,
    ));
    if (requestSerial === requestSerialRef.current) workspace?.reportBusy(false);
    if (outcome.status === 'cancelled') return;
    if (campaignService.getState().activeCampaignId !== sendDocumentId) return;
    if (outcome.status === 'success') {
      applyReply(outcome.data, draftData);
      return;
    }
    console.error(outcome.error);
    setHistory(prev => [...prev, message('model', 'Sorry, I encountered an error talking to the Weave.')]);
  }

  function updateDraft(changes: DraftData) {
    setDraftData(prev => ({ ...prev, ...changes }));
  }

  /** Hands the finished draft to `create`, inside the document it was drafted in. */
  function finalize(create: (data: DraftData) => void) {
    if (isFinalizing || isLoading) return;
    const docId = shownDocumentRef.current;
    if (campaignService.getState().activeCampaignId !== docId) return;
    setIsFinalizing(true);
    if (docId) campaignService.inDocument(docId, () => create(draftData));
    else create(draftData);
  }

  return { history, input, setInput, draftData, isLoading, isFinalizing, send, stopWaiting, updateDraft, finalize };
}
