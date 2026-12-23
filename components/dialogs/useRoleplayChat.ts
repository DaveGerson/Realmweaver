import { useState } from 'react';
import type { generateNpcRoleplay } from '../../services/aiService';
import type { NPC } from '../../types/index';
import { useCancellableChat } from './useCancellableChat';

/** One line of a roleplay with an NPC: the GM's, or the NPC's reply. */
export interface RoleplayMessage {
  id: string;
  role: 'user' | 'npc';
  text: string;
  moodCue?: string;
  /**
   * True once this NPC reply has been logged to the quote ledger — the log
   * action disables itself so a fumbled second press can't log it twice.
   */
  logged?: boolean;
}

type RoleplayReply = Awaited<ReturnType<typeof generateNpcRoleplay>>;

/** Asks the AI for the NPC's answer to `line`, given the conversation before it. Cancel aborts `signal`. */
export type AskNpc = (npc: NPC, before: { role: string; text: string }[], line: string, signal: AbortSignal) => Promise<RoleplayReply>;

function failureText(error: unknown): string {
  const failure = error as { code?: string; message?: string } | null;
  return failure?.code?.startsWith('ECANONICAL_') && typeof failure.message === 'string'
    ? failure.message
    : 'Failed to get a response. Please try again.';
}

/** The coach's conversation with one NPC at a time: picking another starts afresh. */
export function useRoleplayChat(npcs: NPC[], askNpc: AskNpc) {
  const chat = useCancellableChat<RoleplayMessage, RoleplayReply>();
  const { messages, setMessages } = chat;
  const [npcId, setNpcId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const npc = npcs.find((candidate) => candidate.id === npcId);

  async function send() {
    const text = chat.input.trim();
    if (!text || !npc) return;
    setError(null);
    const asked: RoleplayMessage = { id: `msg-${Date.now()}`, role: 'user', text };
    const before = messages.map((message) => ({ role: message.role, text: message.text }));
    const outcome = await chat.ask(asked, (signal) => askNpc(npc, before, text, signal));
    if (outcome.status === 'cancelled') return;
    if (outcome.status === 'error') {
      console.error(outcome.error);
      setError(failureText(outcome.error));
      setMessages((shown) => shown.filter((message) => message !== asked));
      return;
    }
    const { dialogue, moodCue } = outcome.data;
    setMessages((shown) => [...shown, { id: `msg-${Date.now() + 1}`, role: 'npc', text: dialogue, moodCue }]);
  }

  function clear() {
    chat.clear();
    setError(null);
  }

  function selectNpc(id: string) {
    clear();
    setNpcId(id);
  }

  function markLogged(id: string) {
    setMessages((shown) => shown.map((message) => (message.id === id ? { ...message, logged: true } : message)));
  }

  return { ...chat, npcId, npc, error, dismissError: () => setError(null), send, clear, selectNpc, markLogged };
}
