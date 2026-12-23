import { useRef, useState } from 'react';
import { useAiRequest, type AiRequestOutcome } from '../../hooks/useAiRequest';

/**
 * A chat transcript with one AI reply in flight at a time. Cancelling takes the unanswered line back out of the
 * transcript and returns its text to the input, unless the GM has typed something new there. Hold it above any tab
 * that shows the chat: the reply is dropped when the component holding it unmounts.
 */
export function useCancellableChat<Message extends object, Reply>() {
  const { run, cancel: abort, isLoading } = useAiRequest<Reply>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const asked = useRef<{ line: Message; text: string } | null>(null);

  /** Adds `line`, empties the input and asks for the reply; the caller adds the reply's own line. */
  async function ask(line: Message, request: (signal: AbortSignal) => Promise<Reply>): Promise<AiRequestOutcome<Reply>> {
    const turn = { line, text: input };
    asked.current = turn;
    setMessages((shown) => [...shown, line]);
    setInput('');
    const outcome = await run(request);
    if (asked.current === turn) asked.current = null;
    return outcome;
  }

  function cancel() {
    const turn = asked.current;
    asked.current = null;
    abort();
    if (!turn) return;
    setMessages((shown) => shown.filter((message) => message !== turn.line));
    setInput((typed) => (typed.trim() ? typed : turn.text));
  }

  /** Empties the transcript and drops any reply on its way; the input is left as it is. */
  function clear() {
    asked.current = null;
    abort();
    setMessages([]);
  }

  return { messages, setMessages, input, setInput, isAnswering: isLoading, ask, cancel, clear };
}
